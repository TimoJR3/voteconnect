import { inflateSync } from 'node:zlib';

const ZOOM = 13;
const SCALE = 256 * 2 ** ZOOM;
const ROOT = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const pixel = (lat, lon) => [
  (lon + 180) / 360 * SCALE - 0.5,
  (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * SCALE - 0.5,
];

function paeth(a, b, c) {
  const p = a + b - c;
  const da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
  return da <= db && da <= dc ? a : db <= dc ? b : c;
}

export function decodeTerrarium(png) {
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid terrain PNG signature');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  const channels = { 2: 3, 6: 4 }[png[25]];
  if (width !== 256 || height !== 256 || png[24] !== 8 || !channels || png[28]) throw new Error('Unsupported terrain PNG');
  const chunks = [];
  for (let i = 8; i + 12 <= png.length;) {
    const size = png.readUInt32BE(i);
    if (png.toString('ascii', i + 4, i + 8) === 'IDAT') chunks.push(png.subarray(i + 8, i + 8 + size));
    i += size + 12;
  }
  const stride = width * channels;
  const bytes = inflateSync(Buffer.concat(chunks));
  if (bytes.length !== (stride + 1) * height) throw new Error('Incomplete terrain PNG');
  const rgb = new Uint8Array(stride * height), result = new Float32Array(width * height);
  for (let row = 0; row < height; row++) {
    const filter = bytes[row * (stride + 1)];
    if (filter > 4) throw new Error('Unknown PNG filter');
    for (let col = 0; col < stride; col++) {
      const i = row * stride + col;
      const a = col >= channels ? rgb[i - channels] : 0;
      const b = rgb[i - stride] ?? 0;
      const c = col >= channels ? rgb[i - stride - channels] ?? 0 : 0;
      const prediction = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      rgb[i] = bytes[row * (stride + 1) + col + 1] + prediction;
    }
  }
  for (let i = 0, j = 0; i < result.length; i++, j += channels) {
    result[i] = rgb[j] * 256 + rgb[j + 1] + rgb[j + 2] / 256 - 32768;
  }
  return result;
}

export async function fetchElevation([south, west, north, east]) {
  const [left, top] = pixel(north, west), [right, bottom] = pixel(south, east);
  const tiles = new Map(), versions = [];
  const pending = [];
  for (let y = Math.floor(top / 256); y <= Math.floor((bottom + 1) / 256); y++) {
    for (let x = Math.floor(left / 256); x <= Math.floor((right + 1) / 256); x++) {
      const tile = `${ZOOM}/${x}/${y}`;
      pending.push((async () => {
        const response = await fetch(`${ROOT}/${tile}.png`, { signal: AbortSignal.timeout(45_000) });
        if (!response.ok) throw new Error(`Terrain tile ${tile}: HTTP ${response.status}`);
        const png = Buffer.from(await response.arrayBuffer());
        tiles.set(`${x}/${y}`, decodeTerrarium(png));
        versions.push({ tile, modified: response.headers.get('last-modified'), sources: response.headers.get('x-amz-meta-x-imagery-sources') });
      })());
    }
  }
  await Promise.all(pending);
  const get = (x, y) => tiles.get(`${x >> 8}/${y >> 8}`)[(y & 255) * 256 + (x & 255)];
  function sample(lat, lon) {
    const [x, y] = pixel(lat, lon), i = Math.floor(x), j = Math.floor(y);
    const tx = x - i, ty = y - j;
    const a = get(i, j) * (1 - tx) + get(i + 1, j) * tx;
    const b = get(i, j + 1) * (1 - tx) + get(i + 1, j + 1) * tx;
    return a * (1 - ty) + b * ty;
  }
  return { sample, tiles: versions.sort((a, b) => a.tile.localeCompare(b.tile)) };
}
