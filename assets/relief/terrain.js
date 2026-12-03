import { elevationGrid, METRES_PER_UNIT, sceneElevation, toScene } from './map-data.js';

async function get(name) {
  const response = await fetch(new URL(`data/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response;
}

export async function loadTerrain(mobile) {
  const meta = await (await get('meta.json')).json();
  if (meta.version !== 1) throw new Error('Unsupported relief map format');
  const [layers, dem, buildings] = await Promise.all([
    get('map.json').then(r => r.json()),
    get('elevation.bin').then(r => r.arrayBuffer()),
    get(mobile ? 'buildings-mobile.bin' : 'buildings.bin').then(r => r.arrayBuffer()),
  ]);
  const grid = elevationGrid(meta, dem);
  const height = (x, z) => sceneElevation(grid.sample(x * METRES_PER_UNIT, z * METRES_PER_UNIT), meta);
  const places = Object.fromEntries(Object.entries(layers.points).map(([id, p]) => [id, toScene(p.point)]));
  const labels = layers.labels.map(label => ({ ...label, ...toScene(label.point) }));
  return { meta, ...layers, places, labels, height, buildings };
}
