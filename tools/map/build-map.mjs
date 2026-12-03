import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { area, buildingHeight, clipLine, contains, joinWays, nearestOnSegment, quantize, seaPolygons } from './geometry.mjs';
import { fetchElevation } from './elevation.mjs';
import { makeFallback } from '../../assets/relief/make-fallback.mjs';
import { buildingRecords, pairs } from '../../assets/relief/map-data.js';

const BBOX = [42.941, 47.441, 43.022, 47.563]; // south, west, north, east
const COAST_BBOX = [42.934, 47.431, 43.031, 47.580];
const ENDPOINTS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const DEST = new URL('../../assets/relief/data/', import.meta.url);
const RAD = Math.PI / 180;
const METRES_LAT = 6371008.8 * RAD;
const [south, west, north, east] = BBOX;
const center = [(south + north) / 2, (west + east) / 2];
const metresLon = METRES_LAT * Math.cos(center[0] * RAD);
const width = (east - west) * metresLon, depth = (north - south) * METRES_LAT;
const bounds = [-width / 2, -depth / 2, width / 2, depth / 2];
const project = ({ lat, lon }) => [(lon - center[1]) * metresLon, (center[0] - lat) * METRES_LAT];
const gps = ([x, z]) => [center[0] - z / METRES_LAT, center[1] + x / metresLon];
const inBounds = ([x, z]) => x >= bounds[0] && z >= bounds[1] && x <= bounds[2] && z <= bounds[3];
const closed = (ring) => ring.length > 3 && ring[0].join() === ring.at(-1).join();
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const osmID = (e) => `${e.type}/${e.id}`;
const named = (e) => e.tags['name:ru'] || e.tags.name || '';
const centreOf = (points) => points.reduce(([x, z], p) => [x + p[0] / points.length, z + p[1] / points.length], [0, 0]);
const flat = (ring) => ring.flat();
const ringQuantize = (ring, tolerance) => quantize(closed(ring) ? ring : ring.concat([ring[0]]), tolerance, true);

const previewFilters = ['nwr[amenity=school]', 'node[highway=bus_stop]', 'node[highway=crossing]'];
const avenueFilter = 'way[highway][name~"Акушинского|Расула Гамзатова|Р[.] Гамзатова",i]';

function overpassQuery(previewOnly) {
  const filters = [
    'way[building]', 'relation[building][type=multipolygon]', 'way[highway]',
    'wr[natural=water]', 'wr[water]', 'nwr[name][place]', 'nwr[name][natural~"peak|ridge|hill"]',
    ...previewFilters, 'nwr[leisure~"park|dog_park"]',
  ];
  const query = (previewOnly ? [...previewFilters, avenueFilter] : filters).map(f => `${f}(${BBOX});`).join('');
  const coastline = previewOnly ? '' : `way[natural=coastline](${COAST_BBOX});`;
  return `[out:json][timeout:120];(${query}${coastline});out geom;`;
}

async function fetchOSM(previewOnly = false) {
  const errors = [];
  for (const endpoint of process.env.RELIEF_OVERPASS_URL ? [process.env.RELIEF_OVERPASS_URL] : ENDPOINTS) {
    try {
      const url = new URL(endpoint);
      url.searchParams.set('data', overpassQuery(previewOnly));
      const response = await fetch(url, { signal: AbortSignal.timeout(145_000), headers: { 'User-Agent': 'VoteConnect map build/1.0' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.remark || !data.osm3s?.timestamp_osm_base || !(data.elements?.length >= (previewOnly ? 50 : 1000))) {
        throw new Error(data.remark || 'Incomplete Overpass response');
      }
      return { data, endpoint };
    } catch (error) {
      const message = `${endpoint}: ${error.message}${error.cause ? ` (${error.cause.message})` : ''}`;
      console.warn(message);
      errors.push(message);
    }
  }
  throw new Error(`Could not download OpenStreetMap data.\n${errors.join('\n')}`);
}

function shape(e) {
  if (closed(e.line)) return [{ rings: [e.line], outerIds: [] }];
  const members = e.members?.filter(m => m.geometry?.length && m.type === 'way') ?? [];
  const rings = (inner) => joinWays(members.filter(m => (m.role === 'inner') === inner).map(m => m.geometry.map(project))).filter(closed);
  const outerIds = members.map(m => m.ref);
  const inner = rings(true);
  return rings(false).map(outer => ({ rings: [outer, ...inner.filter(hole => contains(outer, hole[0]))], outerIds }));
}

function clipRing(ring) {
  let polygon = closed(ring) ? ring.slice(0, -1) : ring;
  for (const [axis, edge, sign] of [[0, bounds[0], 1], [1, bounds[1], 1], [0, bounds[2], -1], [1, bounds[3], -1]]) {
    const clipped = [];
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i], q = polygon[(i + 1) % polygon.length];
      const a = (p[axis] - edge) * sign >= 0, b = (q[axis] - edge) * sign >= 0;
      if (a) clipped.push(p);
      if (a !== b) {
        const t = (edge - p[axis]) / (q[axis] - p[axis]);
        const cross = p.map((v, j) => v + t * (q[j] - v));
        cross[axis] = edge;
        clipped.push(cross);
      }
    }
    polygon = clipped;
  }
  return polygon;
}

