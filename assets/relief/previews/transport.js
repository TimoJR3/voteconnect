import * as THREE from '../vendor/three.module.min.js';
import { toScene } from '../map-data.js';
import { basic, brass, clamp, closestOffset, drive, ease, framed, frameSites, groundGroup, haloTexture, lambert,
  mint, modelKit, reveal, routeCurve, routeFrame, routeNear, softShadow, terrainPoint, traceRoute } from './common.js';

export function busModel(lite = false) {
  const bus = new THREE.Group();
  const lacquer = new THREE.MeshLambertMaterial({ color: '#38bcb0' });
  const porcelain = new THREE.MeshLambertMaterial({ color: '#f1eadb' });
  const glass = new THREE.MeshBasicMaterial({ color: '#263d4a' });
  const tires = new THREE.MeshLambertMaterial({ color: '#151f27' });
  const headlight = new THREE.MeshBasicMaterial({ color: '#fff0bd' });
  const brake = new THREE.MeshBasicMaterial({ color: '#ff8066' });
  function box(size, material, position) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    bus.add(mesh);
  }
  const section = new THREE.Shape();
  section.moveTo(-0.15, 0.09); section.lineTo(0.15, 0.09);
  section.quadraticCurveTo(0.17, 0.09, 0.17, 0.12);
  section.lineTo(0.17, 0.33); section.quadraticCurveTo(0.17, 0.39, 0.12, 0.39);
  section.lineTo(-0.12, 0.39); section.quadraticCurveTo(-0.17, 0.39, -0.17, 0.33);
  section.lineTo(-0.17, 0.12); section.quadraticCurveTo(-0.17, 0.09, -0.15, 0.09);
  const shell = new THREE.ExtrudeGeometry(section, { depth: 0.72, bevelSize: 0.017, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 3 });
  shell.translate(0, 0, -0.36);
  bus.add(new THREE.Mesh(shell, porcelain));
  box([0.36, 0.11, 0.755], lacquer, [0, 0.165, 0]);
  box([0.18, 0.044, 0.28], porcelain, [0, 0.42, -0.08]);
  for (const side of [-1, 1]) {
    for (const z of lite ? [-0.16, 0.13] : [-0.238, -0.075, 0.088, 0.25]) box([0.009, 0.12, 0.137], glass, [side * 0.185, 0.285, z]);
    for (const z of [-0.235, 0.235]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.042, 12), tires);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.152, 0.067, z);
      bus.add(wheel);
      if (lite) continue;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.008, 10), porcelain);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(side * 0.177, 0.067, z);
      bus.add(hub);
    }
    box([0.052, 0.033, 0.012], headlight, [side * 0.112, 0.16, 0.386]);
    box([0.036, 0.038, 0.012], brake, [side * 0.127, 0.16, -0.386]);
  }
  box([0.30, 0.139, 0.012], glass, [0, 0.288, 0.39]);
  box([0.27, 0.107, 0.012], glass, [0, 0.285, -0.39]);
  if (lite) bus.scale.set(0.65, 0.70, 0.64);
  return bus;
}

export function eveningBus(group, curve, map, mobile) {
  const bus = busModel(mobile), trace = traceRoute(group, curve, '#62e1cd', 0.021);
  const lamps = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTexture(), color: '#ffdea7', transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.84,
  }));
  lamps.position.set(0, 0.16, 0.4);
  lamps.scale.set(0.74, 0.27, 1);
  bus.add(lamps);
  group.add(bus);
  return (t) => {
    const distance = ease((t - 0.67) / 2.75);
    bus.visible = t >= 0.60;
    drive(bus, map, curve, 0.04 + 0.90 * distance);
    trace(0.03 + 0.90 * distance);
    return t < 3.45;
  };
}

function pedestrian(kit, parent, index) {
  const person = new THREE.Group();
  const tint = index % 2 ? kit.accent : kit.porcelain;
  kit.sphere(person, [0.026, 0.028, 0.026], [0, 0.137, 0], kit.porcelain);
  kit.rod(person, [0, 0.052, 0], [0, 0.107, 0], 0.028, tint);
  const feet = [-1, 1].map(side => kit.sphere(person, [0.012, 0.023, 0.018], [side * 0.013, 0.027, 0], kit.metal));
  parent.add(person);
  return { person, feet };
}

