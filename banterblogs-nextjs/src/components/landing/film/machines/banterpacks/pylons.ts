import * as THREE from 'three';
import {
  Assembly,
  Y_TO_X,
  addClevis,
  addGirder,
  around,
  box,
  circle,
  compose,
  lathe,
  loft,
  outline,
  pipe,
  railing,
  rod,
  rotate,
  scale,
  slab,
  stand,
  stud,
  translate,
  turned,
  type CornerSpec,
  type Detail,
  type Vec2,
  type Vec3,
} from '../../kit';
import { DECK, PYLON_X, SIDES, mastTop } from './measures';

// What carries the ring, once on either side: a trunnion that turns in a split
// bearing, braced legs down to a keel, and a mast raked outward so that its
// stays pull it straight.

const { PI, cos, hypot, sin } = Math;

/** side: -1 left, 1 right. */
export function addPylon(body: Assembly, fine: Assembly, side: number, detail: Detail): void {
  addTrunnion(body, fine, side, detail);
  addLegs(body, fine, side, detail);
  addMast(body, fine, side);
  addSheaves(body, side);
  addGuys(body, side);
  addKeel(body, side);
}

function addTrunnion(body: Assembly, fine: Assembly, side: number, detail: Detail): void {
  const outward: Vec3 = [side, 0, 0];
  const lying = compose(scale(side, 1, 1), Y_TO_X);
  const part = (profile: readonly CornerSpec[], sides = 40) =>
    lathe(
      profile.map(([r, x, fillet]): CornerSpec => [r, x, fillet ?? 0.014]),
      { seg: detail === 1 ? sides : 24, closed: true, support: 0, fseg: 2 },
    );
  const pin = part([
    [0, 2.28],
    [0.74, 2.28],
    [0.74, 2.5, 0.02],
    [0.56, 2.56],
    [0.42, 2.72, 0.05],
    [0.42, 3.98],
    [0, 3.98],
  ]);
  body.add(pin, 'forged', lying);
  const sleeve = part([
    [0.43, 2.76],
    [0.5, 2.76],
    [0.5, 2.98],
    [0.43, 2.98],
  ]);
  body.add(sleeve, 'machined', lying);
  const bearing = part(
    [
      [0.43, 3.0],
      [0.92, 3.0, 0.03],
      [0.92, 3.68, 0.03],
      [0.43, 3.68],
    ],
    48,
  );
  body.add(bearing, 'forged', lying);
  const cover = part(
    [
      [0.3, 3.7],
      [0.78, 3.7],
      [0.78, 3.76],
      [0.66, 3.8],
      [0.3, 3.8],
    ],
    48,
  );
  body.add(cover, 'machined', lying);
  const cap = part(
    [
      [0, 3.8],
      [0.3, 3.8],
      [0.3, 3.99],
      [0.2, 4.05],
      [0, 4.05],
    ],
    28,
  );
  body.add(cap, 'copper', lying);
  around(12, (a) => {
    fine.add(stud(0.042), 'machined', stand([side * 3.79, 0.72 * cos(a), 0.72 * sin(a)], outward));
    fine.add(stud(0.036), 'forged', stand([side * 2.505, 0.65 * cos(a), 0.65 * sin(a)], outward));
  });
  // the bearing is split: its two halves meet on these lugs, with four bolts through them
  const x = side * PYLON_X;
  for (const z of SIDES) body.add(box(0.62, 0.17, 0.3, 0.03), 'forged', translate(x, 0, z * 1.02));
  for (const z of SIDES) {
    for (const q of [-0.18, 0.18]) {
      body.add(rod([x + q, -0.16, z * 1.06], [x + q, 0.2, z * 1.06], 0.036, 8), 'machined');
    }
  }
}

