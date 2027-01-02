import * as THREE from 'three';
import {
  Assembly,
  Y_TO_X,
  addClevis,
  addGirder,
  box,
  compose,
  filleted,
  lathe,
  outline,
  person,
  railing,
  rod,
  rotate,
  slab,
  translate,
  type KitGeometry,
} from '../../kit';
import { BRIDGE_LENGTH, BRIDGE_RAMS, DECK, HINGE, PERSON, SIDES, STAYS } from './measures';

// The way in: a roadway through the barrel, a drawbridge out from the ring and
// the pier it lands on.

const { round } = Math;

const RAIL = { h: 0.1, r: 0.005 };

/** Two rows of plates with a guide rail between them and a kerb on either side, from z = start on. */
function addRoad(assembly: Assembly, start: number, length: number, place: THREE.Matrix4): void {
  const PLATE = 0.34;
  const at = (x: number, y: number, z: number) => compose(place, translate(x, y, z));
  const count = round(length / PLATE);
  const pitch = length / count;
  for (let i = 0; i < count; i++) {
    for (const s of SIDES) {
      assembly.add(box(0.6, 0.05, pitch - 0.018, 0.008), 'deck', at(s * 0.4, 0, start + (i + 0.5) * pitch));
    }
  }
  assembly.add(box(0.15, 0.03, length, 0.006), 'forged', at(0, -0.012, start + length / 2));
  for (const s of SIDES) {
    assembly.add(box(0.018, 0.02, length, 0.004), 'machined', at(s * 0.12, 0.03, start + length / 2));
    assembly.add(box(0.09, 0.12, length, 0.018), 'forged', at(s * 0.755, 0.01, start + length / 2));
  }
}

/** One of the barrels the hinge pin runs through, along +Y. */
const knuckle = (length: number): KitGeometry =>
  lathe(
    filleted(
      [
        [0.03, 0],
        [0.085, 0],
        [0.085, length],
        [0.03, length],
      ],
      0.01,
    ),
    { seg: 14, closed: true, support: 0 },
  );

/** The roadway inside the barrel, as far as the hinge of the bridge, and the feet of the bridge's rams. */
export function addRoadway(body: Assembly, fine: Assembly): void {
  body.add(box(1.62, 0.1, 5.7, 0.02), 'forged', translate(0, DECK - 0.1, -1.5));
  body.add(box(0.016, 0.012, 5.7, 0.003), 'seam', translate(0, DECK + 0.012, -1.6));
  addRoad(body, -4.5, 5.82, translate(0, DECK, 0));
  for (const s of SIDES) {
    const path = [
      [s * 0.8, DECK + 0.07, 1.25],
      [s * 0.8, DECK + 0.07, -4.4],
    ] as const;
    fine.add(railing(path, { ...RAIL, pitch: 0.16 }), 'steel');
  }
  for (let i = 0; i < 5; i++) {
    body.add(knuckle(0.17), 'machined', compose(translate(-0.72 + i * 0.32, HINGE[1], HINGE[2]), Y_TO_X));
  }
  body.add(box(1.7, 0.16, 0.14, 0.02), 'forged', translate(0, HINGE[1] - 0.02, HINGE[2] - 0.13));
  for (const s of SIDES) {
    const foot = translate(s * BRIDGE_RAMS.x, BRIDGE_RAMS.foot[0], 1.1);
    addClevis(body, foot, { r: 0.09, width: 0.24, height: 0.14, cheek: 0.06 });
  }
}

/** x and z of the people on the pier and in the barrel. */
const PASSERS_BY = [
  [-0.3, 4.6],
  [-0.18, 4.68],
  [0.42, 4.9],
  [0.3, -0.3],
  [-0.36, -1.0],
  [-0.26, -1.06],
];

