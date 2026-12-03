const same = (a, b) => !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
const key = (p) => p.join(',');
const open = (ring) => same(ring[0], ring.at(-1)) ? ring.slice(0, -1) : ring;

export function signedArea(ring) {
  return ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;
}

export const area = (ring) => Math.abs(signedArea(ring));

export function contains(ring, [x, z]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

export function nearestOnSegment(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lengthSquared)) : 0;
  return [a[0] + t * dx, a[1] + t * dz];
}

export function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  const a = points[0], b = points.at(-1);
  let split = 0, max = tolerance;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], q = nearestOnSegment(p, a, b);
    const distance = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (distance > max) { split = i; max = distance; }
  }
  return split ? simplify(points.slice(0, split + 1), tolerance).slice(0, -1).concat(simplify(points.slice(split), tolerance)) : [a, b];
}

export function quantize(points, tolerance, closed = false) {
  const rounded = simplify(points, tolerance).map(p => p.map(Math.round));
  const unique = rounded.filter((p, i) => !same(p, rounded[i - 1]));
  return closed ? open(unique) : unique;
}

// OSM relations can contain rings split across ways, in either direction.
// For coastline ways the original direction is required (sea on the right).
export function joinWays(ways, directed = false) {
  const starts = new Map(), ends = new Map();
  for (const way of ways) {
    starts.set(key(way[0]), way);
    ends.set(key(way.at(-1)), way);
  }
  const unused = new Set(ways), result = [];
  function extend(chain, allowReverse) {
    while (!same(chain[0], chain.at(-1))) {
      const end = key(chain.at(-1));
      const next = starts.get(end), reverse = allowReverse && ends.get(end);
      if (unused.delete(next)) chain = chain.concat(next.slice(1));
      else if (unused.delete(reverse)) chain = chain.concat(reverse.slice(0, -1).reverse());
      else break;
    }
    return chain;
  }
  for (const way of ways) {
    if (!unused.delete(way)) continue;
    let chain = extend(way, !directed);
    if (directed) {
      while (!same(chain[0], chain.at(-1))) {
        const previous = ends.get(key(chain[0]));
        if (!unused.delete(previous)) break;
        chain = previous.slice(0, -1).concat(chain);
      }
    } else {
      chain = extend(chain.slice().reverse(), true).reverse();
    }
    result.push(chain);
  }
  return result;
}

// Liang–Barsky segment clipping. Interpolated endpoints stay on the map frame.
function clipSegment(a, b, [left, top, right, bottom]) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  let enter = 0, exit = 1;
  for (const [direction, distance] of [[-dx, a[0] - left], [dx, right - a[0]], [-dz, a[1] - top], [dz, bottom - a[1]]]) {
    if (direction === 0 && distance < 0) return null;
    if (direction < 0) enter = Math.max(enter, distance / direction);
    if (direction > 0) exit = Math.min(exit, distance / direction);
    if (enter >= exit) return null;
  }
  return [[a[0] + enter * dx, a[1] + enter * dz], [a[0] + exit * dx, a[1] + exit * dz]];
}

export function clipLine(points, bounds) {
  const pieces = [];
  let current = [];
  for (let i = 1; i < points.length; i++) {
    const part = clipSegment(points[i - 1], points[i], bounds);
    if (part && same(current.at(-1), part[0])) { current.push(part[1]); continue; }
    if (current.length) pieces.push(current);
    current = part ?? [];
  }
  if (current.length) pieces.push(current);
  if (pieces.length > 1 && same(pieces.at(-1).at(-1), pieces[0][0])) {
    pieces[0] = pieces.pop().concat(pieces[0].slice(1));
  }
  return pieces;
}

export function seaPolygons(coastlines, bounds) {
  const [l, t, r, b] = bounds, w = r - l, h = b - t, perimeter = 2 * (w + h);
  const corners = [[[r, t], w], [[r, b], w + h], [[l, b], 2 * w + h], [[l, t], perimeter]];
  const offset = ([x, z]) => {
    if (Math.abs(z - t) < 1e-6) return x - l;
    if (Math.abs(x - r) < 1e-6) return w + z - t;
    if (Math.abs(z - b) < 1e-6) return w + h + r - x;
    if (Math.abs(x - l) < 1e-6) return 2 * w + h + b - z;
    throw new Error('OSM coastline ends inside the map; extend the Overpass coastline query.');
  };
  const distance = (from, to) => (to - from + perimeter) % perimeter;
  const parts = joinWays(coastlines, true).flatMap(line => clipLine(line, bounds));
  const polygons = [], islands = [], crossing = [];
  for (const part of parts) {
    if (!same(part[0], part.at(-1))) crossing.push({ line: part, start: offset(part[0]), end: offset(part.at(-1)) });
    else if (signedArea(part) > 0) polygons.push([open(part)]);
    else islands.push(open(part));
  }
  const unused = new Set(crossing);
  for (const first of crossing) {
    if (!unused.has(first)) continue;
    let ring = [], part = first;
    do {
      unused.delete(part);
      ring = ring.concat(part.line);
      const next = crossing.reduce((best, candidate) =>
        distance(part.end, candidate.start) < distance(part.end, best.start) ? candidate : best, first);
      const span = distance(part.end, next.start);
      const between = corners.map(([point, i]) => [point, distance(part.end, i)])
        .filter(([, i]) => i > 1e-6 && i < span - 1e-6).sort((a, b) => a[1] - b[1]);
      ring.push(...between.map(([point]) => point));
      part = next;
      if (part !== first && !unused.has(part)) throw new Error('Invalid OSM coastline crossings.');
    } while (part !== first);
    polygons.push([open(ring)]);
  }
  for (const island of islands) polygons.find(([sea]) => contains(sea, island[0]))?.push(island);
  return polygons;
}

export function buildingHeight(tags) {
  const metres = /^(\d+(?:[.,]\d+)?)\s*m?$/.exec(tags.height?.trim() ?? '');
  const feet = /^(\d+)\s*(?:ft|')\s*(?:(\d+)\s*")?$/.exec(tags.height?.trim() ?? '');
  const height = metres ? Number(metres[1].replace(',', '.')) : feet ? Number(feet[1]) * 0.3048 + Number(feet[2] ?? 0) * 0.0254 : 0;
  const levels = Number(tags['building:levels']?.replace(',', '.'));
  return height || (levels > 0 ? levels * 3 : 6);
}