function encodeBuildings(buildings) {
  const bytes = 4 + buildings.reduce((sum, b) => sum + 4 + b.rings.reduce((n, r) => n + 2 + r.length * 4, 0), 0);
  const bin = Buffer.allocUnsafe(bytes);
  bin.writeUInt32LE(buildings.length);
  let i = 4;
  for (const { rings, height } of buildings) {
    i = bin.writeUInt16LE(Math.round(height * 10), i);
    i = bin.writeUInt16LE(rings.length, i);
    for (const ring of rings) {
      i = bin.writeUInt16LE(ring.length, i);
      for (const [x, z] of ring) {
        i = bin.writeInt16LE(x, i);
        i = bin.writeInt16LE(z, i);
      }
    }
  }
  return bin;
}

function polygons(elements, filter, tolerance, minimum) {
  const nested = new Set();
  return elements.filter(filter).sort((a, b) => Number(b.type === 'relation') - Number(a.type === 'relation')).flatMap(e => {
    if (e.type === 'way' && nested.has(e.id)) return [];
    return shape(e).flatMap(({ rings, outerIds }) => {
      const clipped = rings.map(clipRing);
      if (clipped[0].length < 3 || area(clipped[0]) < minimum) return [];
      const cleaned = clipped.filter(r => r.length >= 3).map(r => ringQuantize(r, tolerance));
      if (cleaned[0].length < 3 || area(cleaned[0]) < minimum) return [];
      outerIds.forEach(id => nested.add(id));
      return [{ e, rings: cleaned.filter(r => r.length > 2 && area(r) >= 1) }];
    });
  });
}

const AVENUES = [
  [/акушинского/i, 'просп. Акушинского'], [/петра (?:i|первого)(?:$|\s)/i, 'просп. Петра I'],
  [/расула гамзатова|р[.]\s*гамзатова/i, 'просп. Расула Гамзатова'], [/имама шамиля/i, 'просп. Имама Шамиля'],
];
function roadClass(e) {
  const kind = e.tags.highway;
  if (AVENUES.some(([pattern]) => pattern.test(named(e))) || /^(motorway|trunk|primary|secondary)(_link)?$/.test(kind)) return 0;
  if (/^(tertiary(_link)?|residential|unclassified|living_street|pedestrian)$/.test(kind)) return 1;
  if (/^(service|track|cycleway|path|footway|steps)$/.test(kind)) return 2;
  return -1;
}

function nearest(ways, p) {
  let best = null;
  for (const way of ways) for (let i = 1; i < way.line.length; i++) {
    const point = nearestOnSegment(p, way.line[i - 1], way.line[i]);
    const d = distance(p, point);
    if (inBounds(point) && (!best || d < best.distance)) best = { way, point, distance: d };
  }
  return best;
}

function projectElements(osm) {
  return osm.elements.filter(e => e.tags).map(e => {
    const line = e.geometry?.map(project) ?? [];
    const outer = e.members?.filter(m => m.role === 'outer').flatMap(m => m.geometry?.map(project) ?? []) ?? [];
    const footprint = line.length ? line : outer;
    const point = e.type === 'node' ? project(e) : footprint.length ? centreOf(footprint) : null;
    return { ...e, line, point };
  });
}