/** An A-frame down to the keel, with crossed rods, a tie and a walkway on it. */
function addLegs(body: Assembly, fine: Assembly, side: number, detail: Detail): void {
  const x = side * PYLON_X;
  for (const z of SIDES) {
    addGirder(body, [x, -4.12, z * 2.05], [x, -0.5, z * 0.52], {
      startDepth: 0.78,
      endDepth: 0.5,
      flange: 0.5,
      flangeThickness: 0.07,
      web: 0.1,
      bays: 6,
      side: [side, 0, 0],
      bolts: detail === 1 ? fine : null,
    });
    const foot = compose(translate(x, -4.5, z * 2.2), rotate(-PI / 2, 0, 0));
    addClevis(body, foot, { r: 0.17, width: 0.4, height: 0.22, cheek: 0.09 });
    body.add(box(0.4, 0.3, 0.42, 0.03), 'forged', translate(x, -4.12, z * 2.08));
    const inner = x - side * 0.26;
    const outer = x + side * 0.26;
    body.add(rod([inner, -3.4, z * 1.72], [inner, -2.0, -z * 1.1], 0.028, 7), 'machined');
    body.add(rod([outer, -3.4, z * 1.72], [outer, -2.0, -z * 1.1], 0.028, 7), 'machined');
    const riser = pipe(
      [
        [x + side * 0.3, -4.2, z * 1.9],
        [x + side * 0.3, -0.9, z * 0.55],
        [x + side * 0.3, -0.35, z * 0.86],
      ],
      { r: 0.034, bend: 0.2, radial: 8, step: 0 },
    );
    body.add(riser, 'copper');
  }
  body.add(box(0.36, 0.2, 2.5, 0.025), 'forged', translate(x, -1.96, 0));
  body.add(box(0.92, 0.05, 2.9, 0.012), 'deck', translate(x, -1.84, 0));
  const walkway: Vec3[] = [
    [x - 0.44, -1.81, 1.44],
    [x + 0.44, -1.81, 1.44],
    [x + 0.44, -1.81, -1.44],
    [x - 0.44, -1.81, -1.44],
  ];
  fine.add(railing(walkway, { closed: true, pitch: 0.12 }), 'steel');
}

/** The mast's section: `width` along the barrel, `depth` across it, its corners cut off. */
const mastSection = (width: number, depth: number): Vec2[] => [
  [-width / 2, -depth * 0.26],
  [-width * 0.32, -depth / 2],
  [width * 0.32, -depth / 2],
  [width / 2, -depth * 0.26],
  [width / 2, depth * 0.26],
  [width * 0.32, depth / 2],
  [-width * 0.32, depth / 2],
  [-width / 2, depth * 0.26],
];
const finSection = (width: number, depth: number): Vec2[] => [
  [-width / 2, -depth / 2],
  [width / 2, -depth / 2],
  [width / 2, depth / 2],
  [-width / 2, depth / 2],
];

/** A tapering tower in three set-backs, each with a railed ledge; a fin fore and aft, and a lift on the outer face. */
function addMast(body: Assembly, fine: Assembly, side: number): void {
  const [topX, topY] = mastTop(side);
  const foot: Vec3 = [side * PYLON_X, 0.62, 0];
  const run: Vec3 = [topX - foot[0], topY - foot[1], 0];
  const length = hypot(...run);
  const frame = stand(foot, run);
  const tower = [
    [0, 1.5, 0.72],
    [0.5, 1.28, 0.66],
    [0.52, 1.12, 0.56],
    [1.95, 0.94, 0.5],
    [1.97, 0.8, 0.42],
    [3.3, 0.64, 0.36],
    [3.32, 0.52, 0.3],
    [length - 0.1, 0.44, 0.28],
  ];
  body.add(loft(tower.map(([z, width, depth]) => ({ z, corners: mastSection(width, depth), r: 0.03 }))), 'hull', frame);
  const fin = [
    [0.1, 0.16, 0.2],
    [2.4, 0.1, 0.16],
    [length - 0.5, 0.06, 0.12],
  ];
  for (const z of SIDES) {
    body.add(
      loft(fin.map(([y, width, depth]) => ({ z: y, corners: finSection(width, depth), r: 0.02 }))),
      'forged',
      compose(frame, translate(z * 0.74, 0, 0), rotate(0, -z * 0.085, 0)),
    );
  }
  const ledges = [
    [0.5, 1.5, 0.92],
    [1.96, 1.16, 0.74],
    [3.31, 0.86, 0.56],
  ];
  for (const [y, width, depth] of ledges) {
    body.add(box(width, depth, 0.05, 0.012), 'forged', compose(frame, translate(0, 0, y)));
    const corners = [
      [width / 2, depth / 2],
      [width / 2, -depth / 2],
      [-width / 2, -depth / 2],
      [-width / 2, depth / 2],
    ];
    // the handrail stands upright, not raked with the mast
    const path = corners.map(([p, q]): Vec3 => [
      foot[0] + (run[0] * y) / length + q * 0.97,
      foot[1] + (y * run[1]) / length + 0.03,
      p * 0.97,
    ]);
    fine.add(railing(path, { closed: true, pitch: 0.12 }), 'steel');
    const lamp = compose(frame, translate(0, side * (depth / 2 + 0.004), y));
    body.add(box(width * 0.5, 0.012, 0.014, 0.003), 'lamp', lamp);
  }
  addLift(body, side, frame);
}

