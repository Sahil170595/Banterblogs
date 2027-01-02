import * as THREE from 'three';
import { segments } from './detail';
import { MeshBuilder, type KitGeometry } from './geometry';
import { HALF_PI, clamp01, type Vec2 } from './maths';
import { EDGE_TANGENT, arcLengths, insetPoint, roundRect, type Outline } from './outlines';

// Outlines pushed out along +Z, with rounded edges that catch the light.

const { abs, cos, hypot, max, min, sin } = Math;

/** One loop of vertices of a bevel, from the side wall (angle 0) to the cap (a quarter turn). */
export interface BevelRow {
  /** how far the outline is drawn in, and how far below the cap this row lies */
  inset: number;
  drop: number;
  angle: number;
  edge: number;
}

/** The rows of a quarter-round bevel; `support` adds a row on either side that keeps its shading off the flats. */
export function bevelRows(bevel: number, bevelSegments: number, support: number): BevelRow[] {
  const rows: BevelRow[] = [];
  const count = segments(bevelSegments, 2);
  if (support) rows.push({ inset: 0, drop: bevel + support, angle: 0, edge: 0 });
  for (let k = 0; k <= count; k++) {
    const angle = (k / count) * HALF_PI;
    const tangent = support ? EDGE_TANGENT : 0;
    rows.push({
      inset: bevel * (1 - cos(angle)),
      drop: bevel * (1 - sin(angle)),
      angle,
      edge: k === 0 || k === count ? tangent : 1,
    });
  }
  if (support) rows.push({ inset: bevel + support, drop: 0, angle: HALF_PI, edge: 0 });
  return rows;
}

/** Of two wear values, the one that says more. */
export const strongerEdge = (a: number, b: number): number => (abs(b) > abs(a) ? b : a);