function edgeDistance(line, point, closed = false) {
  const count = closed ? line.length : line.length - 1;
  let gap = Infinity;
  for (let i = 0; i < count; i++) gap = Math.min(gap, distance(point, nearestOnSegment(point, line[i], line[(i + 1) % line.length])));
  return gap;
}

function openSite(anchor, buildings, layers, courtyard) {
  const local = buildings.filter(b => distance(b.point, anchor) < 280);
  const streets = layers.roads.map(ways => ways.map(pairs).filter(way => edgeDistance(way, anchor) < 240));
  const water = layers.water.map(w => w.rings.map(pairs));
  let best;
  for (let dz = -162; dz <= 162; dz += 6) for (let dx = -162; dx <= 162; dx += 6) {
    const gap = Math.hypot(dx, dz);
    if (gap > 162) continue;
    const point = [anchor[0] + dx, anchor[1] + dz];
    if (water.some(([ring, ...holes]) => (contains(ring, point) && !holes.some(h => contains(h, point))) || edgeDistance(ring, point, true) < 42)) continue;
    const neighbours = local.map(b => ({
      b, gap: contains(b.rings[0], point) ? 0 : edgeDistance(b.rings[0], point, true),
    })).sort((a, b) => a.gap - b.gap);
    if (courtyard && !neighbours[2]) continue;
    const limits = streets.map((ways, i) => Math.min(...ways.map(way => edgeDistance(way, point))) - [9, 6, 3][i]);
    const radius = Math.floor(Math.min(neighbours[0]?.gap - 2 || 0, ...limits, courtyard ? 35 : 33));
    if (radius < 15) continue;
    const quadrants = new Set(neighbours.filter(n => n.gap < 65).map(({ b }) =>
      Number(b.point[0] > point[0]) + 2 * Number(b.point[1] > point[1])));
    if (courtyard && quadrants.size < 3) continue;
    const score = radius * 2 - gap * 0.13 + (courtyard ? quadrants.size * 5 : 0);
    if (!best || score > best.score) best = { point, radius, score };
  }
  if (!best) throw new Error('No open space near the budget project anchor');
  return { point: best.point, radius: best.radius };
}

function previewLayers(elements, layers, records, source) {
  const { points } = layers;
  const buildings = Array.from(records, b => ({ ...b, point: centreOf(b.rings[0]) }));
  const candidates = elements.filter(e => e.tags.amenity === 'school' && e.point && inBounds(e.point))
    .sort((a, b) => Number(Boolean(named(b))) - Number(Boolean(named(a))) || Number(a.type === 'node') - Number(b.type === 'node'));
  const schools = [];
  for (const e of candidates) {
    const name = named(e);
    if (schools.some(s => (name && s.name === name) || distance(s.point, e.point) < 70)) continue;
    const school = { name, point: e.point.map(Math.round), osm: osmID(e) };
    const match = buildings.filter(b => distance(b.point, e.point) < 130 && area(b.rings[0]) >= 175)
      .map(b => ({ b, gap: contains(b.rings[0], e.point) ? 0 : edgeDistance(b.rings[0], e.point, true) }))
      .sort((a, b) => a.gap - b.gap)[0];
    if (match?.gap <= 90) school.building = { rings: match.b.rings.map(flat), height: match.b.height };
    schools.push(school);
  }
  const avenues = [0, 2].map(index => elements.filter(e => e.line.length > 1 && e.tags.highway && AVENUES[index][0].test(named(e))));
  const [akush, gamzatov] = avenues.map(ways => joinWays(ways.flatMap(e => clipLine(e.line, bounds))).map(line => flat(quantize(line, 1))));
  const stops = elements.filter(e => e.tags.highway === 'bus_stop' && e.point && inBounds(e.point))
    .filter(e => nearest(avenues[1], e.point)?.distance < 27)
    .map(e => ({ name: named(e), point: e.point.map(Math.round), osm: osmID(e) }));
  const crossings = elements.filter(e => e.tags.highway === 'crossing' && e.point && distance(points.b1.point, e.point) < 230)
    .filter(e => nearest(avenues[0], e.point)?.distance < 18)
    .map(e => ({ point: e.point.map(Math.round), osm: osmID(e) }));
  if (schools.length < 6 || !akush.length || !gamzatov.length || stops.length < 3) throw new Error('Insufficient OSM preview data');
  const sites = { b5: openSite(points.b5.point, buildings, layers, false), b7: openSite(points.b7.point, buildings, layers, true) };
  return { schools, preview: { source, akush, gamzatov, stops, crossings, sites } };
}

