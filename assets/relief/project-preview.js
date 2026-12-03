import * as THREE from './vendor/three.module.min.js';
import { pairs, sceneElevation, toScene } from './map-data.js';

const clamp = THREE.MathUtils.clamp;
const ease = (value) => THREE.MathUtils.smoothstep(value, 0, 1);
const colour = (value) => new THREE.Color(value);

function routeNear(lines, anchor, minLength, maxLength) {
  const point = new THREE.Vector2(...anchor);
  const from = new THREE.Vector2(), to = new THREE.Vector2(), closest = new THREE.Vector2();
  const segment = new THREE.Line3();
  const probe = new THREE.Vector3(point.x, 0, point.y), hit = new THREE.Vector3();
  let best;
  for (const line of lines) {
    const points = pairs(line);
    const distance = [0];
    let nearest = Infinity, at = 0;
    for (let i = 1; i < points.length; i++) {
      from.set(...points[i - 1]); to.set(...points[i]);
      segment.start.set(from.x, 0, from.y); segment.end.set(to.x, 0, to.y);
      segment.closestPointToPoint(probe, true, hit);
      const gap = closest.set(hit.x, hit.z).distanceTo(point);
      const length = from.distanceTo(to);
      if (gap < nearest) {
        nearest = gap;
        at = distance[i - 1] + closest.distanceTo(from);
      }
      distance.push(distance[i - 1] + length);
    }
    if (distance.at(-1) >= minLength && (!best || nearest < best.nearest)) best = { points, distance, at, nearest };
  }
  if (!best || best.nearest > 180) return null;
  const { points, distance, at } = best;
  const end = distance.at(-1), length = Math.min(end, maxLength);
  const start = clamp(at - length / 2, 0, end - length);
  function sample(offset) {
    const next = distance.findIndex((value, i) => i > 0 && value >= offset);
    const i = next < 0 ? distance.length - 1 : next;
    const t = (offset - distance[i - 1]) / (distance[i] - distance[i - 1] || 1);
    return points[i - 1].map((value, j) => THREE.MathUtils.lerp(value, points[i][j], t));
  }
  return [sample(start), ...points.filter((p, i) => distance[i] > start && distance[i] < start + length), sample(start + length)];
}

function routeCurve(map, route) {
  return new THREE.CatmullRomCurve3(route.map((point) => {
    const { x, z } = toScene(point);
    return new THREE.Vector3(x, map.height(x, z) + 0.045, z);
  }));
}

function traceRoute(group, curve, tint, radius) {
  const sections = 80, sides = 6;
  const geometry = new THREE.TubeGeometry(curve, sections, radius, sides, false);
  const material = new THREE.MeshBasicMaterial({ color: tint, opacity: 0.76, transparent: true, depthWrite: false });
  const shine = new THREE.Mesh(geometry, material);
  shine.renderOrder = 8;
  group.add(shine);
  return (progress) => geometry.setDrawRange(0, Math.floor(clamp(progress, 0, 1) * sections) * sides * 6);
}

function haloTexture() {
  const size = 48, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dist = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
    const i = (y * size + x) * 4;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
    pixels[i + 3] = Math.round(Math.exp(-4.6 * dist * dist) * (1 - ease((dist - 0.55) / 0.45)) * 255);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

let glow;
function glowMaterial(tint, depthTest = true) {
  glow ??= haloTexture();
  return new THREE.MeshBasicMaterial({ map: glow, color: tint, transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending });
}

function lampPools(map, point, size, material) {
  const geometry = new THREE.PlaneGeometry(size, size, 6, 6).rotateX(-Math.PI / 2);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, map.height(point.x + vertices.getX(i), point.z + vertices.getZ(i)) - point.y + 0.10);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(point);
  mesh.renderOrder = 9;
  return mesh;
}