function addLift(body: Assembly, side: number, mast: THREE.Matrix4): void {
  const at = (out: number, up: number, across: number) => compose(mast, translate(across, side * out, up));
  for (const e of [-0.11, 0.11]) body.add(box(0.03, 0.04, 2.7, 0.008), 'machined', at(0.35, 1.92, e));
  for (let i = 0; i < 7; i++) body.add(box(0.25, 0.14, 0.025, 0.005), 'forged', at(0.27, 0.66 + i * 0.42, 0));
  body.add(box(0.2, 0.12, 0.26, 0.02), 'ceramic', at(0.43, 1.5, 0));
  body.add(box(0.13, 0.012, 0.05, 0.003), 'lamp', at(0.494, 1.54, 0));
}

/** The head of the mast: the wheels its stays run over, on one pin, and a pole for the beacon. */
function addSheaves(body: Assembly, side: number): void {
  const [x, y] = mastTop(side);
  body.add(box(0.5, 0.26, 0.34, 0.04), 'forged', translate(x, y - 0.02, 0));
  const cheek: CornerSpec[] = [
    [-0.34, -0.12, 0.05],
    [0.34, -0.12, 0.05],
    [0.3, 0.3, 0.1],
    [-0.3, 0.3, 0.1],
  ];
  for (const across of [-0.13, 0.13]) {
    body.add(
      slab(outline(cheek, { seg: 3 }), 0.05, 0.01, { holes: [circle(0.09, 14, 0, 0.1)] }),
      'forged',
      compose(translate(x + across, y, 0), rotate(0, PI / 2, 0), translate(0, 0, -0.025)),
    );
  }
  for (const z of [-0.2, 0.2]) {
    const wheel = turned(
      [
        [0.03, -0.09],
        [0.2, -0.09],
        [0.2, -0.05],
        [0.15, -0.02],
        [0.15, 0.02],
        [0.2, 0.05],
        [0.2, 0.09],
        [0.03, 0.09],
      ],
      28,
      0.006,
    );
    body.add(wheel, 'machined', compose(translate(x, y + 0.12, z), Y_TO_X));
  }
  body.add(rod([x, y + 0.2, 0], [x, 6.25, 0], 0.024, 7, 0.007), 'steel');
  for (const level of [5.5, 5.75]) body.add(box(0.3, 0.012, 0.012, 0.003), 'steel', translate(x, level, 0));
}

/** The guys that do not move: from the mast to the ring, and to the frames of the barrel. */
function addGuys(body: Assembly, side: number): void {
  const [x, y] = mastTop(side);
  const ringGuys = [
    [0.95, 0.72, 2.46],
    [0.95, -0.6, 2.46],
  ];
  for (const [q, z, r] of ringGuys) {
    body.add(rod([x, y, z > 0 ? 0.18 : -0.18], [side * r * cos(q), r * sin(q), z], 0.02, 6), 'forged');
  }
  for (const z of [-2.3, -3.1, -3.9]) body.add(rod([x, y + 0.1, -0.2], [side * 1.72, 1.36, z], 0.02, 5), 'forged');
}

/** A deep girder under the pylon, with the pier's own leg in front and the thrust frame of the barrel behind. */
function addKeel(body: Assembly, side: number): void {
  const x = side * PYLON_X;
  addGirder(body, [x, -4.72, -3.4], [x, -4.72, 5.1], {
    startDepth: 0.5,
    flange: 0.42,
    web: 0.09,
    bays: 13,
    side: [side, 0, 0],
    holes: 'square',
  });
  const main: Vec3[] = [
    [x + side * 0.14, -4.5, -3.2],
    [x + side * 0.14, -4.5, 4.9],
  ];
  body.add(pipe(main, { r: 0.045, radial: 8, step: 0 }), 'copper');
  const branch: Vec3[] = [
    [x + side * 0.06, -4.42, -3.2],
    [x + side * 0.06, -4.42, 3.2],
  ];
  body.add(pipe(branch, { r: 0.03, radial: 8, step: 0 }), 'steel');
  addGirder(body, [x, -4.5, 4.85], [side * 1.0, DECK - 0.24, 4.85], {
    startDepth: 0.5,
    endDepth: 0.3,
    flange: 0.32,
    web: 0.08,
    bays: 6,
    side: [0, 0, 1],
  });
  body.add(rod([x, -4.4, 3.2], [side * 1.0, DECK - 0.3, 4.6], 0.04, 8), 'forged');
  addGirder(body, [x, -4.45, -3.1], [side * 1.72, -1.35, -3.1], {
    startDepth: 0.4,
    endDepth: 0.28,
    flange: 0.26,
    web: 0.07,
    bays: 5,
    side: [0, 0, 1],
  });
}
