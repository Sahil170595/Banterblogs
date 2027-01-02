import { segments } from './detail';
import { HALF_PI, TAU, lerp, type Vec2 } from './maths';

// Closed or open 2D outlines with rounded corners: what plate(), lathe(),
// ring() and sweep() turn into solids. Outlines run anticlockwise and their
// normals point outward.

const { abs, atan2, cos, hypot, max, min, round, sign, sin, tan } = Math;

/** Corners gentler than this (radians) without a radius of their own belong to a curve, not to an edge. */
const SMOOTH_TURN = 0.4;
const STRAIGHT_TURN = 1e-4;
/** Wear where a bevel meets a flat; only where a support loop brings it back to 0 beside it. */
export const EDGE_TANGENT = 0.5;
/** An edge needs this many support widths beside its two fillets before it gets support loops. */
const SUPPORT_ROOM = 2.2;
/** A fillet may use up to this share of either edge it joins. */
const FILLET_SHARE = 0.499;

/** The rounded corner a point belongs to, so that an inset past the fillet's radius still meets in a clean mitre. */
interface Corner {
  centreX: number;
  centreY: number;
  radius: number;
  /** +1 for a convex corner, -1 for a concave one */
  sign: number;
  /** the corner's middle direction, and the cosine of half its turn */
  middleX: number;
  middleY: number;
  halfTurn: number;
}

export interface OutlinePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  /** wear: 1 on a convex edge, -1 in a crevice, 0 on a flat */
  edge: number;
  corner?: Corner;
}
export type Outline = OutlinePoint[];

/** A corner to be rounded: x, y and its own fillet radius, if it has one. */
export type CornerSpec = readonly [x: number, y: number, radius?: number];

/** Corners that all have the same fillet: most turned profiles. */
export const filleted = (points: readonly Vec2[], fillet: number): CornerSpec[] =>
  points.map(([x, y]): CornerSpec => [x, y, fillet]);

export interface OutlineOptions {
  /** fillet radius of the corners that state none */
  r?: number;
  /** segments in a quarter turn */
  seg?: number;
  closed?: boolean;
  /** distance of the extra points beside a fillet, which keep its shading off the flat */
  support?: number;
}

function signedArea(points: readonly CornerSpec[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area;
}

const distance = (a: CornerSpec, b: CornerSpec) => hypot(b[0] - a[0], b[1] - a[1]);

/** The outline through `points` with its corners rounded. */
export function outline(
  points: readonly CornerSpec[],
  { r = 0, seg = 4, closed = true, support = 0 }: OutlineOptions = {},
): Outline {
  const corners = [...points];
  if (signedArea(corners) < 0) corners.reverse();
  const count = corners.length;
  const perQuarter = segments(seg, 2);
  const out: Outline = [];
  for (let i = 0; i < count; i++) {
    const p = corners[i];
    const before = corners[(i - 1 + count) % count];
    const after = corners[(i + 1) % count];
    if (!closed && (i === 0 || i === count - 1)) {
      const next = i === 0 ? after : before;
      const length = distance(p, next) || 1;
      const dx = (i === 0 ? next[0] - p[0] : p[0] - next[0]) / length;
      const dy = (i === 0 ? next[1] - p[1] : p[1] - next[1]) / length;
      out.push({ x: p[0], y: p[1], nx: dy, ny: -dx, edge: 0 });
      continue;
    }
    addCorner(out, before, p, after, { r, perQuarter, support });
  }
  return out;
}

function addCorner(
  out: Outline,
  before: CornerSpec,
  p: CornerSpec,
  after: CornerSpec,
  { r, perQuarter, support }: { r: number; perQuarter: number; support: number },
): void {
  const lengthIn = distance(before, p) || 1e-9;
  const lengthOut = distance(p, after) || 1e-9;
  const inX = (p[0] - before[0]) / lengthIn;
  const inY = (p[1] - before[1]) / lengthIn;
  const outX = (after[0] - p[0]) / lengthOut;
  const outY = (after[1] - p[1]) / lengthOut;
  const turn = atan2(inX * outY - inY * outX, inX * outX + inY * outY);
  if (abs(turn) < STRAIGHT_TURN) {
    out.push({ x: p[0], y: p[1], nx: inY, ny: -inX, edge: 0 });
    return;
  }
  if (p[2] === undefined && abs(turn) < SMOOTH_TURN) {
    const nx = inY + outY;
    const ny = -inX - outX;
    const length = hypot(nx, ny);
    out.push({ x: p[0], y: p[1], nx: nx / length, ny: ny / length, edge: 0 });
    return;
  }
  const slope = tan(abs(turn) / 2);
  // how far along either edge the fillet reaches, and the radius that leaves it
  const reach = min(max(p[2] ?? r, 1e-4) * slope, lengthIn * FILLET_SHARE, lengthOut * FILLET_SHARE);
  const radius = reach / slope;
  const side = sign(turn);
  const startX = p[0] - inX * reach;
  const startY = p[1] - inY * reach;
  const endX = p[0] + outX * reach;
  const endY = p[1] + outY * reach;
  const centreX = startX - side * inY * radius;
  const centreY = startY + side * inX * radius;
  const from = atan2(-inX, inY);
  const steps = max(2, round((perQuarter * abs(turn)) / HALF_PI));
  const middle = from + turn / 2;
  const corner: Corner = {
    centreX,
    centreY,
    radius,
    sign: side,
    middleX: cos(middle),
    middleY: sin(middle),
    halfTurn: cos(turn / 2),
  };
  const roomBefore = support > 0 && lengthIn > 2 * reach + SUPPORT_ROOM * support;
  const roomAfter = support > 0 && lengthOut > 2 * reach + SUPPORT_ROOM * support;
  if (roomBefore) out.push({ x: startX - inX * support, y: startY - inY * support, nx: inY, ny: -inX, edge: 0 });
  for (let k = 0; k <= steps; k++) {
    const angle = from + (turn * k) / steps;
    const nx = cos(angle);
    const ny = sin(angle);
    const supported = (k === 0 && roomBefore) || (k === steps && roomAfter);
    const edge = k === 0 || k === steps ? (supported ? EDGE_TANGENT * side : 0) : side;
    out.push({ x: centreX + side * nx * radius, y: centreY + side * ny * radius, nx, ny, edge, corner });
  }
  if (roomAfter) out.push({ x: endX + outX * support, y: endY + outY * support, nx: outY, ny: -outX, edge: 0 });
}

/** A rectangle centred on the origin with rounded corners. */
export const roundRect = (width: number, height: number, r = 0.02, options: OutlineOptions = {}): Outline =>
  outline(
    [
      [-width / 2, -height / 2],
      [width / 2, -height / 2],
      [width / 2, height / 2],
      [-width / 2, height / 2],
    ],
    { r, ...options },
  );

export function circle(r: number, seg = 40, x = 0, y = 0): Outline {
  const count = segments(seg, 8);
  const corner: Corner = { centreX: x, centreY: y, radius: r, sign: 1, middleX: 0, middleY: 0, halfTurn: 1 };
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * TAU;
    return { x: x + r * cos(a), y: y + r * sin(a), nx: cos(a), ny: sin(a), edge: 0, corner };
  });
}

