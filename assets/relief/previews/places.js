import * as THREE from '../vendor/three.module.min.js';
import { METRES_PER_UNIT, toScene } from '../map-data.js';
import { basic, brass, ease, framed, groundDisk, groundGroup, lambert,
  modelKit, reveal, softShadow, terrainPoint, traceRoute } from './common.js';

function bench(kit, parent) {
  for (const x of [-0.078, 0.078]) {
    kit.rod(parent, [x, 0, 0.024], [x, 0.118, 0.024], 0.009, kit.metal);
    kit.rod(parent, [x, 0, -0.024], [x, 0.066, -0.024], 0.009, kit.metal);
  }
  kit.box(parent, [0.19, 0.018, 0.067], [0, 0.065, 0]);
  kit.box(parent, [0.19, 0.048, 0.017], [0, 0.105, 0.024], kit.accent);
}

function lamp(kit, parent, lit) {
  kit.rod(parent, [0, 0, 0], [0, 0.23, 0], 0.009, kit.metal);
  kit.box(parent, [0.077, 0.027, 0.035], [0.023, 0.23, 0]);
  const bulb = kit.box(parent, [0.055, 0.013, 0.026], [0.023, 0.213, 0], lit);
  const halo = kit.glow(parent, [0.032, 0.219, 0], 0.24, brass);
  return { bulb, halo };
}

function fence(group, map, x, z, radius, kit) {
  const count = kit.mobile ? 10 : 14;
  const gate = 2;
  const panels = [];
  for (let i = 0; i < count; i++) {
    const theta = i * Math.PI * 2 / count, next = (i + 1) * Math.PI * 2 / count;
    const a = terrainPoint(map, x + Math.cos(theta) * radius, z + Math.sin(theta) * radius);
    const b = terrainPoint(map, x + Math.cos(next) * radius, z + Math.sin(next) * radius);
    const panel = new THREE.Group();
    panel.position.copy(a);
    group.add(panel);
    kit.rod(panel, [0, 0, 0], [0, 0.13, 0], 0.012);
    if (i !== gate) {
      const gap = b.clone().sub(a);
      for (const y of [0.045, 0.104]) kit.rod(panel, [0, y, 0], [gap.x, y + gap.y, gap.z], 0.008, kit.porcelain);
    }
    panels.push(panel);
  }
  return panels;
}

function dogModel(kit, parent) {
  const dog = new THREE.Group();
  parent.add(dog);
  kit.sphere(dog, [0.041, 0.037, 0.082], [0, 0.078, -0.01]);
  kit.sphere(dog, [0.029, 0.032, 0.031], [0, 0.11, 0.053]);
  kit.sphere(dog, [0.020, 0.015, 0.027], [0, 0.096, 0.078]);
  kit.rod(dog, [0, 0.089, -0.069], [0, 0.127, -0.117], 0.011);
  const legs = [];
  for (const side of [-1, 1]) {
    kit.sphere(dog, [0.009, 0.019, 0.014], [side * 0.023, 0.13, 0.043], kit.accent);
    for (const z of [-0.055, 0.041]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.026, 0.068, z);
      kit.rod(hip, [0, 0, 0], [0, -0.056, 0], 0.010);
      dog.add(hip);
      legs.push(hip);
    }
  }
  return { dog, legs };
}

