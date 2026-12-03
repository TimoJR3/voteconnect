// Coordinates in the downloaded files are metres east/south of the map centre.
export const METRES_PER_UNIT = 80;
export const EXAGGERATION = 2;
export const toScene = ([x, z]) => ({ x: x / METRES_PER_UNIT, z: z / METRES_PER_UNIT });
export const sceneElevation = (elevation, meta) => (elevation - meta.seaLevel) * EXAGGERATION / METRES_PER_UNIT;

export function elevationGrid(meta, bytes) {
  const { cols, rows, width, depth, offset, precision } = meta;
  const data = new DataView(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength);
  if (data.byteLength !== cols * rows * 2) throw new Error('Invalid elevation grid size');
  const at = (col, row) => offset + data.getUint16((row * cols + col) * 2, true) * precision;
  function sample(x, z) {
    const u = Math.max(0, Math.min(cols - 1, (x / width + 0.5) * (cols - 1)));
    const v = Math.max(0, Math.min(rows - 1, (z / depth + 0.5) * (rows - 1)));
    const col = Math.min(Math.floor(u), cols - 2), row = Math.min(Math.floor(v), rows - 2);
    const a = u - col, b = v - row;
    return (at(col, row) * (1 - a) + at(col + 1, row) * a) * (1 - b)
      + (at(col, row + 1) * (1 - a) + at(col + 1, row + 1) * a) * b;
  }
  return { at, sample };
}

export function* buildingRecords(bytes) {
  const data = new DataView(bytes);
  let i = 0;
  const unsigned = () => { const v = data.getUint16(i, true); i += 2; return v; };
  const signed = () => { const v = data.getInt16(i, true); i += 2; return v; };
  const count = data.getUint32(i, true);
  i += 4;
  for (let b = 0; b < count; b++) {
    const height = unsigned() / 10, ringCount = unsigned(), rings = [];
    for (let r = 0; r < ringCount; r++) {
      const size = unsigned();
      const ring = Array.from({ length: size }, () => [signed(), signed()]);
      rings.push(ring);
    }
    yield { height, rings };
  }
  if (i !== data.byteLength) throw new Error('Invalid building file size');
}

export function pairs(flat) {
  const result = [];
  for (let i = 0; i < flat.length; i += 2) result.push([flat[i], flat[i + 1]]);
  return result;
}
