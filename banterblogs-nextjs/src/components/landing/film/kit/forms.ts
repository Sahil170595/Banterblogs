import type { MaterialKey } from '../materials/keys';
import type { AddOptions, Assembly, PartSet } from './assembly';
import { grid, rod, type GridPoint } from './bars';
import { box } from './box';
import type { KitGeometry } from './geometry';
import { rng, type Vec2 } from './maths';
import { merge, type MergePart } from './merge';
import { sector, type CornerSpec } from './outlines';
import { scale, translate } from './placing';
import { slab } from './plate';
import { lathe } from './revolve';

// Larger forms that several machines use.

const { floor, hypot, max, min } = Math;

export interface CityOptions {
  seed?: number;
  /** the smallest block */
  min?: number;
  /** the usual height of a block */
  depth?: number;
  gap?: number;
  /** the share of the lots that are built on, and of those that rise above the rest */
  fill?: number;
  tall?: number;
}
type Bin = MergePart[];
interface CityBins {
  body: Bin;
  metal: Bin;
  dark: Bin;
}

/** The usual materials of a city's metal and dark blocks. */
export const CITY_MATERIALS: AddOptions = { metal: 'steel', dark: 'dark' };

/** A face broken up into blocks of many heights, facing +Z: machinery bays, circuit boards, a town from far off. */
export function city(
  width: number,
  height: number,
  { seed = 1, min: least = 0.09, depth = 0.05, gap = 0.008, fill = 0.94, tall = 0.12 }: CityOptions = {},
): PartSet {
  const MOST_CUTS = 2;
  const random = rng(seed);
  const bins: CityBins = { body: [], metal: [], dark: [] };
  // every draw from `random` is part of the look: their order must not change
  const divide = (x: number, y: number, w: number, h: number, level: number) => {
    if ((w > least * 2 || h > least * 2) && (level < MOST_CUTS || random() < 0.86)) {
      const upright = w > h * (0.8 + random() * 0.5);
      const share = random.pick([0.33, 0.5, 0.5, 0.62, 0.72]);
      if (upright) {
        divide(x, y, w * share, h, level + 1);
        divide(x + w * share, y, w * (1 - share), h, level + 1);
      } else {
        divide(x, y, w, h * share, level + 1);
        divide(x, y + h * share, w, h * (1 - share), level + 1);
      }
      return;
    }
    if (random() > fill) return;
    const kind = random();
    const rise = depth * (random() < tall ? random.range(1.6, 3) : random.range(0.25, 1.15));
    const lot = { x: x + w / 2, y: y + h / 2, w: w - gap, h: h - gap, rise };
    const bin = kind > 0.88 ? bins.metal : kind > 0.6 ? bins.dark : bins.body;
    bin.push([box(lot.w, lot.h, rise, min(0.008, lot.w * 0.12, lot.h * 0.12)), translate(lot.x, lot.y, rise / 2)]);
    if (min(lot.w, lot.h) > least * 0.75 && kind < 0.6) addRoofs(bins, lot, depth, random);
    if (kind > 0.3 && kind < 0.42) addFins(bins, lot);
  };
  divide(-width / 2, -height / 2, width, height, 0);
  const merged = (bin: Bin) => (bin.length ? merge(bin) : null);
  return { body: merged(bins.body), metal: merged(bins.metal), dark: merged(bins.dark) };
}

interface Lot {
  x: number;
  y: number;
  w: number;
  h: number;
  rise: number;
}

/** One to three smaller boxes on top of a block. */
function addRoofs(bins: CityBins, lot: Lot, depth: number, random: ReturnType<typeof rng>): void {
  const count = 1 + floor(random() * 3);
  for (let i = 0; i < count; i++) {
    const w = random.range(0.2, 0.5);
    const h = random.range(0.2, 0.5);
    const rise = depth * random.range(0.15, 0.4);
    const bin = random() < 0.5 ? bins.dark : bins.body;
    const x = lot.x + lot.w * random.range(-0.25, 0.25);
    const y = lot.y + lot.h * random.range(-0.25, 0.25);
    bin.push([box(lot.w * w, lot.h * h, rise, 0.004), translate(x, y, lot.rise + rise / 2)]);
  }
}

/** A row of thin metal fins across the shorter side of a block. */
function addFins(bins: CityBins, lot: Lot): void {
  const PITCH = 0.022;
  const upright = lot.w < lot.h;
  const length = (upright ? lot.h : lot.w) * 0.8;
  const across = upright ? lot.w : lot.h;
  const count = max(3, floor(across / PITCH));
  for (let i = 0; i < count; i++) {
    const offset = ((i + 0.5) / count - 0.5) * across * 0.8;
    const fin = box(upright ? 0.008 : length, upright ? length : 0.008, 0.014, 0.002);
    bins.metal.push([fin, translate(lot.x + (upright ? offset : 0), lot.y + (upright ? 0 : offset), lot.rise + 0.007)]);
  }
}

/** How far an iris leaf turns from stowed to closed (radians). */
export const IRIS_CLOSED = 1.09;

/** A leaf of an iris. Stowed it lies in the ring between the radii; turned about the origin by IRIS_CLOSED it covers the centre. */
export function irisLeaf(r0: number, r1: number, extent = 1.75, thickness = 0.028): KitGeometry {
  const geometry = slab(sector(r0, r1, 0, extent, { r: (r1 - r0) * 0.28, seg: 16 }), thickness, 0.008);
  geometry.translate(-(r0 + r1) / 2, 0, 0);
  return geometry;
}