export function crossing(group, map, mobile) {
  const anchor = map.points.b1.point;
  const nearby = [...(map.preview?.crossings ?? [])].sort((a, b) =>
    Math.hypot(a.point[0] - anchor[0], a.point[1] - anchor[1]) - Math.hypot(b.point[0] - anchor[0], b.point[1] - anchor[1]));
  const point = toScene(nearby.length >= 2 ? nearby[0].point.map((v, i) => (v + nearby[1].point[i]) / 2) : anchor);
  const road = routeNear(map.preview?.akush ?? map.roads[0], anchor, 65, 98);
  if (!road) return null;
  const { yaw, right } = routeFrame(routeCurve(map, road), 0.5);
  const crosswalk = groundGroup(group, map, point.x, point.z, yaw);
  const kit = modelKit(group, mobile);
  const stripeCount = mobile ? 8 : 10;
  const stripe = basic('#fff1da');
  const stripes = Array.from({ length: stripeCount }, (_, i) =>
    kit.box(crosswalk, [0.026, 0.009, 0.185], [-0.168 + i * 0.336 / (stripeCount - 1), 0.022, 0], stripe));
  const red = basic('#ff614e'), green = basic('#1d2b37');
  const posts = [-1, 1].map(side => {
    const x = point.x + right.x * side * 0.237, z = point.z + right.z * side * 0.237;
    const fixture = groundGroup(group, map, x, z, yaw);
    kit.rod(fixture, [0, 0, 0], [0, 0.29, 0], 0.013);
    kit.box(fixture, [0.09, 0.118, 0.083], [0, 0.313, 0], kit.metal);
    for (const face of [-1, 1]) {
      kit.sphere(fixture, [0.024, 0.023, 0.011], [0, 0.341, face * 0.043], red);
      kit.sphere(fixture, [0.024, 0.023, 0.011], [0, 0.288, face * 0.043], green);
    }
    const halo = kit.glow(fixture, [0, 0.313, 0], 0.26, '#ff614e');
    softShadow(group, map, x + 0.03, z + 0.026, 0.097, 0.065, mobile);
    return { fixture, halo };
  });
  const people = Array.from({ length: mobile ? 3 : 4 }, (_, i) => pedestrian(kit, crosswalk, i));
  return {
    ...framed(terrainPoint(map, point.x, point.z, 0.023), [0.98, 1.86, 1.40], mobile, 1.06),
    update(t, dark, moving) {
      stripes.forEach((piece, i) => {
        const growth = ease((t - 0.65 - i * 0.09) / 0.35);
        piece.visible = growth > 0;
        piece.scale.z = 0.185 * Math.max(0.001, growth);
      });
      const phase = moving ? (t - 2.45) % 4.8 : 1.05;
      const go = t >= 2.45 && phase < 3.15;
      red.color.set(go ? '#1d2b37' : '#ff614e');
      green.color.set(go ? mint : '#1d2b37');
      posts.forEach(({ fixture, halo }, i) => {
        reveal(fixture, (t - 1.03 - 0.18 * i) / 0.83);
        halo.material.color.copy(go ? green.color : red.color);
        halo.material.opacity = dark ? 0.9 : 0.36;
      });
      people.forEach(({ person, feet }, i) => {
        const time = phase - i * 0.23;
        const p = clamp(time / 2.3, 0, 1);
        person.visible = go && p < 1;
        const side = i % 2 ? -1 : 1;
        const x = side * (-0.245 + 0.49 * p);
        const z = (i - 1.5) * 0.053;
        const worldX = point.x + Math.cos(yaw) * x + Math.sin(yaw) * z;
        const worldZ = point.z - Math.sin(yaw) * x + Math.cos(yaw) * z;
        person.position.set(x, map.height(worldX, worldZ) - crosswalk.position.y + 0.029, z);
        person.rotation.y = side * Math.PI / 2;
        person.scale.setScalar(moving ? Math.max(0.001, ease(time / 0.17) * ease((2.3 - time) / 0.22)) : 1);
        feet.forEach((foot, j) => { foot.position.z = moving ? 0.015 * Math.sin(time * 17 + j * Math.PI) : 0; });
      });
      return moving;
    },
  };
}

