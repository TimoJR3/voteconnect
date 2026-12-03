import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { elevationGrid, METRES_PER_UNIT, toScene, pairs } from './map-data.js';

const here = import.meta.url;
const round = v => Math.round(v * 100) / 100;
const xml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const point = p => p.map(v => round(v / METRES_PER_UNIT)).join(' ');
const path = (points, close = false) => `M${points.map(point).join('L')}${close ? 'Z' : ''}`;

function contours(meta, data) {
  const { cols, rows, width, depth, minElevation, maxElevation, contourStep } = meta;
  const grid = elevationGrid(meta, data);
  const dx = width / (cols - 1), dz = depth / (rows - 1);
  const paths = ['', ''];
  for (let z = 0; z < rows - 1; z++) for (let x = 0; x < cols - 1; x++) {
    const a = x * dx - width / 2, b = z * dz - depth / 2;
    const vertices = [
      [a, b, grid.at(x, z)], [a + dx, b, grid.at(x + 1, z)],
      [a, b + dz, grid.at(x, z + 1)], [a + dx, b + dz, grid.at(x + 1, z + 1)],
    ];
    for (const triangle of [[0, 2, 1], [1, 2, 3]]) {
      const heights = triangle.map(i => vertices[i][2]);
      const from = Math.max(Math.floor(minElevation / contourStep) + 1, Math.ceil(Math.min(...heights) / contourStep));
      const to = Math.min(Math.floor(maxElevation / contourStep), Math.floor(Math.max(...heights) / contourStep));
      for (let step = from; step <= to; step++) {
        const level = step * contourStep, cuts = [];
        for (let i = 0; i < 3; i++) {
          const p = vertices[triangle[i]], q = vertices[triangle[(i + 1) % 3]];
          if ((p[2] >= level) === (q[2] >= level)) continue;
          const ratio = (level - p[2]) / (q[2] - p[2]);
          cuts.push([p[0] + (q[0] - p[0]) * ratio, p[1] + (q[1] - p[1]) * ratio]);
        }
        if (cuts.length === 2) paths[step % 5 === 0 ? 1 : 0] += path(cuts);
      }
    }
  }
  return paths;
}

export async function makeFallback(meta, dem, map) {
  const width = meta.width / METRES_PER_UNIT, depth = meta.depth / METRES_PER_UNIT;
  const [lines, index] = contours(meta, dem);
  const water = map.water.map(p => `<path class="fb-${p.kind}" fill-rule="evenodd" d="${p.rings.map(r => path(pairs(r), true)).join('')}"/>`).join('\n');
  const road = (kind, cls) => `<path class="${cls}" d="${map.roads[kind].map(r => path(pairs(r))).join('')}"/>`;
  const pins = Object.entries(map.points).map(([id, pl]) =>
    `<g class="fb-pin" data-id="${id}" transform="translate(${point(pl.point)})"><circle r="2" class="fb-halo"/><circle r=".88"/></g>`).join('');
  const labels = map.labels.map(p => {
    const { x, z } = toScene(p.point);
    return `<text class="fb-toponym fb-toponym-${p.kind}" x="${round(x)}" y="${round(z)}">${xml(p.text)}</text>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-width / 2} ${-depth / 2} ${width} ${depth}" class="fb-svg" role="group" aria-label="Рельеф Махачкалы, Тарки-Тау, Каспийское море и Ак-Гёль">
<path class="fb-line" d="${lines}"/><path class="fb-index" d="${index}"/>
${water}
${road(1, 'fb-grid')}${road(0, 'fb-grid fb-main-road')}
<path class="fb-coast" d="${map.coast.map(r => path(pairs(r))).join('')}"/>
${labels}${pins}</svg>\n`;
  await writeFile(new URL('fallback.svg', here), svg);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === here) {
  const [meta, dem, map] = await Promise.all(['meta.json', 'elevation.bin', 'map.json'].map(name => readFile(new URL(`data/${name}`, here))));
  await makeFallback(JSON.parse(meta), dem, JSON.parse(map));
}
