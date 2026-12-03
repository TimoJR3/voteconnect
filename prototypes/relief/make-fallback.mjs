// Генерирует fallback.svg — вид рельефа сверху горизонталями (для браузеров без WebGL и для мини-карты).
import { writeFileSync } from 'node:fs';
import { W, D, height, coastX, LAKE, PLACES, cityMask } from './terrain.js';
const N = 200, M = Math.round(N * D / W), dx = W / N, dz = D / M;
const H = []; for (let j = 0; j <= M; j++) { H.push([]); for (let i = 0; i <= N; i++) H[j].push(height(-W / 2 + i * dx, -D / 2 + j * dz)); }
const r = (v) => Math.round(v * 10) / 10;
function contour(level) {
  let d = '';
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const x0 = -W / 2 + i * dx, z0 = -D / 2 + j * dz;
    const v = [H[j][i], H[j][i + 1], H[j + 1][i + 1], H[j + 1][i]];
    const c = (v[0] > level) | (v[1] > level) << 1 | (v[2] > level) << 2 | (v[3] > level) << 3;
    if (c === 0 || c === 15) continue;
    const e = [
      [x0 + dx * (level - v[0]) / (v[1] - v[0]), z0],
      [x0 + dx, z0 + dz * (level - v[1]) / (v[2] - v[1])],
      [x0 + dx * (level - v[3]) / (v[2] - v[3]), z0 + dz],
      [x0, z0 + dz * (level - v[0]) / (v[3] - v[0])],
    ];
    const T = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]] }[c];
    for (const [a, b] of T) d += `M${r(e[a][0])} ${r(e[a][1])}L${r(e[b][0])} ${r(e[b][1])}`;
  }
  return d;
}
const zs = []; for (let z = -D / 2; z <= D / 2; z += 2) zs.push(z);
const sea = `M${r(coastX(-D / 2))} ${-D / 2}` + zs.map((z) => `L${r(coastX(z))} ${z}`).join('') + `L${W / 2} ${D / 2}L${W / 2} ${-D / 2}Z`;
let lines = '', index = '';
for (let k = 1; k <= 24; k++) { const lv = k * 0.55; (k % 5 === 0 ? (index += contour(lv)) : (lines += contour(lv))); }
// городская сетка
const ang = Math.atan(0.32), ca = Math.cos(ang), sa = Math.sin(ang); let grid = '';
for (let gx = -40; gx <= 40; gx += 2.3) for (let gy = -50; gy <= 50; gy += 3.0) {
  const x = ca * gx - sa * gy, z = sa * gx + ca * gy;
  if (cityMask(x, z) > 0.6 && height(x, z) < 2) grid += `M${r(x)} ${r(z)}l${r(ca * 2.3)} ${r(sa * 2.3)}M${r(x)} ${r(z)}l${r(-sa * 3)} ${r(ca * 3)}`;
}
const pins = Object.entries(PLACES).map(([id, p]) => `<g class="fb-pin" data-id="${id}" transform="translate(${r(p.x)} ${r(p.z)})"><circle r="1.6" class="fb-halo"/><circle r="0.7"/></g>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-W / 2} ${-D / 2} ${W} ${D}" class="fb-svg" role="img" aria-label="Рельеф Махачкалы: берег Каспия, хребет Тарки-Тау и места проектов">
<defs><radialGradient id="fbv" cx="50%" cy="50%" r="55%"><stop offset="78%" stop-color="#fff"/><stop offset="100%" stop-color="#000"/></radialGradient><mask id="fbm"><rect x="${-W / 2}" y="${-D / 2}" width="${W}" height="${D}" fill="url(#fbv)"/></mask></defs>
<g mask="url(#fbm)"><path class="fb-sea" d="${sea}"/><ellipse class="fb-lake" cx="${r(LAKE.x)}" cy="${LAKE.z}" rx="${LAKE.rx}" ry="${LAKE.rz}"/>
<path class="fb-grid" d="${grid}"/><path class="fb-line" d="${lines}"/><path class="fb-index" d="${index}"/><path class="fb-coast" d="M${r(coastX(-D / 2))} ${-D / 2}${zs.map((z) => `L${r(coastX(z))} ${z}`).join('')}"/></g>
${pins}</svg>`;
writeFileSync('fallback.svg', svg);
console.log('fallback.svg', svg.length);