function arrivalSign() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#182431';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#ffcb8b';
  ctx.font = '600 51px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('14 · 3 мин', 128, 48, 234);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture });
}

export function shelters(group, map, mobile) {
  const anchor = map.points.b4.point;
  const road = routeNear(map.preview?.gamzatov ?? map.roads[0], anchor, 420, 810);
  if (!road) return null;
  const curve = routeCurve(map, road), kit = modelKit(group, mobile);
  const stopData = (map.preview?.stops ?? []).map(stop => {
    const point = toScene(stop.point);
    return { point, offset: closestOffset(curve, point), gap: Math.hypot(stop.point[0] - anchor[0], stop.point[1] - anchor[1]) };
  }).filter(stop => stop.gap < 640).sort((a, b) => a.gap - b.gap).slice(0, mobile ? 3 : 4);
  if (stopData.length < 3) return null;
  const screen = arrivalSign(), glass = lambert('#92afad');
  const signGeometry = new THREE.PlaneGeometry(0.39, 0.135);
  const backing = kit.metal;
  const kiosks = stopData.map(({ point, offset }) => {
    const { yaw } = routeFrame(curve, offset);
    const stop = groundGroup(group, map, point.x, point.z, yaw);
    stop.scale.setScalar(mobile ? 1.19 : 1.33);
    const supports = new THREE.Group(), top = new THREE.Group();
    stop.add(supports, top);
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      kit.rod(supports, [side * 0.11, 0, end * 0.29], [side * 0.11, 0.35, end * 0.29], 0.014);
    }
    kit.box(supports, [0.018, 0.16, 0.54], [0.115, 0.24, 0], glass);
    kit.box(supports, [0.105, 0.033, 0.42], [0.056, 0.12, 0], kit.accent);
    kit.box(top, [0.34, 0.039, 0.72], [0, 0.36, 0], kit.porcelain);
    const signs = [-1, 1].map(side => {
      const frame = new THREE.Group();
      frame.position.set(side * 0.176, 0.35, 0.014);
      frame.rotation.y = side * Math.PI / 2;
      frame.rotateX(-0.49);
      top.add(frame);
      kit.box(frame, [0.41, 0.155, 0.017], [0, 0, 0], backing);
      const label = new THREE.Mesh(signGeometry, screen);
      label.position.z = 0.011;
      frame.add(label);
      return label;
    });
    const halo = kit.glow(top, [0, 0.42, 0.02], 0.56, brass);
    softShadow(group, map, point.x + 0.11, point.z + 0.09, 0.34, 0.30, mobile);
    return { supports, top, signs, halo };
  });
  const bus = busModel(true);
  bus.scale.multiplyScalar(1.17);
  group.add(bus);
  const end = stopData[mobile ? 1 : 2].offset - 0.026;
  const trace = traceRoute(group, curve, mint, 0.015);
  const bounds = stopData.map(({ point }) => terrainPoint(map, point.x, point.z, 0.25));
  return {
    ...frameSites(bounds, [0.75, 1.23, -0.90], mobile, 0.87),
    update(t, dark) {
      kiosks.forEach(({ supports, top, signs, halo }, i) => {
        const age = t - 0.58 - i * 0.24;
        reveal(supports, age / 0.62);
        reveal(top, (age - 0.43) / 0.62);
        const lit = ease((age - 1.02) / 0.34);
        signs.forEach(sign => { sign.visible = lit > 0; });
        halo.material.opacity = (dark ? 0.82 : 0.24) * lit;
      });
      bus.visible = t > 1.34;
      const distance = end * ease((t - 1.34) / 2.23);
      trace(distance);
      drive(bus, map, curve, distance, -0.035);
      return t < 3.7;
    },
  };
}

