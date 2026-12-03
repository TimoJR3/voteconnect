import * as THREE from './vendor/three.module.min.js';
import * as procedural from './procedural.js';
import { makeRealScene } from './map-scene.js';

const { W, D, coastX, cityMask, LAKE, LAKE_LEVEL, PLACES, PROMENADE, MAP_LABELS } = procedural;

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const THEMES = {
  light: {
    land: '#f7f8f6', shadow: '#bdcbd0', contour: '#536e78', contourA: 0.56, grid: '#647a84', gridA: 0.64,
    sea: '#c4d6dc', seaDeep: '#a9c2ca', seaLine: '#7f9fab', sheen: '#ffffff', lake: '#a9c4cc',
    building: '#f6f7f4', glow: '#0f7c72', additive: false, dot: '#5b7078', dotHot: '#0f7c72',
    c: ['#c07a12', '#2f6db5', '#a0428c'], hemi: ['#ffffff', '#b8c4c8'],
  },
  dark: {
    land: '#2d4056', shadow: '#142033', contour: '#79a0bb', contourA: 0.52, grid: '#d8a76a', gridA: 0.48,
    sea: '#203b50', seaDeep: '#122535', seaLine: '#6c9eb5', sheen: '#9fc4dc', lake: '#477082',
    building: '#8fa5bc', glow: '#6fe3d2', additive: true, dot: '#7d93a8', dotHot: '#6fe3d2',
    c: ['#e9a64a', '#79a6ec', '#d985c6'], hemi: ['#8fa6c4', '#0b111a'],
  },
};
const col = (h) => new THREE.Color(h);
const landscapeColours = ['land', 'shadow', 'contour', 'grid', 'sea', 'seaDeep', 'seaLine', 'lake', 'building'];