/** Where the bridge lands. */
export function addPier(body: Assembly, fine: Assembly): void {
  body.add(box(2.3, 0.12, 1.12, 0.025), 'forged', translate(0, DECK - 0.1, 4.83));
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      body.add(box(0.55, 0.05, 0.35, 0.01), 'deck', translate(-0.855 + i * 0.57, DECK - 0.02, 4.47 + j * 0.365));
    }
  }
  body.add(box(2.0, 0.24, 0.16, 0.02), 'forged', translate(0, DECK - 0.24, 4.85));
  const edge = [
    [-1.1, DECK + 0.01, 4.32],
    [-1.1, DECK + 0.01, 5.35],
    [1.1, DECK + 0.01, 5.35],
    [1.1, DECK + 0.01, 4.32],
  ] as const;
  fine.add(railing(edge, { ...RAIL, pitch: 0.12 }), 'steel');
  for (const s of SIDES) {
    body.add(box(0.2, 0.2, 0.3, 0.03), 'forged', translate(s * 0.98, DECK + 0.06, 4.3));
    body.add(box(0.1, 0.016, 0.1, 0.003), 'lamp', translate(s * 0.98, DECK + 0.166, 4.34));
    body.add(box(0.26, 0.2, 0.22, 0.02), s < 0 ? 'ceramic' : 'copper', translate(s * 0.92, DECK + 0.1, 5.05));
    body.add(box(0.14, 0.13, 0.14, 0.015), 'forged', translate(s * 0.68, DECK + 0.07, 5.16));
  }
  for (const [x, z] of PASSERS_BY) {
    // each looks another way
    fine.add(person(PERSON), 'black', compose(translate(x, DECK + 0.026, z), rotate(0, x * 9, 0)));
  }
}

/** The drawbridge in its own frame: the hinge at the origin, running out along +Z. */
export function addBridge(bridge: Assembly, fine: Assembly): void {
  addRoad(bridge, 0.04, BRIDGE_LENGTH - 0.06, translate(0, 0.05, 0));
  for (const s of SIDES) {
    addGirder(bridge, [s * 0.8, -0.13, 0.02], [s * 0.8, -0.13, BRIDGE_LENGTH], {
      startDepth: 0.32,
      endDepth: 0.2,
      flange: 0.13,
      flangeThickness: 0.03,
      web: 0.04,
      bays: 9,
      side: [1, 0, 0],
    });
    const path = [
      [s * 0.84, 0.12, 0.1],
      [s * 0.84, 0.12, BRIDGE_LENGTH - 0.05],
    ] as const;
    fine.add(railing(path, { ...RAIL, pitch: 0.16 }), 'steel');
    for (const z of STAYS) bridge.add(box(0.1, 0.07, 0.12, 0.015), 'machined', translate(s * 0.88, 0.05, z));
  }
  for (let i = 0; i < 8; i++) {
    bridge.add(box(1.56, 0.1, 0.04, 0.008), 'forged', translate(0, -0.08, 0.2 + i * 0.34));
  }
  for (const s of SIDES) {
    bridge.add(rod([s * 0.75, -0.1, 0.2], [-s * 0.75, -0.1, 1.5], 0.018, 6), 'machined');
    bridge.add(rod([s * 0.75, -0.1, 1.5], [-s * 0.75, -0.1, 2.6], 0.018, 6), 'machined');
  }
  bridge.add(box(1.5, 0.08, 0.05, 0.012), 'copper', translate(0, 0.0, BRIDGE_LENGTH - 0.01));
  // these fit between the knuckles of the roadway
  for (let i = 0; i < 4; i++) {
    bridge.add(knuckle(0.13), 'forged', compose(translate(-0.535 + i * 0.32, 0, 0), Y_TO_X));
  }
}

/** The hook on the pier that holds the bridge down. Its pin is at the origin. */
export function addLatch(assembly: Assembly): void {
  const hook = outline(
    [
      [-0.05, -0.05, 0.03],
      [0.05, -0.05, 0.03],
      [0.05, 0.2, 0.02],
      [0.16, 0.24, 0.02],
      [0.16, 0.3, 0.02],
      [-0.05, 0.3, 0.04],
    ],
    { seg: 2 },
  );
  assembly.add(slab(hook, 0.09, 0.01), 'machined', translate(0, 0, -0.045));
}
