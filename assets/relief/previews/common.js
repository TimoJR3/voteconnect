import * as THREE from '../vendor/three.module.min.js';
import { pairs, toScene } from '../map-data.js';

export const clamp = THREE.MathUtils.clamp;
export const ease = (value) => THREE.MathUtils.smoothstep(value, 0, 1);

export function routeNear(lines, anchor, minLength, maxLength) {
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

export function routeCurve(map, route) {
  const samples = [route[0]];
  for (let i = 1; i < route.length; i++) {
    const [x, z] = route[i - 1], [endX, endZ] = route[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(endX - x, endZ - z) / 17));
    for (let j = 1; j <= steps; j++) samples.push([x + (endX - x) * j / steps, z + (endZ - z) * j / steps]);
  }
  return new THREE.CatmullRomCurve3(samples.map(point => {
    const { x, z } = toScene(point);
    return terrainPoint(map, x, z, 0.046);
  }));
}

export function traceRoute(group, curve, tint, radius) {
  const sections = 80, sides = 6;
  const geometry = new THREE.TubeGeometry(curve, sections, radius, sides, false);
  const material = new THREE.MeshBasicMaterial({ color: tint, opacity: 0.76, transparent: true, depthWrite: false });
  const shine = new THREE.Mesh(geometry, material);
  shine.renderOrder = 8;
  group.add(shine);
  return (progress) => geometry.setDrawRange(0, Math.floor(clamp(progress, 0, 1) * sections) * sides * 6);
}

export function haloTexture() {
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

export const brass = '#ffc074';
export const mint = '#62e1cd';
export const lambert = color => new THREE.MeshLambertMaterial({ color });
export const basic = color => new THREE.MeshBasicMaterial({ color });

export function terrainPoint(map, x, z, lift = 0.015) {
  return new THREE.Vector3(x, map.height(x, z) + lift, z);
}

export function groundGroup(parent, map, x, z, angle = 0) {
  const group = new THREE.Group();
  group.position.copy(terrainPoint(map, x, z));
  group.rotation.y = angle;
  parent.add(group);
  return group;
}

export function reveal(object, progress) {
  const growth = ease(progress);
  object.visible = growth > 0;
  object.scale.y = Math.max(0.001, growth);
}

export function modelKit(group, mobile) {
  const cube = new THREE.BoxGeometry();
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, mobile ? 8 : 12);
  const sphere = new THREE.SphereGeometry(1, mobile ? 8 : 12, 8);
  const up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  const porcelain = lambert('#f5ede1'), metal = lambert('#526977'), accent = lambert('#3ea08f');
  let halo;
  function mesh(parent, geometry, material, size, point) {
    const piece = new THREE.Mesh(geometry, material);
    piece.position.set(...point);
    piece.scale.set(...size);
    parent.add(piece);
    return piece;
  }
  function rod(parent, a, b, radius, material = porcelain) {
    direction.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const middle = a.map((v, i) => (v + b[i]) / 2);
    const piece = mesh(parent, cylinder, material, [radius, direction.length(), radius], middle);
    piece.quaternion.setFromUnitVectors(up, direction.normalize());
    return piece;
  }
  function glow(parent, point, size, tint, opacity = 0.75) {
    halo ??= haloTexture();
    const material = new THREE.SpriteMaterial({
      map: halo, color: tint, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(...point);
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = 12;
    parent.add(sprite);
    return sprite;
  }
  return {
    group, mobile, porcelain, metal, accent, rod, glow,
    box: (parent, size, point, material = porcelain) => mesh(parent, cube, material, size, point),
    sphere: (parent, size, point, material = porcelain) => mesh(parent, sphere, material, size, point),
  };
}

export function routeFrame(curve, offset) {
  const point = curve.getPointAt(offset);
  const direction = curve.getTangentAt(offset);
  const yaw = Math.atan2(direction.x, direction.z);
  return { point, yaw, right: new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)) };
}

