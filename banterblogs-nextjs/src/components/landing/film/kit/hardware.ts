import { grid, type GridPoint } from './bars';
import { currentDetail } from './detail';
import type { KitGeometry } from './geometry';
import { TAU } from './maths';
import { merge } from './merge';
import { circle, regularPolygon } from './outlines';
import { plate } from './plate';

// Bolts, washers and studs. They stand on z = 0 and point along +Z. Each size
// is made once for a level of detail.

const { cos, sin } = Math;

const made = new Map<string, KitGeometry>();
function once(key: string, make: () => KitGeometry): KitGeometry {
  const full = `${key}@${currentDetail()}`;
  const known = made.get(full);
  if (known) return known;
  const geometry = make();
  made.set(full, geometry);
  return geometry;
}

export const washer = (r = 0.03, height = r * 0.14): KitGeometry =>
  once(`washer ${r} ${height}`, () =>
    plate(circle(r, r > 0.05 ? 48 : 22), { depth: height, bevel: height * 0.4, bseg: 2, back: false }),
  );

/** A socket-head cap screw with a head of radius r. */
export const bolt = (r = 0.025): KitGeometry =>
  once(`bolt ${r}`, () => {
    const height = r * 0.95;
    const socket = regularPolygon(6, r * 0.52, r * 0.03);
    const sides = r > 0.05 ? 48 : r > 0.02 ? 24 : 16;
    const head = { depth: height, bevel: r * 0.12, bseg: 2, back: false, holes: [socket], support: r * 0.06 };
    const floor = { depth: height * 0.4, bevel: r * 0.02, bseg: 2, back: false };
    return merge([plate(circle(r, sides), head), plate(circle(r * 0.56, 10), floor)]);
  });

/** radius and height as shares of the stud's own, wear, and how far the normal has turned up */
const STUD_ROWS = [
  [1, 0, 0, 0],
  [1, 0.7, 0.4, 0.3],
  [0.7, 1, 1, 0.8],
  [0, 1, 1, 1],
] as const;
const STUD_SIDES = 6;

/** A hexagonal stud: a bolt at the size where only its glint is seen. */
export const stud = (r = 0.02, height = r * 0.7): KitGeometry =>
  grid(
    STUD_ROWS.map(([radius, z, edge, up]) =>
      Array.from({ length: STUD_SIDES + 1 }, (_, i): GridPoint => {
        const t = (i / STUD_SIDES) * TAU;
        const q = r * radius;
        return {
          p: [q * cos(t), q * sin(t), height * z],
          n: [cos(t) * (1 - up), sin(t) * (1 - up), up + 1e-3],
          edge,
        };
      }),
    ),
  );
