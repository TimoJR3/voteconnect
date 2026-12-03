import * as THREE from './vendor/three.module.min.js';
import { buildingRecords, EXAGGERATION, METRES_PER_UNIT, pairs, sceneElevation, toScene } from './map-data.js';

function layerTexture(map, mobile) {
  const canvas = document.createElement('canvas');
  canvas.width = mobile ? 1024 : 2048;
  canvas.height = Math.round(canvas.width * map.meta.depth / map.meta.width);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / map.meta.width, 0, 0, canvas.height / map.meta.depth, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = '#000000';
  ctx.fillRect(-map.meta.width / 2, -map.meta.depth / 2, map.meta.width, map.meta.depth);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  function trace(line) {
    ctx.moveTo(line[0], line[1]);
    for (let i = 2; i < line.length; i += 2) ctx.lineTo(line[i], line[i + 1]);
  }
  for (const [kind, colour, metres] of [[2, '#240000', 4], [1, '#790000', 7], [0, '#ff0000', 13]]) {
    ctx.beginPath();
    map.roads[kind].forEach(trace);
    ctx.strokeStyle = colour;
    ctx.lineWidth = metres;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#000066';
  ctx.beginPath();
  for (const { rings: [footprint], height } of buildingRecords(map.buildings)) {
    const shadow = footprint.flatMap(([x, z]) => [x + height * 0.75, z + height * 0.46]);
    trace(shadow);
    ctx.closePath();
  }
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#00ff00';
  for (const { rings } of map.water) {
    ctx.beginPath();
    for (const ring of rings) { trace(ring); ctx.closePath(); }
    ctx.fill('evenodd');
  }
  return new THREE.CanvasTexture(canvas);
}

function triangles(rings) {
  const vectors = rings.map(ring => ring.map(([x, z]) => new THREE.Vector2(x / METRES_PER_UNIT, z / METRES_PER_UNIT)));
  return { vertices: vectors.flat(), faces: THREE.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1)) };
}

function horizontalFaces(target, faces, vertices, y) {
  for (const f of faces) {
    const [a, b, c] = f.map(i => vertices[i]);
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    for (const p of cross < 0 ? [a, b, c] : [a, c, b]) target.push(p.x, y, p.y);
  }
}

function geometry(positions) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function buildingMesh(map, material) {
  const positions = [];
  for (const building of buildingRecords(map.buildings)) {
    const { vertices, faces } = triangles(building.rings);
    const elevations = vertices.map(p => map.height(p.x, p.y));
    const top = elevations.reduce((sum, h) => sum + h, 0) / elevations.length + building.height / METRES_PER_UNIT;
    horizontalFaces(positions, faces, vertices, top);
    let start = 0;
    for (const [i, ring] of building.rings.entries()) {
      const points = vertices.slice(start, start + ring.length);
      const reverse = THREE.ShapeUtils.isClockWise(points) !== (i > 0);
      for (let j = 0; j < points.length; j++) {
        const k = (j + 1) % points.length, a = points[j], b = points[k];
        const al = [a.x, elevations[start + j] - 0.045, a.y], at = [a.x, top, a.y];
        const bl = [b.x, elevations[start + k] - 0.045, b.y], bt = [b.x, top, b.y];
        for (const v of reverse ? [al, bl, at, at, bl, bt] : [al, at, bl, at, bt, bl]) positions.push(...v);
      }
      start += ring.length;
    }
  }
  return new THREE.Mesh(geometry(positions), material);
}

const VERTEX = /* glsl */`
  varying vec3 vW; varying vec3 vNormal;
  void main() {
    vW = position;
    vNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const EDGE = /* glsl */`
  float edgeFade(vec2 p) {
    // Мягкий скруглённый край вместо прямоугольного обреза: макет растворяется в фоне
    vec2 q = abs(p / bounds) * 2.;
    float e = length(q * vec2(.92, 1.));
    return 1. - smoothstep(.70, .97, e);
  }