export const regularPolygon = (sides: number, r: number, fillet: number): Outline =>
  outline(
    Array.from({ length: sides }, (_, i): CornerSpec => [
      r * cos((i / sides) * TAU),
      r * sin((i / sides) * TAU),
      fillet,
    ]),
    { seg: 2 },
  );

/** Straight-edged outline with one bevel step per corner, for parts seen from a distance. */
export const polygon = (points: readonly CornerSpec[], r = 0.02): Outline => outline(points, { r, seg: 1 });

/** Part of a flat ring about the origin, between two radii and two angles. */
export function sector(
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  { r = 0.03, seg = 24, support = 0 }: Pick<OutlineOptions, 'r' | 'seg' | 'support'> = {},
): Outline {
  const count = segments(seg, 3);
  const points: CornerSpec[] = [];
  const add = (radius: number, i: number) => {
    const a = lerp(a0, a1, i / count);
    const [x, y] = [radius * cos(a), radius * sin(a)];
    points.push(i === 0 || i === count ? [x, y, r] : [x, y]);
  };
  for (let i = 0; i <= count; i++) add(r1, i);
  for (let i = count; i >= 0; i--) add(r0, i);
  return outline(points, { seg: 4, support });
}

/** A toothed wheel: `teeth` teeth between radius r0 and r1. */
export function gear(
  teeth: number,
  r0: number,
  r1: number,
  { r = (r1 - r0) * 0.2, duty = 0.5 }: { r?: number; duty?: number } = {},
): Outline {
  const pitch = TAU / teeth;
  const points: CornerSpec[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * pitch;
    const half = (pitch * duty) / 2;
    const flank: Vec2[] = [
      [r0, a - half * 1.25],
      [r1, a - half * 0.85],
      [r1, a + half * 0.85],
      [r0, a + half * 1.25],
    ];
    for (const [radius, angle] of flank) points.push([radius * cos(angle), radius * sin(angle), r]);
  }
  return outline(points, { seg: 2 });
}

/** The outline turned about the origin, then moved: how holes are placed. */
export function moveOutline(shape: Outline, x = 0, y = 0, angle = 0): Outline {
  const c = cos(angle);
  const s = sin(angle);
  return shape.map((p) => ({
    ...p,
    x: p.x * c - p.y * s + x,
    y: p.x * s + p.y * c + y,
    nx: p.nx * c - p.ny * s,
    ny: p.nx * s + p.ny * c,
    corner: p.corner && {
      ...p.corner,
      centreX: p.corner.centreX * c - p.corner.centreY * s + x,
      centreY: p.corner.centreX * s + p.corner.centreY * c + y,
      middleX: p.corner.middleX * c - p.corner.middleY * s,
      middleY: p.corner.middleX * s + p.corner.middleY * c,
    },
  }));
}

/** The point moved inward by `depth` (outward if negative); mitred once that passes the fillet's radius. */
export function insetPoint(p: OutlinePoint, depth: number): Vec2 {
  const c = p.corner;
  if (c && depth * c.sign > c.radius) {
    const past = (depth * c.sign - c.radius) / c.halfTurn;
    return [c.centreX - c.sign * c.middleX * past, c.centreY - c.sign * c.middleY * past];
  }
  return [p.x - p.nx * depth, p.y - p.ny * depth];
}

/** The distance along the outline of each of its points. */
export function arcLengths(shape: Outline): number[] {
  const out = [0];
  for (let i = 1; i < shape.length; i++) {
    out.push(out[i - 1] + hypot(shape[i].x - shape[i - 1].x, shape[i].y - shape[i - 1].y));
  }
  return out;
}