/** The largest inset up to `want` that keeps every edge pointing the same way: past it a narrow web folds over itself. */
function largestInset(shape: Outline, want: number, direction: 1 | -1): number {
  const HALVINGS = 14;
  const holds = (depth: number) => {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i];
      const b = shape[(i + 1) % shape.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      if (ex * ex + ey * ey < 1e-14) continue;
      const p = insetPoint(a, depth * direction);
      const q = insetPoint(b, depth * direction);
      if ((q[0] - p[0]) * ex + (q[1] - p[1]) * ey < -1e-9) return false;
    }
    return true;
  };
  if (holds(want)) return want;
  let low = 0;
  let high = want;
  for (let i = 0; i < HALVINGS; i++) {
    const middle = (low + high) / 2;
    if (holds(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** The smallest gap between two loops of a plate: their bevels grow towards each other, so both must fit in it. */
function gapBetween(loops: readonly Outline[]): number {
  let least = 1e9;
  for (const from of loops) {
    for (const to of loops) {
      if (from === to) continue;
      for (const p of from) {
        for (let i = 0; i < to.length; i++) {
          const a = to[i];
          const b = to[(i + 1) % to.length];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const t = clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1));
          const d = hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
          if (d < least) least = d;
        }
      }
    }
  }
  return least;
}

export interface PlateOptions {
  depth?: number;
  bevel?: number;
  /** segments across the bevel */
  bseg?: number;
  /** outlines cut right through, beveled like the rim */
  holes?: readonly Outline[];
  support?: number;
  /** false leaves the hidden side open */
  back?: boolean;
  backBevel?: number;
}

/** The share of the gap between two loops that each of their bevels may use. */
const GAP_SHARE = 0.46;

/** The bevels and the support that fit between the plate's loops. */
function fitBevels(
  shape: Outline,
  holes: readonly Outline[],
  bevel: number,
  backBevel: number,
  support: number,
): { bevel: number; backBevel: number; support: number } {
  const want = max(bevel, backBevel) + support;
  const room =
    min(
      largestInset(shape, want, 1),
      ...holes.map((hole) => largestInset(hole, want, -1)),
      holes.length ? gapBetween([shape, ...holes]) * GAP_SHARE : want,
    ) *
    (1 - 1e-6);
  if (bevel > room) {
    const fitted = room * 0.9;
    return { bevel: fitted, backBevel: min(backBevel, fitted), support: 0 };
  }
  if (want > room + 1e-5)
    return { bevel, backBevel, support: max(0, min(support, room - max(bevel, backBevel)) * 0.9) };
  return { bevel, backBevel, support };
}

interface WallRow extends BevelRow {
  z: number;
  /** which way the row's cap faces along z */
  facing: 1 | -1;
}

/** The outline as an extrusion from z = 0 to `depth`, with rounded rims. */
export function plate(
  shape: Outline,
  {
    depth = 0.1,
    bevel: wantedBevel = 0.012,
    bseg = 3,
    holes = [],
    support: wantedSupport = wantedBevel * 1.6,
    back = true,
    backBevel: wantedBackBevel = wantedBevel,
  }: PlateOptions = {},
): KitGeometry {
  const { bevel, backBevel, support: fitted } = fitBevels(shape, holes, wantedBevel, wantedBackBevel, wantedSupport);
  const frontBevel = min(bevel, depth * 0.49);
  const support = depth > 2 * (frontBevel + fitted) ? fitted : 0;
  const front = bevelRows(frontBevel, bseg, support);
  const rear = bevelRows(min(backBevel, depth * 0.49), bseg, support).reverse();
  const openBack: WallRow = { inset: 0, drop: 0, angle: 0, edge: 0, z: 0, facing: -1 };
  const rows: WallRow[] = [
    ...(back ? rear.map((row): WallRow => ({ ...row, z: row.drop, facing: -1 })) : [openBack]),
    ...front.map((row): WallRow => ({ ...row, z: depth - row.drop, facing: 1 })),
  ];
  const loops = [{ loop: shape, inward: 1 }, ...holes.map((hole) => ({ loop: hole, inward: -1 }))];
  const builder = new MeshBuilder();
  for (const { loop, inward } of loops) addWall(builder, loop, inward, rows);
  const caps = back ? [rows[0], rows[rows.length - 1]] : [rows[rows.length - 1]];
  for (const row of caps) addCap(builder, loops, row, row.facing > 0 ? depth : 0);
  return builder.build();
}

/** The side of one loop; its first vertex is doubled at the seam so that u runs on. */
function addWall(builder: MeshBuilder, loop: Outline, inward: number, rows: readonly WallRow[]): void {
  const along = arcLengths(loop);
  const count = loop.length;
  const ids = rows.map((row) => {
    const outward = cos(row.angle);
    const up = sin(row.angle);
    const ring: number[] = [];
    for (let i = 0; i <= count; i++) {
      const p = loop[i % count];
      const [x, y] = insetPoint(p, row.inset * inward);
      const u = i === count ? along[count - 1] + hypot(loop[0].x - p.x, loop[0].y - p.y) + 1e-3 : along[i];
      const [nx, ny] = [p.nx * inward * outward, p.ny * inward * outward];
      const edge = strongerEdge(row.edge, p.edge * inward * outward);
      ring.push(builder.vertex(x, y, row.z, nx, ny, row.facing * up, u, row.z + row.inset, edge));
    }
    return ring;
  });
  for (let j = 0; j + 1 < ids.length; j++) builder.strip(ids[j], ids[j + 1]);
}

function addCap(
  builder: MeshBuilder,
  loops: readonly { loop: Outline; inward: number }[],
  row: WallRow,
  z: number,
): void {
  const base = builder.vertexCount;
  const outlines = loops.map(({ loop, inward }) =>
    loop.map((p) => {
      const [x, y]: Vec2 = insetPoint(p, row.inset * inward);
      builder.vertex(x, y, z, 0, 0, row.facing, x, y);
      // points on a straight edge sit a hair inside, or the triangulation skips them and leaves T-junctions
      const nudge = p.corner ? 0 : 2e-5 * inward;
      return new THREE.Vector2(x - p.nx * nudge, y - p.ny * nudge);
    }),
  );
  const [rim, ...holes] = outlines;
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rim, holes)) builder.triangle(base + a, base + b, base + c);
}

/** A plate with a single bevel step: hull plates, fins, slabs. */
export const slab = (shape: Outline, depth: number, bevel = 0.012, options: PlateOptions = {}): KitGeometry =>
  plate(shape, { depth, bevel, bseg: 1, support: 0, ...options });

/** A rounded box centred on the origin. */
export function block(
  width: number,
  height: number,
  depth: number,
  { b = min(width, height, depth) * 0.08 } = {},
): KitGeometry {
  const support = b * 1.6;
  const geometry = plate(roundRect(width, height, b * 1.02, { seg: 3, support }), {
    depth,
    bevel: b,
    bseg: 3,
    support,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}