const previewSource = (osm, endpoint) => ({ endpoint, timestamp: osm.osm3s.timestamp_osm_base });

async function refreshPreviews() {
  const { data: osm, endpoint } = await fetchOSM(true);
  const path = new URL('map.json', DEST);
  const layers = JSON.parse(await readFile(path, 'utf8'));
  const bytes = await readFile(new URL('buildings.bin', DEST));
  const records = buildingRecords(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  Object.assign(layers, previewLayers(projectElements(osm), layers, records, previewSource(osm, endpoint)));
  await writeFile(path, JSON.stringify(layers) + '\n');
  console.log(`${layers.schools.length} schools, ${layers.preview.stops.length} stops, ${layers.preview.crossings.length} crossings`);
}

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

function closeCoastGaps(coastWays) {
  const gaps = [];
  const openWays = joinWays(coastWays, true).filter(line => !closed(line));
  for (const line of openWays) {
    const end = line.at(-1);
    if (!inBounds(end)) continue;
    const starts = openWays.filter(other => other !== line).map(other => other[0]).sort((a, b) => distance(a, end) - distance(b, end));
    if (starts[0] && distance(starts[0], end) <= 35) gaps.push([end, starts[0]]);
  }
  return gaps;
}

function locate(e, description, point = e.point, illustrative = false) {
  if (!point || !inBounds(point)) throw new Error(`Map point is outside the frame: ${description}`);
  const metres = point.map(Math.round);
  return { point: metres, latLon: gps(metres).map(v => Number(v.toFixed(5))), osm: osmID(e), description, illustrative };
}

function landmarks(elements, avenues, lakes, coast, coastWays, elevation) {
  const requireFeature = (e, name) => {
    if (!e) throw new Error(`OSM feature missing: ${name}`);
    return e;
  };
  const feature = (pattern, filter) => requireFeature(elements.find(e => filter(e) && pattern.test(named(e))), pattern);
  const city = feature(/^махачкала$/i, e => e.tags.place === 'city');
  const tarki = feature(/^тарки$/i, e => e.tags.place === 'town' && e.type === 'node');
  const settlement = feature(/редукторн/i, e => e.tags.place === 'suburb');
  const school = feature(/^кванториум$/i, e => e.tags.amenity === 'school');
  const lake = requireFeature(lakes.find(({ e }) => /ак[-‐ ]г[ёе]ль/i.test(named(e))), 'Ак-Гёль');
  const lakeCentre = centreOf(lake.rings[0]);
  const park = feature(/аллея ак[-‐ ]г[ёе]ль/i, e => e.tags.leisure === 'park');
  const [akush, peter, gamzatov, shamil] = avenues;
  const roadsideSchool = elements.filter(e => (e.tags.amenity === 'school' && /школа|гимназия|лицей/i.test(named(e))) && e.point && inBounds(e.point))
    .map(e => ({ e, anchor: nearest(akush, e.point) })).filter(({ anchor }) => anchor?.distance < 220)
    .sort((a, b) => a.anchor.distance - b.anchor.distance)[0];
  requireFeature(roadsideSchool, 'school on Akushinsky Avenue');
  const stop = elements.filter(e => e.tags.highway === 'bus_stop' && e.point && inBounds(e.point))
    .map(e => ({ e, anchor: nearest(gamzatov, e.point) })).filter(({ anchor }) => anchor?.distance < 25)
    .sort((a, b) => distance(a.e.point, city.point) - distance(b.e.point, city.point))[0];
  const gamzatovPoint = stop?.anchor ?? nearest(gamzatov, city.point);
  const peterPoint = nearest(peter, city.point);
  const shore = nearest(coastWays, city.point);
  const beach = nearest(coastWays, [
    (shore.point[0] + lakeCentre[0]) / 2,
    (shore.point[1] + lakeCentre[1]) / 2,
  ]);
  const lakeEdge = nearest([{ line: lake.rings[0].concat([lake.rings[0][0]]) }], park.point);
  const points = {
    b1: locate(roadsideSchool.anchor.way, `проспект Али-Гаджи Акушинского, рядом с «${named(roadsideSchool.e)}»`, roadsideSchool.anchor.point, true),
    b2: locate(tarki, 'центр посёлка Тарки'),
    b3: locate(lake.e, 'берег Ак-Гёля у аллеи Ак-Гель', lakeEdge.point),
    b4: locate(gamzatovPoint.way, `проспект Расула Гамзатова${named(stop?.e ?? { tags: {} }) ? `, у остановки «${named(stop.e)}»` : ', у остановки в центре'}`, gamzatovPoint.point, true),
    b5: locate(settlement, 'центр Редукторного посёлка'),
    b6: locate(school, 'детский технопарк «Кванториум»', school.point, true),
    b7: locate(peterPoint.way, 'проспект Петра I, участок со стороны центра', peterPoint.point, true),
    b8: locate(beach.way, 'берег Каспия к юго-востоку от центра', beach.point, true),
  };
  const seaRing = coast[0][0];
  const seaPoint = centreOf(seaRing);
  const waterLabel = contains(seaRing, seaPoint) ? seaPoint : centreOf(seaRing.filter(p => p[0] > width / 4));
  // The ridge label follows the DEM crest northwest of the OSM Tarki settlement.
  let crest = tarki.point, crestHeight = -Infinity;
  for (let z = tarki.point[1] - 3450; z < tarki.point[1] - 300; z += 45) {
    for (let x = tarki.point[0] - 3100; x < tarki.point[0] - 250; x += 45) {
      const h = elevation(...gps([x, z]));
      if (h > crestHeight) { crest = [x, z]; crestHeight = h; }
    }
  }
  const guideForRoad = [city.point, lakeCentre, city.point, tarki.point];
  const labels = [
    { text: 'Каспийское море', point: waterLabel.map(Math.round), kind: 'sea' },
    { text: 'хр. Тарки-Тау', point: crest.map(Math.round), kind: 'ridge' },
    { text: 'оз. Ак-Гёль', point: lakeCentre.map(Math.round), kind: 'lake' },
    ...avenues.map((ways, i) => ({
      text: AVENUES[i][1],
      point: nearest(ways, guideForRoad[i]).point.map(Math.round),
      kind: 'road',
    })),
  ];
  const [x, z] = beach.point;
  const shoreBounds = [x - 460, z - 460, x + 460, z + 460];
  const promenade = joinWays(coastWays.map(way => way.line), true).filter(line => !closed(line))
    .flatMap(line => clipLine(line, shoreBounds)).map(line => quantize(line, 3)).filter(r => r.length > 1).map(flat);
  return { points, labels, promenade, city: city.point.map(Math.round) };
}

if (process.argv.includes('--preview-data')) {
  await refreshPreviews();
  process.exit(0);
}

const [{ data: osm, endpoint }, elevation] = await Promise.all([fetchOSM(), fetchElevation(BBOX)]);
const elements = projectElements(osm);

const coastWays = elements.filter(e => e.tags.natural === 'coastline' && e.line.length >= 2);
const coastLines = coastWays.map(e => e.line);
const gaps = closeCoastGaps(coastLines);
const coast = seaPolygons(coastLines.concat(gaps), bounds).sort((a, b) => area(b[0]) - area(a[0]));
if (!coast.length || area(coast[0][0]) < 5_000_000) throw new Error('The coastline does not enclose part of the Caspian Sea.');
const seaSamples = [];
for (let z = bounds[1] + 250; z < bounds[3]; z += 500) {
  for (let x = bounds[0] + 250; x < bounds[2]; x += 500) {
    if (contains(coast[0][0], [x, z]) && nearest(coastWays, [x, z])?.distance > 350) seaSamples.push(elevation.sample(...gps([x, z])));
  }
}
const seaLevel = median(seaSamples);
if (!Number.isFinite(seaLevel)) throw new Error('DEM samples for the Caspian Sea are missing.');
const lakes = polygons(elements, e => e.tags.natural === 'water' || e.tags.water, 2, 2200);
const water = [
  ...coast.map(rings => ({ kind: 'sea', level: seaLevel, rings: rings.map(r => flat(ringQuantize(r, 2))) })),
  ...lakes.map(({ e, rings }) => {
    const sea = e.tags.water === 'sea' || /^каспийское море$/i.test(named(e));
    const level = sea ? seaLevel : Math.round(median(rings[0].map(p => elevation.sample(...gps(p)))) * 10) / 10;
    return { kind: sea ? 'sea' : 'lake', name: named(e), level, rings: rings.map(flat) };
  }),
];
const roads = [[], [], []], avenueWays = AVENUES.map(() => []);
for (const e of elements.filter(e => e.tags.highway && e.line.length > 1)) {
  const kind = roadClass(e);
  if (kind < 0 || e.tags.tunnel === 'yes') continue;
  AVENUES.forEach(([pattern], i) => { if (pattern.test(named(e))) avenueWays[i].push(e); });
  roads[kind].push(...clipLine(e.line, bounds).map(line => quantize(line, kind === 0 ? 2 : 3))
    .filter(line => line.length > 1 && (line.length > 2 || distance(line[0], line[1]) >= (kind === 2 ? 18 : 6))).map(flat));
}
const anchors = landmarks(elements, avenueWays, lakes, coast, coastWays, elevation.sample);
globalThis.window = {};
await import('../../assets/js/data.js');
const projects = window.VC_DATA.budget.projects;
delete globalThis.window;
if (projects.length !== Object.keys(anchors.points).length || projects.some(({ id }) => !anchors.points[id])) {
  throw new Error('A budget project in data.js has no map anchor.');
}

const buildings = polygons(elements, e => e.tags.building && !['no', 'roof', 'ruins'].includes(e.tags.building), 0.9, 22)
  .map(({ e, rings }) => ({ rings, height: buildingHeight(e.tags), area: area(rings[0]), point: centreOf(rings[0]) }));
const mobile = buildings.filter(b => b.height >= 15 || b.area >= 220 || (b.area >= 100 && distance(b.point, anchors.city) < 2000));
const cols = 321, rows = Math.round((cols - 1) * depth / width) + 1;
const offset = -128, precision = 0.05;
const dem = Buffer.allocUnsafe(cols * rows * 2);
let min = Infinity, max = -Infinity;
for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
  const h = elevation.sample(north - (north - south) * row / (rows - 1), west + (east - west) * col / (cols - 1));
  min = Math.min(min, h);
  max = Math.max(max, h);
  dem.writeUInt16LE(Math.round((h - offset) / precision), (row * cols + col) * 2);
}
const metadata = {
  version: 1, bbox: BBOX, center, width, depth, cols, rows, offset, precision, seaLevel,
  minElevation: Math.round(min), maxElevation: Math.round(max), contourStep: 20,
  source: {
    osm: { endpoint, timestamp: osm.osm3s.timestamp_osm_base, licence: 'ODbL 1.0', coastlineGapsMetres: gaps.map(([a, b]) => Math.round(distance(a, b))) },
    elevation: { name: 'Mapzen/AWS Terrain Tiles (Terrarium)', tiles: elevation.tiles },
    downloaded: new Date().toISOString(),
  },
  counts: { buildings: buildings.length, mobile: mobile.length, roads: roads.map(lines => lines.length), water: water.length },
};
const layers = {
  ...anchors, roads, water,
  coast: coastLines.flatMap(line => clipLine(line, bounds).map(part => quantize(part, 2)).filter(r => r.length > 1).map(flat)),
};
Object.assign(layers, previewLayers(elements, layers, buildings, previewSource(osm, endpoint)));
const files = {
  'meta.json': Buffer.from(JSON.stringify(metadata, null, 2) + '\n'),
  'elevation.bin': dem,
  'map.json': Buffer.from(JSON.stringify(layers) + '\n'),
  'buildings.bin': encodeBuildings(buildings),
  'buildings-mobile.bin': encodeBuildings(mobile),
};
const sizes = Object.entries(files).map(([file, bytes]) => ({ file, bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }));
if (sizes.reduce((sum, s) => sum + s.bytes, 0) > 6_000_000 || sizes.reduce((sum, s) => sum + s.gzip, 0) > 3_000_000) {
  throw new Error('The relief data exceeds the 6 MB raw / 3 MB gzip budget.');
}
await mkdir(DEST, { recursive: true });
for (const [name, bytes] of Object.entries(files)) await writeFile(new URL(name, DEST), bytes);
await makeFallback(metadata, dem, layers);
console.table(sizes);
console.log(metadata.counts, Object.entries(anchors.points).map(([id, p]) => [id, p.description, p.latLon, p.osm]));
