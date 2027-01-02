import {
  TAU,
  arcPoints,
  around,
  band,
  box,
  circle,
  compose,
  figure,
  filleted,
  lathe,
  outline,
  polygon,
  railing,
  ring,
  rod,
  rotate,
  sector,
  slab,
  translate,
  turnY,
  type Assembly,
  type Detail,
  type Outline,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';
import { FLOOR, PAD_RADIUS, SIDES } from './common';

// The landing pad: large clean plates with dark gaps, a lit grate in the
// middle, marks in pale paint, and the stem that carries it. The crew stand
// still at the edge, for scale; nothing else is on the deck.

const { PI, cos, max, sin, sqrt } = Math;

/** Lays something modelled facing +Z flat, face up. */
const FACE_UP = rotate(PI / 2);
const lying = (height: number) => compose(translate(0, FLOOR + height, 0), FACE_UP);

/** Radius of the grate the craft stands over, and thickness of the paint. */
const GRATE = 0.9;
const PAINT = 0.003;

const CREW = [
  { x: -1.5, z: 2.62, facing: PI - 0.5 },
  { x: -1.28, z: 2.78, facing: PI - 0.36 },
  { x: 2.62, z: -1.3, facing: -PI / 2 - 0.5 },
];

export function addPad(pad: Assembly): void {
  addDeck(pad);
  addGrate(pad);
  addMarks(pad);
  addDeckLights(pad);
  addTieDowns(pad);
  addUnderside(pad);
}

const addLying = (pad: Assembly, shape: Outline, height: number, depth: number, material: MaterialKey, bevel = 0.012) =>
  pad.add(slab(shape, depth, bevel), material, lying(height));

/** A ring of plates between two radii, with dark gaps between them. */
function addPlates(pad: Assembly, count: number, r0: number, r1: number, from: number): void {
  const GAP = 0.014;
  around(
    count,
    (a) => {
      const plate = sector(r0, r1, a + GAP / r1, a + TAU / count - GAP / r1, { r: 0.03, seg: 9 });
      addLying(pad, plate, 0, 0.09, 'deck');
    },
    from,
  );
}

function addDeck(pad: Assembly): void {
  addPlates(pad, 12, 2.28, PAD_RADIUS, 0.12);
  addPlates(pad, 8, 1.02, 2.25, 0.3);
  addLying(pad, circle(PAD_RADIUS - 0.05, 72), -0.075, 0.2, 'graphite', 0.02);
  const rim = outline(
    [
      [0, -0.24],
      [0.09, -0.2],
      [0.09, -0.02],
      [0.05, 0.02],
      [0, 0.02],
    ],
    { r: 0.015, seg: 2 },
  );
  pad.add(ring(rim, { radius: PAD_RADIUS + 0.005, seg: 84 }), 'steel', translate(0, FLOOR - 0.012, 0));
  pad.add(band(PAD_RADIUS + 0.09, 0.012, 0.035, { seg: 84 }), 'seam', translate(0, FLOOR - 0.13, 0));
}

/** Bars over a glow. */
function addGrate(pad: Assembly): void {
  pad.add(band(GRATE, 0.1, 0.05, { seg: 56 }), 'steel', translate(0, FLOOR - 0.018, 0));
  addLying(pad, circle(0.92, 48), -0.09, 0.02, 'seam', 0.004);
  for (let i = -10; i <= 10; i++) {
    const z = i * 0.086;
    const length = 2 * sqrt(max(0, GRATE * GRATE - z * z));
    if (length > 0.15) pad.add(box(length, 0.05, 0.05, 0.006), 'graphite', translate(0, FLOOR - 0.03, z));
  }
  pad.add(box(0.07, 0.055, 1.78, 0.008), 'steel', translate(0.3, FLOOR - 0.03, 0));
  pad.add(box(0.07, 0.055, 1.78, 0.008), 'steel', translate(-0.3, FLOOR - 0.03, 0));
}

/** A broken circle, a dashed rim, and four chevrons. */
function addMarks(pad: Assembly): void {
  for (let i = 0; i < 4; i++) {
    const arc = sector(1.6, 1.68, (i * PI) / 2 + 0.16, ((i + 1) * PI) / 2 - 0.16, { r: 0.004, seg: 16 });
    addLying(pad, arc, PAINT, PAINT, 'paint', 0.001);
  }
  around(36, (a) => {
    const dash = sector(2.98, 3.02, a, a + 0.1, { r: 0.003, seg: 3 });
    addLying(pad, dash, PAINT, PAINT, 'paint', 0.001);
  });
  around(
    4,
    (a) => {
      for (const s of SIDES) {
        const place = compose(translate(0, FLOOR, 0), turnY(a), translate(1.95, 0, s * 0.1), rotate(0, s * 0.62, 0));
        pad.add(box(0.34, PAINT * 2, 0.055, 0.001), 'paint', place);
      }
    },
    PI / 4,
  );
}

function addDeckLights(pad: Assembly): void {
  around(
    24,
    (a) => {
      pad.add(box(0.07, 0.02, 0.12, 0.006), 'graphite', compose(turnY(a), translate(3.14, FLOOR + 0.002, 0)));
      pad.add(box(0.02, 0.01, 0.07, 0.003), 'seam', compose(turnY(a), translate(3.14, FLOOR + 0.01, 0)));
    },
    0.12 + PI / 24,
  );
}

function addTieDowns(pad: Assembly): void {
  const eye = lathe(
    [
      [0.02, -0.012],
      [0.05, -0.012],
      [0.05, 0.004],
      [0.02, 0.004],
    ],
    { seg: 12, closed: true, support: 0, r: 0.002 },
  );
  for (const { r, count } of [
    { r: 1.32, count: 8 },
    { r: 2.0, count: 8 },
    { r: 2.6, count: 16 },
  ]) {
    around(count, (a) => pad.add(eye, 'steel', compose(turnY(a), translate(r, FLOOR, 0))), 0.5);
  }
}

/** Ribs run in to a heavy stem. */
function addUnderside(pad: Assembly): void {
  const rib = polygon(
    [
      [0.55, -1.05],
      [0.75, -1.05],
      [PAD_RADIUS - 0.1, -0.34],
      [PAD_RADIUS - 0.1, -0.2],
      [0.55, -0.2],
    ],
    0.03,
  );
  around(12, (a) => pad.add(slab(rib, 0.07, 0.012), 'graphite', compose(turnY(a), translate(0, FLOOR, -0.035))), 0.12);
  const stem = filleted(
    [
      [0, -3.5],
      [0.3, -3.5],
      [0.42, -3.3],
      [0.42, -2.9],
      [0.6, -2.75],
      [0.6, -2.0],
      [0.78, -1.75],
      [0.78, -1.1],
      [0.95, -0.9],
      [0.95, -0.2],
      [0, -0.2],
    ],
    0.02,
  );
  pad.add(lathe(stem, { seg: 48 }), 'skin', translate(0, FLOOR, 0));
  for (const { y, r } of [
    { y: -1.3, r: 0.78 },
    { y: -1.55, r: 0.78 },
    { y: -2.2, r: 0.6 },
    { y: -2.5, r: 0.6 },
  ]) {
    pad.add(band(r, 0.03, 0.06), 'copper', translate(0, FLOOR + y, 0));
  }
  // six rams between stem and deck: first the rods, then their cylinders
  const ram = (a: number, r: number, below: number, radius: number, sides: number) =>
    rod([0.86 * cos(a), FLOOR - 1.5, 0.86 * sin(a)], [r * cos(a), FLOOR - below, r * sin(a)], radius, sides);
  around(6, (a) => pad.add(ram(a, 2.35, 0.42, 0.045, 10), 'steel'), 0.38);
  around(6, (a) => pad.add(ram(a, 1.6, 0.96, 0.075, 12), 'graphite'), 0.38);
}

const RAIL = { h: 0.19, r: 0.007 };

/** The crew in their coats, and the railings behind them. */
export function addCrew(pad: Assembly, fine: Assembly, detail: Detail): void {
  const person = figure(0.33, detail === 1 ? 0.026 : 0.034);
  for (const { x, z, facing } of CREW) {
    pad.add(person, 'black', compose(translate(x, FLOOR, z), rotate(0, facing, 0)));
  }
  const edge = PAD_RADIUS - 0.06;
  fine.add(railing(arcPoints(edge, -0.42, 0.5, 9, FLOOR), { ...RAIL, pitch: 0.2 }), 'steel');
  fine.add(railing(arcPoints(edge, 3.0, 4.6, 14, FLOOR), { ...RAIL, pitch: 0.2 }), 'steel');
}
