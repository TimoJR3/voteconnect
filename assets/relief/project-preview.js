import * as THREE from './vendor/three.module.min.js';
import { sceneElevation } from './map-data.js';
import { disposePreview, ease, framed, haloTexture, routeCurve, routeNear, traceRoute } from './previews/common.js';
import { crossing, cycling, eveningBus, shelters } from './previews/transport.js';
import { courtyard, dogPark } from './previews/places.js';
import { schoolNetwork } from './previews/schools.js';

function glowMaterial(glow, tint, depthTest = true) {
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

function lighting(group, curve, map, mobile) {
  const glow = haloTexture();
  const count = mobile ? 6 : 8;
  const rise = 0.32;
  const metal = new THREE.MeshLambertMaterial({ color: '#b8c5c6' });
  const warm = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
  const pole = new THREE.CylinderGeometry(0.012, 0.023, rise, 8).translate(0, rise / 2, 0);
  const arm = new THREE.BoxGeometry(0.10, 0.018, 0.022);
  const lantern = new THREE.BoxGeometry(0.058, 0.024, 0.04);
  const trace = traceRoute(group, curve, '#c7a576', 0.010);
  const lake = map.water.find(water => water.kind === 'lake' && /ак[-‐ ]г[ёе]ль/i.test(water.name ?? ''));
  const lakeLabel = map.labels.find(label => label.kind === 'lake');
  const fixtures = Array.from({ length: count }, (_, i) => {
    const p = curve.getPointAt(0.07 + 0.86 * i / (count - 1));
    p.y = map.height(p.x, p.z) + 0.022;
    const post = new THREE.Group();
    post.position.copy(p);
    const reach = new THREE.Mesh(arm, metal);
    reach.position.set(0.035, rise - 0.018, 0);
    const light = new THREE.Mesh(lantern, warm);
    light.position.set(0.079, rise - 0.018, 0);
    post.add(new THREE.Mesh(pole, metal), reach, light);
    group.add(post);

    const pool = lampPools(map, p, 0.57, glowMaterial(glow, '#eba648'));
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
      reflection = new THREE.Mesh(geometry, glowMaterial(glow, '#b87f42'));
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

function existingPreview(id, group, map, mobile) {
  const night = id === 'b3';
  const path = routeNear(map.roads[night ? 2 : 1], map.points[id].point, night ? 145 : 280, night ? 320 : 420);
  if (!path) return null;
  const curve = routeCurve(map, path);
  const target = curve.getPointAt(night ? 0.48 : 0.54);
  return {
    ...framed(target, night ? [3.9, 5.8, 4.7] : [5.5, 7.4, -5.3], mobile, 1.17),
    night,
    update: night ? lighting(group, curve, map, mobile) : eveningBus(group, curve, map, mobile),
  };
}

const previews = { b1: crossing, b4: shelters, b5: dogPark, b6: schoolNetwork, b7: courtyard, b8: cycling };

export function createProjectPreview(id, map, mobile = false) {
  if (!map.points[id]) return null;
  const build = id === 'b2' || id === 'b3' ? existingPreview.bind(null, id) : previews[id];
  if (!build) return null;
  const group = new THREE.Group();
  group.name = 'budget-preview-' + id;
  const effect = build(group, map, mobile);
  if (!effect) return null;
  return { group, night: false, ...effect, dispose: () => disposePreview(group) };
}