export interface LoftStation {
  z: number;
  /** every station has as many corners as the next */
  corners: readonly Vec2[];
  /** radius of its corners */
  r?: number;
}
interface LoftPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  edge: number;
}

/** Three points for every corner whatever its angle, so that the stations of a loft match. */
function roundedStation(corners: readonly Vec2[], r: number): LoftPoint[] {
  let area = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    area += a[0] * b[1] - b[0] * a[1];
  });
  const points = area < 0 ? [...corners].reverse() : corners;
  return points.flatMap((p, i): LoftPoint[] => {
    const before = points[(i - 1 + points.length) % points.length];
    const after = points[(i + 1) % points.length];
    const lengthIn = hypot(p[0] - before[0], p[1] - before[1]) || 1e-6;
    const lengthOut = hypot(after[0] - p[0], after[1] - p[1]) || 1e-6;
    const [inX, inY] = [(p[0] - before[0]) / lengthIn, (p[1] - before[1]) / lengthIn];
    const [outX, outY] = [(after[0] - p[0]) / lengthOut, (after[1] - p[1]) / lengthOut];
    const reach = min(r, lengthIn * 0.4, lengthOut * 0.4);
    const start = { x: p[0] - inX * reach, y: p[1] - inY * reach, nx: inY, ny: -inX, edge: 0.5 };
    const end = { x: p[0] + outX * reach, y: p[1] + outY * reach, nx: outY, ny: -outX, edge: 0.5 };
    const [mx, my] = [start.nx + end.nx, start.ny + end.ny];
    const length = hypot(mx, my) || 1;
    const middle = {
      x: p[0] * 0.5 + (start.x + end.x) * 0.25,
      y: p[1] * 0.5 + (start.y + end.y) * 0.25,
      nx: mx / length,
      ny: my / length,
      edge: 1,
    };
    return [start, middle, end];
  });
}

/** A hull through outlines set along Z. Its rounded corners run the full length as highlights. */
export function loft(stations: readonly LoftStation[]): KitGeometry {
  const outlines = stations.map(({ corners, r = 0.03 }) => roundedStation(corners, r));
  const last = outlines.length - 1;
  const rows = outlines.map((points, j) => {
    const before = outlines[max(0, j - 1)];
    const after = outlines[min(last, j + 1)];
    const run = stations[min(last, j + 1)].z - stations[max(0, j - 1)].z || 1;
    const { z } = stations[j];
    let u = 0;
    return points.map((q, i): GridPoint => {
      if (i > 0) u += hypot(q.x - points[i - 1].x, q.y - points[i - 1].y);
      const slope = ((after[i].x - before[i].x) * q.nx + (after[i].y - before[i].y) * q.ny) / run;
      const length = hypot(1, slope);
      return { p: [q.x, q.y, z], n: [q.nx / length, q.ny / length, -slope / length], uv: [u, z], edge: q.edge * 0.8 };
    });
  });
  return grid(rows, { closed: true, caps: true });
}

/** Metres: the numbers below are a person of this height. */
const PERSON_HEIGHT = 1.75;

/** A person as a silhouette, `height` tall, feet on y = 0. */
export function person(height = 0.3): KitGeometry {
  const s = height / PERSON_HEIGHT;
  const turned = (profile: readonly Vec2[]) =>
    lathe(
      profile.map(([r, y]): CornerSpec => [r * s, y * s, 0.03 * s]),
      { seg: 10, support: 0, fseg: 2 },
    );
  const leg = () =>
    turned([
      [0, 0],
      [0.07, 0],
      [0.065, 0.45],
      [0.09, 0.86],
      [0, 0.88],
    ]);
  const body = turned([
    [0, 0.82],
    [0.15, 0.84],
    [0.14, 1.05],
    [0.19, 1.36],
    [0.13, 1.47],
    [0.055, 1.5],
    [0.05, 1.55],
    [0, 1.56],
  ]);
  const head = turned([
    [0, 1.5],
    [0.07, 1.53],
    [0.1, 1.62],
    [0.095, 1.7],
    [0.05, 1.755],
    [0, 1.76],
  ]);
  const arm = (side: number): MergePart[] => [
    [rod([side * 0.2 * s, 1.38 * s, 0], [side * 0.245 * s, 1.08 * s, 0.02 * s], 0.048 * s, 7, 0.04 * s)],
    [rod([side * 0.245 * s, 1.09 * s, 0.02 * s], [side * 0.2 * s, 0.84 * s, 0.1 * s], 0.04 * s, 7, 0.032 * s)],
  ];
  return merge([
    [leg(), translate(-0.1 * s, 0, 0)],
    [leg(), translate(0.1 * s, 0, 0)],
    [body, scale(1.1, 1, 0.68)],
    [head, translate(0, 0, 0.012 * s)],
    ...arm(-1),
    ...arm(1),
  ]);
}

export type Tier = readonly [width: number, height: number, depth: number, material?: MaterialKey];

/** Boxes stacked from y = base upwards. */
export function addTower(
  assembly: Assembly,
  x: number,
  z: number,
  base: number,
  tiers: readonly Tier[],
  material: MaterialKey = 'hull',
): void {
  let y = base;
  for (const [width, height, depth, own] of tiers) {
    assembly.add(box(width, height, depth, 0.02), own ?? material, translate(x, y + height / 2, z));
    y += height;
  }
}