export function dogPark(group, map, mobile) {
  const site = map.preview?.sites?.b5;
  if (!site) return null;
  const { x, z } = toScene(site.point), radius = site.radius / METRES_PER_UNIT;
  const kit = modelKit(group, mobile), green = lambert('#699a71');
  const surface = groundDisk(group, map, x, z, radius, radius, green, 0.055, mobile);
  const panels = fence(group, map, x, z, radius * 0.98, kit);
  const prop = (dx, dz, angle = 0) => {
    const parent = groundGroup(group, map, x + radius * dx, z + radius * dz, angle);
    parent.position.y += 0.04;
    return parent;
  };
  const seating = prop(-0.18, -0.42, -0.35);
  seating.scale.setScalar(0.85);
  const lantern = prop(-0.56, -0.30);
  bench(kit, seating);
  const bulb = basic('#fff0d4'), light = lamp(kit, lantern, bulb);
  const hoop = prop(0.36, -0.23, 0.22);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.012, 7, 20), kit.accent);
  arch.position.y = 0.088;
  hoop.add(arch);
  for (const side of [-1, 1]) kit.rod(hoop, [side * 0.063, 0, 0], [side * 0.063, 0.092, 0], 0.011);
  const plank = prop(-0.05, 0.22, -0.55);
  kit.rod(plank, [0, 0, 0], [0, 0.068, 0], 0.03, kit.metal);
  const board = kit.box(plank, [0.08, 0.021, 0.214], [0, 0.069, 0], kit.accent);
  board.rotation.x = 0.19;
  const props = [seating, lantern, hoop, plank];
  if (!mobile) {
    const weave = prop(0.38, 0.26, 0.25);
    for (const dx of [-0.066, 0, 0.066]) kit.rod(weave, [dx, 0, 0], [dx, 0.095, 0], 0.013);
    props.push(weave);
  }
  for (const p of props) softShadow(group, map, p.position.x + 0.026, p.position.z + 0.022, 0.085, 0.075, mobile, 0.060);
  const { dog, legs } = dogModel(kit, group);
  return {
    ...framed(terrainPoint(map, x, z, 0.05), [0.86, 1.57, 1.24], mobile, 1.10),
    update(t, dark, moving) {
      green.color.set(dark ? '#487962' : '#74a67c');
      surface(ease((t - 0.55) / 1.28));
      panels.forEach((panel, i) => reveal(panel, (t - 1.14 - i * 0.085) / 0.53));
      props.forEach((p, i) => reveal(p, (t - 1.95 - i * 0.13) / 0.59));
      light.halo.material.opacity = dark ? 0.94 : 0.23;
      const angle = moving ? (t - 1.8) * 1.67 + 2.98 : 0.51;
      const dx = Math.cos(angle) * radius * 0.79, dz = Math.sin(angle) * radius * 0.79;
      dog.position.copy(terrainPoint(map, x + dx, z + dz, 0.044));
      dog.rotation.y = -angle;
      dog.visible = t > 2.45;
      dog.scale.setScalar(Math.max(0.001, ease((t - 2.45) / 0.45)));
      legs.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(t * 18 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.53 : 0; });
      return moving;
    },
  };
}

function playground(kit, parent) {
  const slide = new THREE.Group(), swings = new THREE.Group();
  parent.add(slide, swings);
  slide.position.set(-0.099, 0, -0.043);
  swings.position.set(0.11, 0, 0.031);
  const blue = lambert('#54aeb2');
  for (const x of [-0.043, 0.043]) {
    kit.rod(slide, [x, 0, 0.065], [x, 0.175, 0.065], 0.009);
    kit.rod(slide, [x, 0, 0.002], [x, 0.175, 0.065], 0.008);
  }
  for (const y of [0.047, 0.087, 0.127]) kit.rod(slide, [-0.045, y, 0.007 + 0.33 * y], [0.045, y, 0.007 + 0.33 * y], 0.007, kit.metal);
  kit.box(slide, [0.104, 0.019, 0.078], [0, 0.167, 0.073], kit.accent);
  const ramp = kit.box(slide, [0.061, 0.019, 0.205], [0, 0.094, 0.185], blue);
  ramp.rotation.x = 0.76;
  for (const x of [-0.066, 0.066]) for (const z of [-0.051, 0.051]) {
    kit.rod(swings, [x, 0, z], [x, 0.169, 0], 0.009);
  }
  kit.rod(swings, [-0.077, 0.169, 0], [0.077, 0.169, 0], 0.011, kit.accent);
  for (const x of [-0.026, 0.026]) kit.rod(swings, [x, 0.161, 0], [x, 0.065, 0], 0.0035, kit.metal);
  kit.box(swings, [0.067, 0.012, 0.034], [0, 0.059, 0], blue);
}

