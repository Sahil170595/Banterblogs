// A coarse version of a mesh for when it is small in the picture. It uses the
// same vertices and is written behind the full index, so changing over is a
// draw range: nothing is made or uploaded while someone scrolls.

const { abs, floor, min } = Math;

/** Cells across a machine's bounding ball. The coarse version is used while one cell is smaller than a pixel. */
export const FAR_CELLS = 420;

/** Cells along each axis that a key has room for, and the offset that keeps them positive. */
const GRID = 2048;
const MIDDLE = GRID / 2;

/** Which of the six sides of a cube a normal points at. */
function sideOf(x: number, y: number, z: number): number {
  const [ax, ay, az] = [abs(x), abs(y), abs(z)];
  if (ax >= ay && ax >= az) return x < 0 ? 0 : 1;
  if (ay >= az) return y < 0 ? 2 : 3;
  return z < 0 ? 4 : 5;
}

/**
 * Vertices that share a cell and face the same way become one; triangles that fold up or repeat are dropped.
 * Returns the full index followed by the coarse one. Normals come four to a vertex.
 */
export function withFarIndex(
  position: Float32Array,
  normal: Int16Array,
  index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>,
  cell: number,
): Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> {
  const count = position.length / 3;
  const seen = new Map<number, number>();
  const standIn = new Uint32Array(count);
  const rank = new Uint32Array(count);
  const along = (value: number) => (floor(value / cell) + MIDDLE) & (GRID - 1);
  for (let i = 0; i < count; i++) {
    const place = (along(position[i * 3]) * GRID + along(position[i * 3 + 1])) * GRID + along(position[i * 3 + 2]);
    const key = place * 6 + sideOf(normal[i * 4], normal[i * 4 + 1], normal[i * 4 + 2]);
    const first = seen.get(key);
    if (first === undefined) {
      rank[i] = seen.size;
      seen.set(key, i);
      standIn[i] = i;
    } else standIn[i] = first;
  }
  const kept = new Set<number>();
  const coarse: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = standIn[index[i]];
    const b = standIn[index[i + 1]];
    const c = standIn[index[i + 2]];
    if (a === b || b === c || a === c) continue;
    const least = min(a, b, c);
    // turned until the least vertex is first, so that the winding stays
    const [next, last] = least === a ? [b, c] : least === b ? [c, a] : [a, b];
    const key = (rank[least] * seen.size + rank[next]) * seen.size + rank[last];
    if (kept.has(key)) continue;
    kept.add(key);
    coarse.push(a, b, c);
  }
  const length = index.length + coarse.length;
  const all = index instanceof Uint16Array ? new Uint16Array(length) : new Uint32Array(length);
  all.set(index);
  all.set(coarse, index.length);
  return all;
}
