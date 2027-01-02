import {
  CITY_MATERIALS,
  Y_TO_X,
  around,
  band,
  box,
  city,
  compose,
  exactSegments,
  figure,
  railing,
  rod,
  rotate,
  stand,
  translate,
  truss,
  type Assembly,
  type Detail,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';

// What the gates stand on: a bed the length of the track, a cradle under every
// gate, and guide hoops between them.

const { PI, cos, sin } = Math;
const SIDES = [-1, 1];

/** One for each gate of the planner. The camera and the probe are led through five, so their number is fixed here. */
export const GATES = 5;
/** From one gate to the next along X; the middle one stands at 0. */
const GATE_PITCH = 2.35;
const MIDDLE = (GATES - 1) / 2;
export const GATE_PLACES = Array.from({ length: GATES }, (_, gate) => (gate - MIDDLE) * GATE_PITCH);
export const LAST_GATE = GATE_PITCH * MIDDLE;
/** Half the length of the bed. */
export const BED_REACH = GATE_PITCH * 2.62;
/** Height of the walkway people stand on. */
const WALKWAY = -1.9;

/** Bus bars and pipes that run the length of the bed: y, z, radius. */
const BARS: readonly (readonly [number, number, number, MaterialKey])[] = [
  [-1.75, 1.2, 0.05, 'copper'],
  [-1.75, 1.34, 0.05, 'copper'],
  [-1.78, -1.22, 0.06, 'black'],
  [-1.7, -1.36, 0.035, 'copper'],
  [-2.42, 0.4, 0.07, 'dark'],
  [-2.42, -0.4, 0.07, 'dark'],
];

/** Radians over the horizontal at which a truss runs from gate to gate on either side: low enough to leave the names on the gates free. */
export const GUIDE = 0.35;
/** Half as long as one of them is. */
const GUIDE_HALF = 0.72;
/** How far along X the last of them reaches. */
export const GUIDE_REACH = LAST_GATE - GATE_PITCH / 2 + GUIDE_HALF;

/** Two box trusses, cross beams, a walkway with its railings, and bus bars in their clips. */
export function addBed(body: Assembly, fine: Assembly): void {
  for (const z of [-0.95, 0.95]) {
    body.add(truss([-BED_REACH, -2.15, z], [BED_REACH, -2.15, z], { w: 0.36, bays: 26, r: 0.02 }), 'steel');
    body.add(box(BED_REACH * 2, 0.07, 0.24, 0.015), 'hull', translate(0, -1.93, z));
  }
  for (let i = -13; i <= 13; i++) {
    body.add(box(0.08, 0.1, 2.2, 0.015), i % 3 ? 'dark' : 'steel', translate(i * 0.46, -2.0, 0));
  }
  body.add(box(BED_REACH * 2, 0.03, 0.55, 0.008), 'dark', translate(0, -1.92, 0));
  for (const z of [-0.29, 0.29]) {
    const rail = railing(
      [
        [-BED_REACH, WALKWAY, z],
        [BED_REACH, WALKWAY, z],
      ],
      { h: 0.13, r: 0.005, pitch: 0.24 },
    );
    fine.add(rail, 'steel');
  }
  for (const [y, z, r, material] of BARS) body.add(rod([-BED_REACH, y, z], [BED_REACH, y, z], r, 10), material);
  for (let i = -6; i <= 6; i++) {
    for (const z of [1.27, -1.29]) body.add(box(0.06, 0.2, 0.36, 0.015), 'dark', translate(i * 0.96, -1.76, z));
  }
}

/** Under every gate a cradle; between two gates the guide hoops, and someone on the walkway. */
export function addCradles(body: Assembly, detail: Detail): void {
  const hoop = band(1.02, 0.045, 0.05, { seg: exactSegments(84, 60) });
  const clip = box(0.12, 0.05, 0.16, 0.012);
  const someone = figure(0.2, detail === 1 ? 0.044 : 0.06);
  for (let n = -MIDDLE; n <= MIDDLE; n++) {
    const x = n * GATE_PITCH;
    for (const z of SIDES) {
      const tilted = compose(translate(x, -1.62, z * 0.92), rotate(z * -0.3));
      body.add(box(0.5, 0.75, 0.3, 0.03), 'hull', tilted);
      body.add(box(0.62, 0.16, 0.5, 0.03), 'dark', translate(x, -1.92, z * 0.96));
      body.add(
        city(0.44, 0.5, { seed: 60 + n, min: 0.08, depth: 0.04 }),
        'dark',
        compose(tilted, stand([0, 0, z * 0.15], [0, 0, z])),
        CITY_MATERIALS,
      );
    }
    if (n === MIDDLE) continue;
    const between = x + GATE_PITCH / 2;
    for (const a of [GUIDE, PI - GUIDE]) {
      const [y, z] = [1.35 * sin(a), 1.35 * cos(a)];
      body.add(truss([between - GUIDE_HALF, y, z], [between + GUIDE_HALF, y, z], { w: 0.16, bays: 5, r: 0.011 }), 'steel');
    }
    body.add(rod([between - 0.8, 1.25, 0.2], [between + 0.8, 1.25, 0.2], 0.035, 8), 'copper');
    body.add(someone, 'black', compose(translate(between + 0.2 * n, WALKWAY, 0.12), rotate(0, 1.4 + n, 0)));
    // guide hoops: something for the eye to pass
    for (const d of [-0.42, 0, 0.42]) {
      const at = translate(between + d, 0, 0);
      body.add(hoop, 'steel', compose(at, Y_TO_X));
      around(4, (a) => body.add(clip, 'dark', compose(at, rotate(a, 0, 0), translate(0, 1.07, 0))));
    }
    around(4, (a) => {
      const [y, z] = [1.09 * cos(a), 1.09 * sin(a)];
      body.add(rod([between - 0.8, y, z], [between + 0.8, y, z], 0.016, 6), 'steel');
    });
  }
}

/** The block that closes the bed at either end. */
export function addBedEnds(body: Assembly): void {
  for (const s of SIDES) {
    body.add(box(0.7, 0.8, 2.5, 0.05), 'hull', translate(s * (BED_REACH + 0.2), -2.15, 0));
    body.add(box(0.9, 0.4, 2.1, 0.04), 'dark', translate(s * (BED_REACH + 0.25), -2.35, 0));
    body.add(
      city(2.3, 0.7, { seed: 90 + s, min: 0.12, depth: 0.07 }),
      'dark',
      stand([s * (BED_REACH + 0.55), -2.15, 0], [s, 0, 0]),
      CITY_MATERIALS,
    );
  }
}