function tree(kit, parent, index, crowns) {
  const height = 0.16 + (index % 3) * 0.019;
  kit.rod(parent, [0, 0, 0], [0, height, 0], 0.01, kit.metal);
  kit.sphere(parent, [0.065, 0.077, 0.067], [0, height + 0.016, 0], crowns[index % 2]);
  if (!kit.mobile) kit.sphere(parent, [0.049, 0.057, 0.05], [0.039, height + 0.042, 0.018], crowns[(index + 1) % 2]);
}

export function courtyard(group, map, mobile) {
  const site = map.preview?.sites?.b7;
  if (!site) return null;
  const { x, z } = toScene(site.point), radius = site.radius / METRES_PER_UNIT;
  const kit = modelKit(group, mobile), old = lambert('#697984'), stone = lambert('#b3b0a1');
  const original = groundDisk(group, map, x, z, radius, radius * 0.86, old, 0.044, mobile);
  const paved = groundDisk(group, map, x, z, radius, radius * 0.86, stone, 0.051, mobile);
  original(1);
  const prop = (dx, dz, angle = 0) => {
    const parent = groundGroup(group, map, x + radius * dx, z + radius * dz, angle);
    parent.position.y += 0.036;
    return parent;
  };
  const inner = prop(0.03, -0.18, 0.45);
  playground(kit, inner);
  const playRubber = groundDisk(group, map, inner.position.x, inner.position.z, radius * 0.54, radius * 0.44, lambert('#4f918b'), 0.054, mobile);
  const benches = [prop(-0.55, -0.38, 0.52), prop(0.23, 0.54, 2.1)];
  benches.forEach(parent => bench(kit, parent));
  const warm = basic('#fff3cf');
  const fixtures = [prop(0.63, 0.26), prop(-0.58, 0.44)].map(parent => ({ parent, ...lamp(kit, parent, warm) }));
  const crowns = [lambert('#719e78'), lambert('#95b088')];
  const trees = [[-0.8, 0.02], [-0.34, -0.66], [0.47, -0.51], [0.77, -0.11], [0.41, 0.61], [-0.31, 0.59], [-0.68, 0.34]]
    .slice(0, mobile ? 5 : 7).map(([dx, dz], i) => {
      const parent = prop(dx, dz);
      tree(kit, parent, i, crowns);
      return parent;
    });
  const walks = [
    [[-0.72, 0.40], [-0.25, 0.34], [0.23, 0.35], [0.75, 0.39]],
    [[-0.21, 0.78], [-0.12, 0.45], [-0.21, 0.13], [-0.44, -0.32], [-0.30, -0.71]],
  ].map(path => {
    const points = path.map(([dx, dz]) => terrainPoint(map, x + dx * radius, z + dz * radius, 0.056));
    return traceRoute(group, new THREE.CatmullRomCurve3(points), '#fff4dc', 0.013);
  });
  for (const item of [inner, ...trees, ...benches]) softShadow(group, map, item.position.x + 0.04, item.position.z + 0.027, 0.12, 0.09, mobile, 0.060);
  return {
    ...framed(terrainPoint(map, x, z, 0.045), [0.61, 1.73, 1.24], mobile, 1.07),
    update(t, dark) {
      const fill = ease((t - 0.56) / 1.45);
      paved(fill);
      playRubber(ease((t - 1.02) / 1.25));
      stone.color.set(dark ? '#828981' : '#c7baa4');
      walks.forEach((draw, i) => draw(ease((t - 1.08 - i * 0.21) / 1.27)));
      reveal(inner, (t - 1.83) / 0.69);
      benches.forEach((seat, i) => reveal(seat, (t - 2.02 - i * 0.15) / 0.52));
      trees.forEach((item, i) => reveal(item, (t - 2.04 - i * 0.15) / 0.73));
      fixtures.forEach(({ parent, halo }, i) => {
        reveal(parent, (t - 2.43 - i * 0.18) / 0.59);
        halo.material.opacity = dark ? 0.94 * ease((t - 2.98 - i * 0.13) / 0.57) : 0;
      });
      warm.color.set(dark ? '#fff1be' : '#bfb6a0');
      return t < 3.75;
    },
  };
}