export function drive(object, map, curve, offset, lane = 0) {
  const { point, yaw, right } = routeFrame(curve, offset);
  object.position.copy(point).addScaledVector(right, lane);
  object.position.y = map.height(object.position.x, object.position.z) + 0.033;
  object.rotation.y = yaw;
}

export function closestOffset(curve, point) {
  let offset = 0, closest = Infinity;
  for (let i = 0; i <= 160; i++) {
    const p = curve.getPointAt(i / 160);
    const d = Math.hypot(p.x - point.x, p.z - point.z);
    if (d < closest) { offset = i / 160; closest = d; }
  }
  return offset;
}

// Each band contains its own triangles, so the new surface can grow without moving its vertices off the ground.
export function groundDisk(group, map, x, z, rx, rz, material, lift, mobile) {
  const sectors = mobile ? 20 : 32, bands = 20;
  const points = [], indices = [];
  for (let ring = 0; ring <= bands; ring++) for (let j = 0; j < sectors; j++) {
    const angle = j * 2 * Math.PI / sectors;
    const p = terrainPoint(map, x + Math.cos(angle) * rx * ring / bands, z + Math.sin(angle) * rz * ring / bands, lift);
    points.push(p.x, p.y, p.z);
    if (ring === 0) continue;
    const a = (ring - 1) * sectors + j, b = (ring - 1) * sectors + (j + 1) % sectors;
    indices.push(a, b, a + sectors, b, b + sectors, a + sectors);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, material));
  return (progress) => geometry.setDrawRange(0, Math.round(clamp(progress, 0, 1) * bands) * sectors * 6);
}

export function softShadow(group, map, x, z, radiusX, radiusZ, mobile, lift = 0.039) {
  if (mobile) return;
  const geometry = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2, 8, 8).rotateX(-Math.PI / 2);
  const coords = geometry.attributes.position;
  for (let i = 0; i < coords.count; i++) {
    coords.setY(i, map.height(x + coords.getX(i), z + coords.getZ(i)) + lift);
  }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 uvAt;
      void main() {
        uvAt = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 uvAt;
      void main() {
        float shade = 1. - smoothstep(.08, .50, length(uvAt - .5));
        gl_FragColor = vec4(.06, .12, .14, .29 * shade);
      }
    `,
  });
  const shadow = new THREE.Mesh(geometry, material);
  shadow.position.set(x, 0, z);
  shadow.renderOrder = 3;
  group.add(shadow);
}

export function framed(target, offset, mobile, portraitScale = 1.2) {
  return {
    target,
    position: target.clone().add(new THREE.Vector3(...offset).multiplyScalar(mobile ? portraitScale : 1)),
    shift: { x: 0, y: mobile ? -0.09 : 0 },
  };
}

export function frameSites(points, direction, mobile, padding) {
  const box = new THREE.Box3().setFromPoints(points);
  const target = box.getCenter(new THREE.Vector3());
  const offset = new THREE.Vector3(...direction).normalize();
  const shift = { x: 0, y: mobile ? -0.10 : 0.065 };
  const camera = new THREE.PerspectiveCamera(34, mobile ? 1.06 : 0.94);
  const projection = new THREE.Vector3();
  let distance = box.getSize(new THREE.Vector3()).length() + padding * 2;
  for (let attempt = 0; attempt < 18; attempt++) {
    camera.position.copy(target).addScaledVector(offset, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const fits = points.every(point => {
      projection.copy(point).project(camera);
      const gap = padding / distance;
      const y = projection.y - shift.y * 2;
      return Math.abs(projection.x) + gap < 0.86 && y + gap < (mobile ? 0.75 : 0.55) && y - gap > (mobile ? -0.44 : -0.81);
    });
    if (fits) break;
    distance *= 1.08;
  }
  return { target, position: camera.position.clone(), shift };
}

export function disposePreview(group) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  group.traverse(object => {
    if (object.geometry && !object.isSprite) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    if (material.map) textures.add(material.map);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}