function lighting(group, curve, map) {
  const rise = 0.32;
  const metal = new THREE.MeshLambertMaterial({ color: '#b8c5c6' });
  const warm = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
  const pole = new THREE.CylinderGeometry(0.012, 0.023, rise, 8).translate(0, rise / 2, 0);
  const arm = new THREE.BoxGeometry(0.10, 0.018, 0.022);
  const lantern = new THREE.BoxGeometry(0.058, 0.024, 0.04);
  const trace = traceRoute(group, curve, '#c7a576', 0.010);
  const lake = map.water.find(water => water.kind === 'lake' && /ак[-‐ ]г[ёе]ль/i.test(water.name ?? ''));
  const lakeLabel = map.labels.find(label => label.kind === 'lake');
  const fixtures = Array.from({ length: 8 }, (_, i) => {
    const p = curve.getPointAt(0.07 + 0.86 * i / 7);
    const post = new THREE.Group();
    post.position.copy(p);
    const reach = new THREE.Mesh(arm, metal);
    reach.position.set(0.035, rise - 0.018, 0);
    const light = new THREE.Mesh(lantern, warm);
    light.position.set(0.079, rise - 0.018, 0);
    post.add(new THREE.Mesh(pole, metal), reach, light);
    group.add(post);

    const pool = lampPools(map, p, 0.57, glowMaterial('#eba648'));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: '#ffcb75', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.position.copy(light.position);
    halo.scale.set(0.36, 0.36, 1);
    halo.renderOrder = 11;
    post.add(halo);
    group.add(pool);
    let reflection;
    if (lake && lakeLabel) {
      const across = new THREE.Vector2(lakeLabel.x - p.x, lakeLabel.z - p.z).normalize();
      const surface = sceneElevation(lake.level, map.meta) + 0.042;
      const geometry = new THREE.PlaneGeometry(0.29, 0.86).rotateX(-Math.PI / 2);
      reflection = new THREE.Mesh(geometry, glowMaterial('#b87f42'));
      reflection.position.set(p.x + across.x * 0.43, surface, p.z + across.y * 0.43);
      reflection.rotation.y = Math.atan2(across.x, across.y);
      reflection.renderOrder = 10;
      group.add(reflection);
    }
    return { post, pool, halo, light, reflection };
  });
  return (t) => {
    trace(ease((t - 0.62) / 2.4));
    fixtures.forEach(({ post, pool, halo, light, reflection }, i) => {
      const age = t - 0.72 - i * 0.235;
      const growth = ease(age / 0.42), power = ease((age - 0.23) / 0.50);
      post.visible = growth > 0;
      post.scale.y = Math.max(0.001, growth);
      light.visible = power > 0;
      halo.material.opacity = 0.78 * power;
      pool.material.opacity = 0.68 * power;
      pool.visible = power > 0;
      if (reflection) {
        reflection.material.opacity = 0.27 * power;
        reflection.visible = power > 0;
      }
    });
    return t < 3.25;
  };
}

function busModel() {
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
    for (const z of [-0.238, -0.075, 0.088, 0.25]) box([0.009, 0.12, 0.137], glass, [side * 0.185, 0.285, z]);
    for (const z of [-0.235, 0.235]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.042, 12), tires);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.152, 0.067, z);
      bus.add(wheel);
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
  return bus;
}

function eveningBus(group, curve) {
  const bus = busModel(), trace = traceRoute(group, curve, '#62e1cd', 0.021);
  const lamps = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow ??= haloTexture(), color: '#ffdea7', transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.84,
  }));
  lamps.position.set(0, 0.16, 0.4);
  lamps.scale.set(0.74, 0.27, 1);
  bus.add(lamps);
  group.add(bus);
  const tangent = new THREE.Vector3();
  return (t) => {
    const distance = ease((t - 0.67) / 2.75);
    bus.visible = t >= 0.60;
    curve.getPointAt(0.04 + 0.90 * distance, bus.position);
    curve.getTangentAt(0.04 + 0.90 * distance, tangent);
    bus.rotation.y = Math.atan2(tangent.x, tangent.z);
    trace(0.03 + 0.90 * distance);
    return t < 3.45;
  };
}

export function createProjectPreview(id, map, mobile) {
  const night = id === 'b3';
  const path = routeNear(map.roads[night ? 2 : 1], map.points[id].point, night ? 145 : 280, night ? 320 : 420);
  if (!path) return null;
  const curve = routeCurve(map, path);
  const group = new THREE.Group();
  const update = night ? lighting(group, curve, map) : eveningBus(group, curve);
  const target = curve.getPointAt(night ? 0.48 : 0.54);
  const scale = mobile ? 1.17 : 1;
  const offset = (night ? new THREE.Vector3(3.9, 5.8, 4.7) : new THREE.Vector3(5.5, 7.4, -5.3)).multiplyScalar(scale);
  return { group, position: target.clone().add(offset), target, night, update };
}