function pathRibbon(group, map, curve, mobile) {
  const segments = mobile ? 48 : 86, width = 0.075, geometry = new THREE.BufferGeometry();
  const points = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const { point, right } = routeFrame(curve, i / segments);
    for (const side of [-1, 1]) {
      const x = point.x + side * width * right.x, z = point.z + side * width * right.z;
      points.push(x, map.height(x, z) + 0.041, z);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ color: mint, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(geometry, material));
  return { material, draw: progress => geometry.setDrawRange(0, Math.floor(progress * segments) * 6) };
}

function bikeModel(kit, parent, wheelGeometry, darkTyre, jersey) {
  const bike = new THREE.Group(), wheels = [];
  for (const z of [-0.079, 0.079]) {
    const wheel = new THREE.Mesh(wheelGeometry, darkTyre);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0, 0.054, z);
    bike.add(wheel);
    wheels.push(wheel);
  }
  const seat = [0, 0.116, -0.032], handle = [0, 0.137, 0.064], crank = [0, 0.06, 0];
  for (const [a, b] of [[seat, [0, 0.054, -0.079]], [seat, handle], [seat, crank], [crank, handle], [handle, [0, 0.054, 0.079]]]) {
    kit.rod(bike, a, b, 0.006);
  }
  kit.rod(bike, [-0.033, 0.136, 0.067], [0.033, 0.136, 0.067], 0.007, kit.metal);
  kit.rod(bike, [0, 0.129, -0.035], [0, 0.185, 0.021], 0.019, jersey);
  kit.sphere(bike, [0.023, 0.023, 0.023], [0, 0.207, 0.032]);
  for (const side of [-1, 1]) {
    kit.rod(bike, [side * 0.016, 0.177, 0.015], [side * 0.03, 0.137, 0.066], 0.006);
    kit.rod(bike, [side * 0.012, 0.131, -0.032], [side * 0.019, 0.061, 0.013], 0.008, kit.metal);
  }
  parent.add(bike);
  return { bike, wheels };
}

export function cycling(group, map, mobile) {
  const anchor = map.points.b8.point;
  // The mapped path immediately landward of the shore avoids the jetties in the coastline.
  const road = routeNear(map.roads[1], anchor, 175, 270) ?? routeNear(map.promenade, anchor, 175, 270);
  if (!road) return null;
  const curve = routeCurve(map, road), kit = modelKit(group, mobile);
  const ribbon = pathRibbon(group, map, curve, mobile);
  const pale = basic('#fff5df'), tyre = lambert('#273b42');
  const markCount = mobile ? 15 : 23;
  const marks = Array.from({ length: markCount }, (_, i) => {
    const at = (i + 1) / (markCount + 1);
    const { point, yaw } = routeFrame(curve, at);
    const mark = groundGroup(group, map, point.x, point.z, yaw);
    kit.box(mark, [0.014, 0.003, 0.065], [0, 0.035, 0], pale);
    return { mark, at };
  });
  const wheel = new THREE.TorusGeometry(0.049, 0.008, 6, mobile ? 12 : 20);
  const jerseys = [kit.accent, kit.porcelain, lambert('#db9b61')];
  const cyclists = Array.from({ length: mobile ? 2 : 3 }, (_, i) => bikeModel(kit, group, wheel, tyre, jerseys[i]));
  const target = curve.getPointAt(0.48);
  return {
    ...framed(target, [2.91, 3.56, -0.2], mobile, 1.10),
    update(t, dark, moving) {
      const progress = ease((t - 0.50) / 2.45);
      ribbon.material.color.set(dark ? mint : '#43b9a7');
      ribbon.draw(progress);
      marks.forEach(({ mark, at }) => { mark.visible = progress >= at; });
      cyclists.forEach(({ bike, wheels }, i) => {
        const raw = t * 0.113 + 0.13 + i * 0.21;
        const at = moving ? raw % 1 : 0.32 + i * 0.21;
        const size = ease(at / 0.10) * ease((1 - at) / 0.085) * ease((t - 1.65) / 0.38);
        bike.scale.setScalar(Math.max(0.001, size));
        bike.visible = size > 0 && at < progress - 0.025;
        drive(bike, map, curve, at, i % 2 ? -0.024 : 0.025);
        bike.position.y += 0.01;
        wheels.forEach(wheel => { wheel.rotation.z = moving ? -t * 10 : 0; });
      });
      return moving;
    },
  };
}