const GLSL_COMMON = /* glsl */`
  float coastX(float z){ return 18.0+0.32*z+2.2*sin(z*0.11)+1.1*sin(z*0.29+1.3); }
  float cityMask(vec2 p){ float d=coastX(p.y)-p.x;
    return smoothstep(-1.,3.,d)*(1.-smoothstep(26.,34.,d))*smoothstep(-34.,-26.,p.y)*(1.-smoothstep(18.,26.,p.y)); }
  float edgeFade(vec2 p){ float e=length(p/vec2(${(W / 2).toFixed(1)},${(D / 2).toFixed(1)})); return 1.-smoothstep(0.74,0.99,e); }
  float aaLine(float s){ float f=abs(fract(s-0.5)-0.5)/max(fwidth(s),1e-4); return 1.-min(f,1.); }
`;
const VERT = /* glsl */`
  varying vec3 vW; varying vec3 vN;
  void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;

let terrainGeo = null;
function getTerrainGeo(seg) {
  if (terrainGeo) return terrainGeo;
  const g = new THREE.PlaneGeometry(W, D, seg, Math.round(seg * D / W));
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, procedural.height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return (terrainGeo = g);
}

function makeProceduralScene(scene, mobile) {
  const { height } = procedural;
  // Рельеф
  const tUni = {
    uLand: { value: col('#fff') }, uShadow: { value: col('#888') }, uContour: { value: col('#888') }, uGrid: { value: col('#888') },
    uContourA: { value: 0.5 }, uGridA: { value: 0.3 }, uLight: { value: new THREE.Vector3(-0.55, 0.75, -0.35) }, uDark: { value: 0 },
  };
  const terrain = new THREE.Mesh(getTerrainGeo(mobile ? 170 : 240), new THREE.ShaderMaterial({
    uniforms: tUni, transparent: true, vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform vec3 uLand,uShadow,uContour,uGrid,uLight; uniform float uContourA,uGridA,uDark;
      varying vec3 vW; varying vec3 vN; ${GLSL_COMMON}
      void main(){
        float h=vW.y; vec3 n=normalize(vN);
        float diff=clamp(dot(n,normalize(uLight)),0.,1.);
        vec3 c=mix(uShadow,uLand,0.25+0.75*diff);
        float s=h/0.55; float line=aaLine(s);
        float idx=1.-step(0.5,abs(mod(floor(s+0.5),5.)));
        c=mix(c,uContour,line*uContourA*(0.45+0.55*idx)*step(0.12,h));
        float a=atan(0.32); mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a));
        vec2 g=(R*vW.xz)/vec2(2.3,3.0);
        vec2 gg=abs(fract(g-0.5)-0.5)/max(fwidth(g),vec2(1e-4)); float gl=1.-min(min(gg.x,gg.y),1.);
        float cm=cityMask(vW.xz)*(1.-smoothstep(1.4,2.4,h))*step(0.05,h);
        c=mix(c,uGrid,gl*cm*uGridA);
        c+=uGrid*cm*uDark*0.035;
        gl_FragColor=vec4(c,edgeFade(vW.xz));
      }`,
  }));
  terrain.renderOrder = 0; scene.add(terrain);

  // Море
  const sUni = { uSea: { value: col('#fff') }, uDeep: { value: col('#fff') }, uLine: { value: col('#888') }, uSheen: { value: col('#fff') }, uTime: { value: 0 } };
  const seaGeo = new THREE.PlaneGeometry(W, D, 1, 1); seaGeo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, new THREE.ShaderMaterial({
    uniforms: sUni, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSea,uDeep,uLine,uSheen; uniform float uTime; varying vec3 vW; ${GLSL_COMMON}
      void main(){
        float depth=vW.x-coastX(vW.z);
        vec3 c=mix(uSea,uDeep,smoothstep(0.,36.,depth));
        float line=aaLine(depth/3.2)*smoothstep(1.5,5.,depth);
        c=mix(c,uLine,line*0.55);
        float sh=sin(vW.x*0.32+vW.z*0.17+uTime*0.5)*sin(vW.z*0.45-vW.x*0.08-uTime*0.35);
        c+=uSheen*smoothstep(0.55,1.0,sh)*0.07*smoothstep(2.,12.,depth);
        gl_FragColor=vec4(c,edgeFade(vW.xz)*smoothstep(-0.6,0.4,depth));
      }`,
  }));
  sea.position.y = 0.02; sea.renderOrder = 1; scene.add(sea);

  // Озеро Ак-Гёль
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.96 }));
  lake.rotation.x = -Math.PI / 2; lake.scale.set(LAKE.rx * 1.05, LAKE.rz * 1.05, 1); lake.position.set(LAKE.x, LAKE_LEVEL, LAKE.z); lake.renderOrder = 2;
  scene.add(lake);

  // Дома: тихая городская сетка
  const bMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const nB = mobile ? 380 : 720, ang = Math.atan(0.32), ca = Math.cos(ang), sa = Math.sin(ang);
  const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), bMat, nB);
  { const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang), s = new THREE.Vector3(), p = new THREE.Vector3();
    let k = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let tries = 0; tries < 20000 && k < nB; tries++) {
      const gx = (Math.floor(rnd() * 40) - 20) * 2.3 + 1.15, gy = (Math.floor(rnd() * 34) - 17) * 3.0 + 1.5;
      const x = ca * gx - sa * gy + (rnd() - 0.5) * 0.9, z = sa * gx + ca * gy + (rnd() - 0.5) * 1.2;
      const cm = cityMask(x, z), h0 = height(x, z);
      if (cm < 0.55 || h0 < 0.15 || h0 > 2.2 || rnd() > cm) continue;
      if (Object.values(PLACES).some((pl) => Math.hypot(pl.x - x, pl.z - z) < 1.3)) continue;
      if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.5) continue;
      const centre = Math.exp(-((x - 6) ** 2 + (z + 4) ** 2) / 260);
      s.set(0.5 + rnd() * 0.7, 0.18 + rnd() * 0.5 + centre * rnd() * 1.6, 0.5 + rnd() * 0.9);
      p.set(x, h0 - 0.05, z); m.compose(p, q, s); buildings.setMatrixAt(k++, m);
    }
    buildings.count = k; }
  scene.add(buildings);
  return (T, dark) => {
    tUni.uLand.value.set(T.land); tUni.uShadow.value.set(T.shadow); tUni.uContour.value.set(T.contour); tUni.uGrid.value.set(T.grid);
    tUni.uContourA.value = T.contourA; tUni.uGridA.value = T.gridA; tUni.uDark.value = dark ? 1 : 0;
    sUni.uSea.value.set(T.sea); sUni.uDeep.value.set(T.seaDeep); sUni.uLine.value.set(T.seaLine); sUni.uSheen.value.set(T.sheen);
    lake.material.color.set(T.lake); bMat.color.set(T.building);
  };
}

export function createRelief(host, opts = {}) {
  const o = Object.assign({ projects: [], interactive: true, labels: true, maxLabels: 8, onPick: null, onHover: null }, opts);
  const mobile = o.mobile ?? matchMedia('(max-width: 720px)').matches;
  const { height } = o.map ?? procedural;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'relief-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  const labelLayer = document.createElement('div');
  labelLayer.className = 'relief-labels';
  host.appendChild(labelLayer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x999999, 1.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-30, 40, -20); scene.add(sun);

  const real = o.map ? makeRealScene(o.map, mobile) : null;
  if (real) scene.add(real.scene);
  host.dataset.reliefSource = real ? 'osm' : 'procedural';
  const setLandscapeTheme = real?.setTheme ?? makeProceduralScene(scene, mobile);

  // Идеи жителей: 126 точек, 18 прошли проверку
  const ideaPos = [], ideaHot = [];
  if (real) {
    real.ideas.forEach(({ x, z }, i) => { ideaPos.push(x, height(x, z) + 0.35, z); ideaHot.push(i % 7 === 0 ? 1 : 0); });
  } else { let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (ideaPos.length < 126 * 3) { const x = -24 + rnd() * 48, z = -32 + rnd() * 54; if (cityMask(x, z) < 0.5) continue; ideaPos.push(x, height(x, z) + 0.35, z); ideaHot.push(ideaHot.length < 18 ? 1 : 0); } }
  const ideaGeo = new THREE.BufferGeometry();
  ideaGeo.setAttribute('position', new THREE.Float32BufferAttribute(ideaPos, 3));
  ideaGeo.setAttribute('hot', new THREE.Float32BufferAttribute(ideaHot, 1));
  const iUni = { uA: { value: 0 }, uCol: { value: col('#888') }, uHot: { value: col('#0f7c72') }, uScale: { value: 1 } };
  const ideas = new THREE.Points(ideaGeo, new THREE.ShaderMaterial({
    uniforms: iUni, transparent: true, depthWrite: false,
    vertexShader: `attribute float hot; varying float vHot; uniform float uScale; void main(){ vHot=hot; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=(hot>0.5?11.:7.)*uScale*(60./-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uA; uniform vec3 uCol,uHot; varying float vHot; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; float a=smoothstep(0.5,0.38,d); gl_FragColor=vec4(mix(uCol,uHot,vHot),a*uA*(0.55+0.45*vHot)); }`,
  }));
  ideas.renderOrder = 3; scene.add(ideas);

  // Маяки проектов
  const pillarGeo = new THREE.CylinderGeometry(0.17, 0.17, 1, 16, 1, true).translate(0, 0.5, 0);
  const coreGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 8, 1, true).translate(0, 0.5, 0);
  const ringGeo = new THREE.RingGeometry(0.5, 0.58, 40).rotateX(-Math.PI / 2);   // тонкое кольцо: толстое сверху читалось как «глаз»
  const BS = o.map ? 1.3 : 1;   // на реальной карте (≈125×115 единиц) маяки крупнее, иначе теряются среди домов
  const capGeo = new THREE.SphereGeometry(0.2, 16, 12);
  const hitGeo = new THREE.CylinderGeometry(0.9, 0.9, 1, 8).translate(0, 0.5, 0);
  const glowMat = (c, a = 1) => new THREE.ShaderMaterial({
    uniforms: { uC: { value: col(c) }, uI: { value: 1 }, uA: { value: a } }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; varying float vF; void main(){ vUv=uv; vec3 n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vF=abs(dot(n,normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uI,uA; varying vec2 vUv; varying float vF; void main(){ float g=pow(1.-vUv.y,1.3)*0.8+0.2; gl_FragColor=vec4(uC,uI*uA*g*(0.35+0.65*vF)); }`,
  });
  const beacons = o.projects.map((pr, i) => {
    const pl = (o.map?.places ?? PLACES)[pr.id];
    const g = new THREE.Group(); g.position.set(pl.x, Math.max(height(pl.x, pl.z), pr.id === 'b8' ? 0.04 : -Infinity) + 0.08, pl.z);
    const pillar = new THREE.Mesh(pillarGeo, glowMat('#fff', 0.55));
    const core = new THREE.Mesh(coreGeo, glowMat('#fff', 1));
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const cap = new THREE.Mesh(capGeo, new THREE.MeshBasicMaterial({ transparent: true }));
    const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    pillar.renderOrder = core.renderOrder = 5; ring.renderOrder = 4;
    ring.position.y = 0.04; hit.userData.id = pr.id;
    const strands = [0, 1, 2].map((k) => { const m = new THREE.Mesh(coreGeo, glowMat('#fff', 1)); m.scale.set(1.9, 0.001, 1.9); m.position.x = (k - 1) * 0.34; m.renderOrder = 6; g.add(m); return m; });
    g.add(pillar, core, ring, cap, hit); g.scale.setScalar(BS); scene.add(g);
    let label = null;
    if (o.labels) {
      label = document.createElement('button');
      label.type = 'button'; label.className = 'tag'; label.dataset.id = pr.id; label.tabIndex = o.interactive ? 0 : -1;
      label.innerHTML = `<span class="tag-t"></span><span class="tag-v"></span>`;
      label.querySelector('.tag-t').textContent = pr.short || pr.title;
      label.setAttribute('aria-label', pr.title);
      label.addEventListener('click', () => o.onPick && o.onPick(pr.id));
      label.addEventListener('mouseenter', () => setHover(pr.id)); label.addEventListener('mouseleave', () => setHover(null));
      label.addEventListener('focus', () => setHover(pr.id)); label.addEventListener('blur', () => setHover(null));
      labelLayer.appendChild(label);
    }
    return { pr, i, g, pillar, core, ring, cap, hit, strands, label, cur: 0, tgt: 0, ci: 0, ti: 1, delay: 0, sCur: [0, 0, 0], sTgt: [0, 0, 0] };
  });

  // Велодорожка вдоль берега: светящаяся линия
  const promMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  for (const line of real?.promenade ?? [PROMENADE]) {
    const vertices = line.map(p => new THREE.Vector3(p.x, Math.max(height(p.x, p.z), 0) + 0.14, p.z));
    const path = new THREE.CurvePath();
    for (let i = 1; i < vertices.length; i++) path.add(new THREE.LineCurve3(vertices[i - 1], vertices[i]));
    const prom = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(12, 4 * vertices.length), 0.08, 6), promMaterial);
    prom.renderOrder = 4; scene.add(prom);
  }

  // Картографические подписи
  const mapLabels = o.labels ? (real?.labels ?? MAP_LABELS).filter(m => !mobile || m.kind !== 'road').map((m) => {
    const el = document.createElement('span'); el.className = 'maplabel ' + m.cls; el.textContent = m.text; labelLayer.appendChild(el);
    return { el, v: new THREE.Vector3(m.x, m.y ?? 0.5, m.z) };
  }) : [];

  // ---------- состояние ----------
  let mode = 'votes', selected = new Set(), hoverId = null, ideasA = 0, ideasT = 0;
  let preview = null, previewTime = 0, evening = 0, themeName = 'light';
  const nightColours = Object.fromEntries(landscapeColours.map(key => [key, col(THEMES.dark[key])]));
  const landscapeMix = Object.fromEntries(landscapeColours.map(key => [key, new THREE.Color()]));
  const maxVotes = Math.max(...o.projects.map((p) => p.votes)), maxCost = Math.max(...o.projects.map((p) => p.cost));
  const view = { pos: new THREE.Vector3(60, 40, -60), tgt: new THREE.Vector3(0, 0, 0) };
  const curPos = view.pos.clone(), curTgt = view.tgt.clone();
  const shift = new THREE.Vector2(), curShift = new THREE.Vector2();
  const t0 = performance.now();
  let yaw = 0, pitch = 0, yawT = 0, pitchT = 0, last = t0, visible = false, raf = 0;

  function applyLandscape() {
    const T = THEMES[themeName];
    if (evening > 0 && themeName === 'light') {
      for (const key of landscapeColours) landscapeMix[key].set(T[key]).lerp(nightColours[key], evening);
      setLandscapeTheme({ ...T, ...landscapeMix }, true);
    } else {
      setLandscapeTheme(T, themeName === 'dark');
    }
    const light = themeName === 'dark' ? 1 : evening;
    sun.intensity = THREE.MathUtils.lerp(1.5, 0.5, light);
    hemi.intensity = THREE.MathUtils.lerp(1.25, 0.9, light);
  }

  function setTheme(name) {
    themeName = name;
    const T = THEMES[name];
    applyLandscape();
    hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]);
    iUni.uCol.value.set(T.dot); iUni.uHot.value.set(T.dotHot);
    promMaterial.color.set(T.glow);
    const blend = T.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    for (const b of beacons) {
      for (const m of [b.pillar.material, b.core.material]) { m.uniforms.uC.value.set(T.glow); m.blending = blend; m.needsUpdate = true; }
      b.strands.forEach((s, k) => { s.material.uniforms.uC.value.set(T.c[k]); s.material.blending = T.additive ? THREE.AdditiveBlending : THREE.NormalBlending; s.material.needsUpdate = true; });
      b.ring.material.color.set(T.glow); b.cap.material.color.set(T.glow);
    }
    kick();
  }

  function targets() {
    for (const b of beacons) {
      const p = b.pr, sel = selected.has(p.id), hov = hoverId === p.id;
      const hv = 1.6 + (p.votes / maxVotes) * 8.5, hc = 1.4 + (p.cost / maxCost) * 9;
      let h = hv, inten = 1, s = [0, 0, 0];
      if (mode === 'ideas') { h = 0.35; inten = 0.25; }
      else if (mode === 'cost') { h = hc; inten = sel ? 1 : 0.62; }
      else if (mode === 'agree') { h = p.agree ? 0.6 : 0.4; inten = p.agree ? 0.3 : 0.12; if (p.agree) s = p.agree.map((v) => 0.4 + v * 9); }
      else if (mode === 'budget') { h = sel ? hc : 0.9; inten = sel ? 1 : 0.32; }
      if (hov) inten = Math.max(inten, 1);
      b.tgt = h; b.ti = inten; b.sTgt = s;
    }
  }

  function setMode(m) { if (m === mode) return; mode = m; ideasT = m === 'ideas' ? 1 : 0; targets(); kick(); }
  function setSelected(set) { selected = new Set(set); targets(); kick(); }
  function setHover(id) { if (id === hoverId) return; hoverId = id; targets(); o.onHover && o.onHover(id); kick(); }
  function setView(pos, tgt, immediate, offset = { x: 0, y: 0 }) {
    view.pos.copy(pos); view.tgt.copy(tgt); shift.copy(offset);
    if (immediate || reduced()) { curPos.copy(pos); curTgt.copy(tgt); curShift.copy(shift); }
    kick();
  }
  function setPreview(effect) {
    if (preview) {
      scene.remove(preview.group);
      preview.dispose();
    }
    preview = effect;
    previewTime = 0;
    labelLayer.hidden = Boolean(effect);
    for (const { g } of beacons) g.visible = !effect;
    if (effect) {
      const rm = reduced();
      effect.update(rm ? 4 : 0, effect.night || themeName === 'dark', !rm);
      scene.add(effect.group);
      yawT = pitchT = 0;
      setView(effect.position, effect.target, false, effect.shift);
    }
    kick();
  }
  function intro() {
    if (reduced()) { beacons.forEach((b) => { b.cur = b.tgt; b.ci = b.ti; }); return; }
    beacons.forEach((b, i) => { b.cur = 0; b.delay = 0.5 + i * 0.14; });
  }

  // ---------- взаимодействие ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pickAt(cx, cy) {
    if (preview) return null;
    const r = canvas.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); const hit = ray.intersectObjects(beacons.map((b) => b.hit), false)[0];
    return hit ? hit.object.userData.id : null;
  }
  let down = null;
  if (o.interactive) {
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, yaw: yawT, pitch: pitchT, moved: false }; });
    addEventListener('pointermove', (e) => {
      if (down && (e.buttons || e.pointerType !== 'mouse')) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) down.moved = true;
        if (down.moved) { yawT = Math.max(-0.9, Math.min(0.9, down.yaw - dx * 0.005)); pitchT = Math.max(-0.25, Math.min(0.35, down.pitch + dy * 0.003)); kick(); }
      } else if (e.target === canvas && e.pointerType === 'mouse') {
        const id = pickAt(e.clientX, e.clientY); canvas.style.cursor = id ? 'pointer' : 'grab'; setHover(id);
      }
    });
    addEventListener('pointerup', (e) => {
      if (down && !down.moved && e.target === canvas) { const id = pickAt(e.clientX, e.clientY); if (id && o.onPick) o.onPick(id); }
      down = null;
    });
    canvas.addEventListener('pointerleave', () => { if (!down) setHover(null); });
    canvas.addEventListener('pointercancel', () => { down = null; });
  }

  // ---------- цикл ----------
  const v3 = new THREE.Vector3();
  function resize() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 48 : 34; camera.updateProjectionMatrix(); iUni.uScale.value = renderer.getPixelRatio() * (h / 900); kick();
  }
  new ResizeObserver(resize).observe(host);
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); else stop(); }).observe(host);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else kick(); });

  function kick() { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  const fmtV = (n) => n.toLocaleString('ru-RU');
  const fmtM = (n) => (n / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' млн ₽';

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.25, (now - last) / 1000); last = now; const t = (now - t0) / 1000;
    const rm = reduced(), k = rm ? 1 : 1 - Math.exp(-dt * 3.2), kc = rm ? 1 : 1 - Math.exp(-dt * (preview ? 4.8 : 2.2));
    let busy = false;
    yaw += (yawT - yaw) * k; pitch += (pitchT - pitch) * k;
    curPos.lerp(view.pos, kc); curTgt.lerp(view.tgt, kc); curShift.lerp(shift, kc);
    if (curPos.distanceTo(view.pos) > 0.02 || curTgt.distanceTo(view.tgt) > 0.02 || curShift.distanceTo(shift) > 0.0002 ||
        Math.abs(yawT - yaw) > 0.001 || Math.abs(pitchT - pitch) > 0.001) busy = true;
    v3.copy(curPos).sub(curTgt); const r = v3.length();
    const az = Math.atan2(v3.x, v3.z) + yaw, el = Math.min(1.45, Math.asin(v3.y / r) + pitch);
    camera.position.set(curTgt.x + r * Math.cos(el) * Math.sin(az), curTgt.y + r * Math.sin(el), curTgt.z + r * Math.cos(el) * Math.cos(az));
    camera.lookAt(curTgt);
    if (host.clientWidth && host.clientHeight) {
      const w = host.clientWidth, h = host.clientHeight;
      camera.setViewOffset(w, h, -w * curShift.x, -h * curShift.y, w, h);
    }

    ideasA += (ideasT - ideasA) * k; iUni.uA.value = ideasA; ideas.visible = ideasA > 0.01; if (Math.abs(ideasT - ideasA) > 0.005) busy = true;
    const promOn = (mode === 'budget' || mode === 'cost') && selected.has('b8') ? 0.9 : 0;
    const promTarget = preview ? 0 : promOn;
    promMaterial.opacity += (promTarget - promMaterial.opacity) * k; if (Math.abs(promTarget - promMaterial.opacity) > 0.01) busy = true;

    const newEvening = preview?.night ? 0.78 : 0;
    if (evening !== newEvening) {
      evening += (newEvening - evening) * k;
      if (Math.abs(newEvening - evening) < 0.01) evening = newEvening;
      applyLandscape();
      busy ||= evening !== newEvening;
    }
    if (preview) {
      previewTime = rm ? 4 : previewTime + dt;
      const moving = preview.update(previewTime, preview.night || themeName === 'dark', !rm);
      busy ||= !rm && moving;
    }

    for (const b of beacons) {
      if (b.delay > 0) { b.delay -= dt; busy = true; continue; }
      b.cur += (b.tgt - b.cur) * k; b.ci += (b.ti - b.ci) * k;
      if (Math.abs(b.tgt - b.cur) > 0.01 || Math.abs(b.ti - b.ci) > 0.01) busy = true;
      const hh = Math.max(0.001, b.cur);
      b.pillar.scale.set(1, hh, 1); b.core.scale.set(1, hh, 1); b.hit.scale.set(1, hh + 1, 1);
      b.pillar.material.uniforms.uI.value = b.ci; b.core.material.uniforms.uI.value = b.ci;
      b.cap.position.y = hh; b.cap.material.opacity = Math.min(1, b.ci * 1.1); b.cap.scale.setScalar(hoverId === b.pr.id ? 1.5 : 1);
      const pulse = rm ? 0 : (Math.sin(t * 2 + b.i) * 0.5 + 0.5);
      b.ring.material.opacity = b.ci * (0.35 + 0.35 * pulse); b.ring.scale.setScalar(1 + (selected.has(b.pr.id) ? 0.35 : 0) + pulse * 0.15);
      b.strands.forEach((s, j) => { b.sCur[j] += (b.sTgt[j] - b.sCur[j]) * k; if (Math.abs(b.sTgt[j] - b.sCur[j]) > 0.01) busy = true; s.scale.y = Math.max(0.001, b.sCur[j]); s.visible = b.sCur[j] > 0.02; });
    }
    renderer.render(scene, camera);
    if (o.labels && !preview) placeLabels();
    if (busy && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }

  function placeLabels() {
    const w = host.clientWidth, h = host.clientHeight; const boxes = [];
    const av = o.avoid ? o.avoid() : [];
    const isFree = q => q.l >= 5 && q.r <= w - 5 && q.t >= (o.story ? 60 : 5) && q.b <= h - 10 &&
      ![...av, ...boxes].some(a => !(q.r < a.l || q.l > a.r || q.b < a.t || q.t > a.b));
    const focused = document.activeElement;
    for (const m of mapLabels) {
      v3.copy(m.v).project(camera);
      const x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
      const half = m.el.offsetWidth / 2 + 5, box = { l: x - half, r: x + half, t: y - 11, b: y + 11 };
      const show = v3.z < 1 && mode !== 'agree' && isFree(box);
      if (show) boxes.push(box);
      m.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      m.el.classList.toggle('is-on', show);
    }
    const order = [...beacons].sort((a, b) => (b.label === focused) - (a.label === focused) ||
      (b.pr.id === hoverId) - (a.pr.id === hoverId) || selected.has(b.pr.id) - selected.has(a.pr.id) || b.pr.votes - a.pr.votes);
    let shown = 0;
    for (const b of order) {
      const el = b.label; const top = mode === 'agree' && b.pr.agree ? Math.max(...b.sCur) : b.cur;
      v3.set(b.g.position.x, b.g.position.y + (top + 0.5) * BS, b.g.position.z).project(camera);
      const x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
      const hasFocus = el === focused;
      const hidden = !hasFocus && (v3.z > 1 || b.delay > 0 || mode === 'ideas' || (mode === 'agree' && !b.pr.agree));
      const sel = selected.has(b.pr.id), hov = b.pr.id === hoverId;
      el.classList.toggle('is-sel', sel); el.classList.toggle('is-hov', hov);
      if (b.labelMode !== mode) {
        b.labelMode = mode;
        el.querySelector('.tag-v').innerHTML = mode === 'agree' && b.pr.agree
          ? b.pr.agree.map((v, j) => `<i class="g${j + 1}">${Math.round(v * 100)}%</i>`).join('')
          : (mode === 'votes' ? fmtV(b.pr.votes) + ' голосов' : fmtM(b.pr.cost));
      }
      const bw = el.offsetWidth || 140, bh = el.offsetHeight || 40;
      const labelBox = (left, top) => ({ l: left, r: left + bw, t: top, b: top + bh + 6 });
      let box = labelBox(x - bw / 2, y - bh - 6);
      if (hasFocus && !isFree(box)) {
        const xFocus = Math.max(6, Math.min(w - bw - 6, box.l));
        const options = [y + 10, h * 0.55, h * 0.7, h * 0.42, 70, h - bh - 20];
        box = options.map(top => labelBox(xFocus, top)).find(isFree) ?? box;
      }
      const show = !hidden && isFree(box) && (hasFocus || hov || sel || shown < o.maxLabels);
      if (show) { boxes.push(box); shown++; }
      el.classList.toggle('is-on', show);
      el.style.transform = `translate(${box.l}px, ${box.t}px)`;
    }
  }

  setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  targets(); resize(); kick();
  return { setTheme, setMode, setSelected, setHover, setView, setPreview, intro, kick, camera, get mode() { return mode; } };
}