`;

const colour = () => ({ value: new THREE.Color() });
const scenes = new WeakMap();

export function makeRealScene(map, mobile) {
  if (scenes.has(map)) {
    const cached = scenes.get(map);
    return { ...cached, scene: cached.scene.clone() };
  }
  const scene = new THREE.Group();
  const width = map.meta.width / METRES_PER_UNIT, depth = map.meta.depth / METRES_PER_UNIT;
  const bounds = { value: new THREE.Vector2(width, depth) };
  const landUniforms = {
    layers: { value: layerTexture(map, mobile) }, bounds,
    uLand: colour(), uShadow: colour(), uContour: colour(), uRoad: colour(),
    uContourA: { value: 0.5 }, uRoadA: { value: 0.4 },
    seaLevel: { value: map.meta.seaLevel }, contourStep: { value: map.meta.contourStep },
  };
  const landGeometry = new THREE.PlaneGeometry(width, depth, mobile ? 210 : map.meta.cols - 1, mobile ? 190 : map.meta.rows - 1);
  landGeometry.rotateX(-Math.PI / 2);
  const coords = landGeometry.attributes.position;
  for (let i = 0; i < coords.count; i++) coords.setY(i, map.height(coords.getX(i), coords.getZ(i)));
  landGeometry.computeVertexNormals();
  scene.add(new THREE.Mesh(landGeometry, new THREE.ShaderMaterial({
    uniforms: landUniforms, transparent: true, vertexShader: VERTEX,
    fragmentShader: /* glsl */`
      uniform sampler2D layers; uniform vec2 bounds;
      uniform vec3 uLand, uShadow, uContour, uRoad;
      uniform float uContourA, uRoadA, seaLevel, contourStep;
      varying vec3 vW; varying vec3 vNormal;
      ${EDGE}
      void main() {
        vec2 uv = vW.xz / bounds + .5;
        vec3 mapLayer = texture2D(layers, vec2(uv.x, 1. - uv.y)).rgb;
        if (mapLayer.g > .52) discard;
        float light = clamp(dot(normalize(vNormal), normalize(vec3(-.65,.85,-.45))), 0., 1.);
        vec3 c = mix(uShadow, uLand, .26 + .74 * light);
        float level = (vW.y * ${(METRES_PER_UNIT / EXAGGERATION).toFixed(1)} + seaLevel) / contourStep;
        float line = 1. - smoothstep(.10, 1., abs(fract(level + .5)-.5) / max(fwidth(level), .00001));
        float indexLine = 1. - step(.5, mod(floor(level + .5), 5.));
        c = mix(c, uContour, line * uContourA * (.43 + .57 * indexLine));
        c = mix(c, uRoad, mapLayer.r * uRoadA);
        c = mix(c, uShadow, mapLayer.b * .48);
        gl_FragColor = vec4(c, edgeFade(vW.xz));
        #include <colorspace_fragment>
      }
    `,
  })));

  const waterMaterials = {};
  for (const kind of ['sea', 'lake']) {
    const uniforms = { bounds, uWater: colour(), uDeep: colour(), uLine: colour() };
    const vertices = [];
    for (const patch of map.water.filter(p => p.kind === kind)) {
      const shape = triangles(patch.rings.map(pairs));
      horizontalFaces(vertices, shape.faces, shape.vertices, sceneElevation(patch.level, map.meta) + 0.015);
    }
    const material = new THREE.ShaderMaterial({
      uniforms, transparent: true, vertexShader: VERTEX,
      fragmentShader: /* glsl */`
        uniform vec2 bounds; uniform vec3 uWater, uDeep, uLine; varying vec3 vW;
        ${EDGE}
        void main() {
          float plane = smoothstep(-.2,.65,(vW.x - .55 * vW.z) / bounds.x);
          float waves = sin(vW.x * .27 + vW.z * .16 + sin(vW.z * .13) * .75);
          vec3 c = mix(mix(uWater, uDeep, plane), uLine, (.5 + .5 * waves) * .049);
          gl_FragColor = vec4(c, edgeFade(vW.xz));
          #include <colorspace_fragment>
        }
      `,
    });
    const mesh = new THREE.Mesh(geometry(vertices), material);
    mesh.renderOrder = 1;
    scene.add(mesh);
    waterMaterials[kind] = uniforms;
  }

  const buildingMaterial = new THREE.MeshLambertMaterial();
  scene.add(buildingMesh(map, buildingMaterial));
  function setTheme(theme) {
    landUniforms.uLand.value.set(theme.land);
    landUniforms.uShadow.value.set(theme.shadow);
    landUniforms.uContour.value.set(theme.contour);
    landUniforms.uRoad.value.set(theme.grid);
    landUniforms.uContourA.value = theme.contourA;
    landUniforms.uRoadA.value = theme.gridA;
    buildingMaterial.color.set(theme.building);
    for (const [kind, uniforms] of Object.entries(waterMaterials)) {
      uniforms.uWater.value.set(kind === 'sea' ? theme.sea : theme.lake);
      uniforms.uDeep.value.set(kind === 'sea' ? theme.seaDeep : theme.lake);
      uniforms.uLine.value.set(theme.seaLine);
    }
  }
  const lake = map.water.find(w => /ак[-‐ ]г[ёе]ль/i.test(w.name ?? ''));
  const labels = map.labels.map(label => ({
    ...label,
    cls: { sea: 'water big', lake: 'water', ridge: 'ridge', road: 'road' }[label.kind],
    y: label.kind === 'sea' ? 0.45 : label.kind === 'lake'
      ? sceneElevation(lake.level, map.meta) + 0.5 : map.height(label.x, label.z) + 0.7,
  }));
  const ideaCandidates = map.roads[1].flatMap(line => pairs(line).filter((_, i) => i % 4 === 0)).filter(([x, z]) =>
    Math.hypot(x - map.city[0], z - map.city[1]) < 3100);
  const ideas = Array.from({ length: 126 }, (_, i) => toScene(ideaCandidates[Math.floor(i * ideaCandidates.length / 126)]));
  const promenade = map.promenade.map(line => pairs(line).map(toScene));
  const result = { scene, setTheme, labels, ideas, promenade };
  scenes.set(map, result);
  return result;
}
