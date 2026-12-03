// Процедурный рельеф окрестностей Махачкалы: берег Каспия, хребет Тарки-Тау, городская сетка.
// Модуль без зависимостей: используется и в браузере (three.js), и в node (генерация SVG-заглушки).
export const W = 120, D = 84;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(i, j) { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let k = 0; k < 5; k++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }

// Линия берега: x = coastX(z); восточнее — море. z < 0 — север.
export function coastX(z) { return 18 + 0.32 * z + 2.2 * Math.sin(z * 0.11) + 1.1 * Math.sin(z * 0.29 + 1.3); }
export const RIDGE = { ax: -26, az: 2, bx: 8, bz: 36, width: 5.6, height: 11 };

export function cityMask(x, z) {
  const d = coastX(z) - x;
  return smooth(-1, 3, d) * (1 - smooth(26, 34, d)) * smooth(-34, -26, z) * (1 - smooth(18, 26, z));
}

const LAKE_Z = -13, LAKE_D = 7.5;
export const LAKE = { x: coastX(LAKE_Z) - LAKE_D, z: LAKE_Z, rx: 2.8, rz: 1.8 };

function baseHeight(x, z) {
  const d = coastX(z) - x;
  const n = fbm(x * 0.06 + 3.1, z * 0.06 - 1.7);
  const abx = RIDGE.bx - RIDGE.ax, abz = RIDGE.bz - RIDGE.az, L2 = abx * abx + abz * abz;
  const tc = Math.min(1, Math.max(0, ((x - RIDGE.ax) * abx + (z - RIDGE.az) * abz) / L2));
  const px = RIDGE.ax + abx * tc, pz = RIDGE.az + abz * tc, pd = Math.hypot(x - px, z - pz);
  const env = Math.pow(Math.sin(Math.PI * tc), 0.55);
  const w = RIDGE.width * (0.8 + 0.5 * n);
  const ridge = RIDGE.height * env * Math.exp(-(pd * pd) / (2 * w * w)) * (0.75 + 0.5 * fbm(x * 0.14, z * 0.14));
  const land = smooth(-1.2, 3.5, d);
  const inland = 0.45 + 0.032 * Math.max(0, d) + 5.5 * smooth(38, 70, d) * fbm(x * 0.05 - 7, z * 0.05 + 2);
  const city = cityMask(x, z);
  const landH = inland + (1 - 0.85 * city) * 1.8 * (n - 0.4) + ridge;
  const seaFloor = -0.35 + 0.09 * Math.max(d, -40);
  return seaFloor + (landH - seaFloor) * land;
}
export const LAKE_LEVEL = baseHeight(LAKE.x, LAKE.z) - 0.3;
export function height(x, z) {
  const e = ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2;
  return baseHeight(x, z) - 1.1 * Math.exp(-e * 1.4);
}

// Места проектов: z вдоль берега и d — расстояние вглубь суши.
const P = (z, d) => ({ x: coastX(z) - d, z });
export const PLACES = {
  b7: P(-24, 6), b3: P(LAKE_Z, LAKE_D + 3.2), b1: P(-17, 20), b4: P(-3, 9),
  b6: P(3, 18), b5: P(13, 4), b2: P(22, 12), b8: P(-6, 0.9),
};
export const PROMENADE = Array.from({ length: 21 }, (_, i) => P(-28 + i * 2, 0.9));
export const MAP_LABELS = [
  { text: 'Каспийское море', ...{ x: coastX(-6) + 16, z: -6 }, cls: 'water big' },
  { text: 'оз. Ак-Гёль', x: LAKE.x - 1, z: LAKE.z - 3.2, cls: 'water' },
  { text: 'хр. Тарки-Тау', x: -10, z: 21, y: 9, cls: 'ridge' },
];
