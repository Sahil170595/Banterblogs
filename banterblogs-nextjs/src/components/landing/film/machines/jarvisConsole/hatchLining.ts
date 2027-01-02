import type * as THREE from 'three';
import { box, compose, rod, roundRect, slab, stand, stud, translate, type Assembly } from '../../kit';
import type { MaterialKey } from '../../materials/keys';
import { HATCH, HATCH_FACES } from './room';

// What lines the way in where a very wide picture shows it, at its left and its
// right edge: covers and a column of lamps on the frame of the hatch, covers
// and a run of cables on the first frame of the tunnel.

const SIDES = [-1, 1];
/** How far a cover stands off, and the gap to the next one. */
const COVER = { thick: 0.016, bevel: 0.004, gap: 0.014 };

/** One side of a frame, seen from the middle of the way in: y is up, z runs along the way. */
class Lining {
  constructor(
    readonly body: Assembly,
    readonly side: number,
    readonly x: number,
  ) {}

  at(y: number, z: number, off = 0): THREE.Matrix4 {
    return compose(stand([this.side * this.x, y, z], [-this.side, 0, 0]), translate(0, 0, off));
  }

  /** A small box on the face: along the way, up, and off the face. */
  put([along, up, off]: readonly [number, number, number], material: MaterialKey, y: number, z: number, foot = 0): void {
    this.body.add(box(along, up, off, Math.min(along, up, off) * 0.3), material, this.at(y, z, foot + off / 2));
  }

  /** A cover with a stud in each corner; `low` and `high` are its edges. */
  cover(wide: number, [low, high]: readonly [number, number], material: MaterialKey, z: number): void {
    const INSET = 0.014;
    const y = (low + high) / 2;
    const tall = high - low - COVER.gap;
    this.body.add(slab(roundRect(wide, tall, 0.008), COVER.thick, COVER.bevel), material, this.at(y, z));
    for (const dz of [-1, 1]) {
      for (const dy of [-1, 1]) {
        const corner = this.at(y + dy * (tall / 2 - INSET), z + dz * (wide / 2 - INSET), COVER.thick);
        this.body.add(stud(0.005), 'steel', corner);
      }
    }
  }
}

interface Cover {
  edges: readonly [number, number];
  material: MaterialKey;
  on?: 'louvres' | 'handle' | 'plate';
}
/** The covers on the frame of the hatch, from the floor up: their edges, what they are of, and what is on them. */
const COVERS: readonly Cover[] = [
  { edges: [0.03, 0.2], material: 'dark' },
  { edges: [0.2, 0.46], material: 'hull', on: 'louvres' },
  { edges: [0.46, 0.6], material: 'dark', on: 'handle' },
  { edges: [0.6, 0.9], material: 'hull', on: 'plate' },
  { edges: [0.9, 1.18], material: 'dark', on: 'louvres' },
];
/** The column of lamps beside them: y of the lowest of each group, and how many are in it. */
const LAMPS = [
  { from: 0.25, count: 6 },
  { from: 0.66, count: 4 },
  { from: 0.96, count: 6 },
];
const LAMP_STEP = 0.026;

function lineFrame(lining: Lining): void {
  const WIDE = 0.132;
  const edge = HATCH.rear + HATCH_FACES.frame.from;
  const lamps = edge + 0.038;
  const covers = edge + 0.142;
  // what the lamps are set in
  lining.put([0.05, 1.15, 0.006], 'black', 0.605, lamps);
  for (const { edges, material, on } of COVERS) {
    const middle = (edges[0] + edges[1]) / 2;
    lining.cover(WIDE, edges, material, covers);
    if (on === 'louvres') {
      for (let k = -3; k <= 3; k++) lining.put([0.08, 0.007, 0.01], 'steel', middle + k * 0.021, covers, COVER.thick);
    }
    if (on === 'handle') lining.put([0.07, 0.012, 0.018], 'copper', middle, covers, COVER.thick);
    if (on === 'plate') lining.put([0.074, 0.17, 0.008], 'dark', middle, covers, COVER.thick);
  }
  for (const { from: lowest, count } of LAMPS) {
    for (let k = 0; k < count; k++) lining.put([0.026, 0.009, 0.006], 'lamp', lowest + k * LAMP_STEP, lamps, 0.006);
  }
}

/** The cables on the first frame of the tunnel: z from the middle of the frame, radius. */
const CABLES: readonly (readonly [number, number, MaterialKey])[] = [
  [0.008, 0.013, 'copper'],
  [0.038, 0.01, 'black'],
  [0.064, 0.01, 'black'],
];

function lineRib(lining: Lining): void {
  const { from, depth } = HATCH_FACES.rib;
  const middle = HATCH.rear + from + depth / 2;
  for (const edges of [
    [0.03, 0.34],
    [0.34, 0.86],
    [0.86, 1.17],
  ] as const) {
    lining.cover(0.09, edges, 'hull', middle - 0.06);
  }
  for (const [z, r, material] of CABLES) {
    const x = lining.side * (lining.x - r - 0.006);
    lining.body.add(rod([x, 0, middle + z], [x, 1.18, middle + z], r, 10), material);
  }
  for (const y of [0.1, 0.34, 0.6, 0.86, 1.1]) lining.put([0.1, 0.018, 0.034], 'dark', y, middle + 0.036);
}

/** Both sides of the way in. */
export function addHatchLining(body: Assembly): void {
  for (const s of SIDES) {
    lineFrame(new Lining(body, s, HATCH.halfWidth + HATCH_FACES.frame.inner));
    lineRib(new Lining(body, s, HATCH.halfWidth + HATCH_FACES.rib.inner));
  }
}
