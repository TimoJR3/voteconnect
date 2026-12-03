import * as THREE from '../vendor/three.module.min.js';
import { METRES_PER_UNIT, pairs, toScene } from '../map-data.js';
import { basic, brass, ease, frameSites, mint, modelKit, traceRoute } from './common.js';

function schoolCluster(map, mobile) {
  const anchor = map.points.b6.point;
  const schools = (map.schools ?? [])
    .filter(school => school.building && /^(?:школа|лицей|гимназия)/i.test(school.name))
    .map(school => ({ ...school, distance: Math.hypot(school.point[0] - anchor[0], school.point[1] - anchor[1]) }))
    .sort((a, b) => a.distance - b.distance);
  const cluster = [];
  for (const school of schools) {
    if (cluster.length === (mobile ? 5 : 6)) break;
    if (cluster.some(other => Math.hypot(other.point[0] - school.point[0], other.point[1] - school.point[1]) < 295)) continue;
    cluster.push(school);
  }
  return cluster;
}

function schoolModel(kit, map, school, warm, edgeMaterial) {
  const rings = school.building.rings.map(ring => pairs(ring).map(toScene));
  const vertices = rings.flat(), ring = rings[0];
  const x = ring.reduce((sum, p) => sum + p.x / ring.length, 0), z = ring.reduce((sum, p) => sum + p.z / ring.length, 0);
  // Match the source map's flat roof, even where the building straddles the elevation grid.
  const top = vertices.reduce((sum, p) => sum + map.height(p.x, p.z) / vertices.length, 0)
    + school.building.height / METRES_PER_UNIT;
  const ground = map.height(x, z);
  const shape = points => points.map(p => new THREE.Vector2(p.x - x, z - p.z));
  const outline = new THREE.Shape(shape(ring));
  outline.holes = rings.slice(1).map(points => new THREE.Path(shape(points)));
  const roof = new THREE.Mesh(new THREE.ShapeGeometry(outline), kit.porcelain);
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(x, top + 0.014, z);
  kit.group.add(roof);

  const windows = new THREE.Group();
  kit.group.add(windows);
  const clockwise = THREE.ShapeUtils.isClockWise(ring.map(p => new THREE.Vector2(p.x, p.z)));
  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return { a, b, length: Math.hypot(b.x - a.x, b.z - a.z) };
  }).filter(edge => edge.length > 0.11).sort((a, b) => b.length - a.length);
  for (const { a, b, length } of edges.slice(0, kit.mobile ? 3 : 5)) {
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const outside = clockwise ? 1 : -1;
    const count = THREE.MathUtils.clamp(Math.floor(length / 0.11), 2, kit.mobile ? 4 : 7);
    for (let i = 0; i < count; i++) {
      const step = length * (i + 0.5) / count;
      const piece = kit.box(windows, [length / count * 0.57, 0.038, 0.025],
        [a.x + dx * step - dz * 0.013 * outside, top - 0.048, a.z + dz * step + dx * 0.013 * outside], warm);
      piece.rotation.y = Math.atan2(-dz, dx);
    }
  }
  const ringRadius = Math.max(0.35, ...ring.map(p => Math.hypot(p.x - x, p.z - z))) + 0.15;
  const beacon = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, 0.017, 7, kit.mobile ? 24 : 44), edgeMaterial);
  beacon.rotation.x = -Math.PI / 2;
  const halo = kit.glow(kit.group, [x, top, z], ringRadius * 3.2, mint);
  kit.group.add(beacon);
  return {
    center: new THREE.Vector3(x, top + 0.77, z),
    animate(t, dark) {
      const rise = ease((t - 0.31) / 0.94);
      const radius = ease((t - 0.26) / 0.66);
      windows.visible = t > 0.12;
      beacon.visible = radius > 0;
      beacon.position.set(x, top + 0.06 + rise * 0.71, z);
      beacon.scale.setScalar(Math.max(0.001, radius));
      halo.position.y = Math.max(ground, top) + 0.20 + rise * 0.55;
      halo.material.opacity = (dark ? 0.54 : 0.15) * rise;
    },
  };
}

function networkEdges(sites) {
  // Link each campus to the nearest campus already in the network, then add a cross-link.
  const edges = [];
  for (let i = 1; i < sites.length; i++) {
    let best = 0;
    for (let j = 1; j < i; j++) if (sites[i].center.distanceToSquared(sites[j].center) < sites[i].center.distanceToSquared(sites[best].center)) best = j;
    edges.push([best, i]);
  }
  const extra = sites.map((site, i) => ({ i, length: sites[0].center.distanceToSquared(site.center) }))
    .filter(({ i }) => i > 0 && !edges.some(([a, b]) => a === 0 && b === i)).sort((a, b) => a.length - b.length)[0];
  if (extra) edges.push([0, extra.i]);
  return edges;
}

export function schoolNetwork(group, map, mobile) {
  const schools = schoolCluster(map, mobile);
  if (schools.length < 4) return null;
  const kit = modelKit(group, mobile), warm = basic(brass), edgeMaterial = basic(mint);
  const sites = schools.map(school => schoolModel(kit, map, school, warm, edgeMaterial));
  const lines = networkEdges(sites).map(([a, b]) => {
    const start = sites[a].center, end = sites[b].center;
    const middle = start.clone().lerp(end, 0.5);
    middle.y += Math.min(start.distanceTo(end) * 0.18, 1.4);
    const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
    const trace = traceRoute(group, curve, '#2bad9a', 0.030);
    const signal = kit.glow(group, [0, 0, 0], 0.86, '#94ffec');
    return { trace, signal, curve };
  });
  return {
    ...frameSites(sites.map(s => s.center), [0.63, 1.70, -0.60], mobile, 1.03),
    update(t, dark) {
      warm.color.set(dark ? '#ffd392' : '#f5ad64');
      edgeMaterial.color.set(dark ? mint : '#198b80');
      sites.forEach((site, i) => site.animate(t - 0.52 - i * 0.22, dark));
      lines.forEach(({ trace, signal, curve }, i) => {
        const progress = ease((t - 1.25 - i * 0.22) / 0.95);
        trace(progress);
        signal.visible = progress > 0 && progress < 1;
        curve.getPointAt(progress, signal.position);
        signal.material.opacity = dark ? 0.94 : 0.54;
      });
      return t < 3.55;
    },
  };
}
