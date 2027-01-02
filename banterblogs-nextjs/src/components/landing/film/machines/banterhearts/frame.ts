import {
  Assembly,
  HALF_PI,
  TAU,
  addGirder,
  arcPoints,
  around,
  box,
  compose,
  exactSegments,
  person,
  pipe,
  railing,
  rod,
  rotate,
  stand,
  stud,
  tank,
  translate,
  truss,
  turnY,
  turned,
  type CornerSpec,
  type Detail,
  type KitGeometry,
  type Vec3,
} from '../../kit';
import { COLUMNS, CORE_TOP, FRAME_TOP, PERSON, RAIL, RAMS, SIDES, ramSide } from './measures';

// What does not move: the two heads that hold the core, the frame of four
// columns that the sleeves slide in, two gangways, the stacks above and the
// tanks below.

const { PI, cos, sin } = Math;

/** A turned part that goes all the way round, finer than the usual one. */
export const hoop = (profile: readonly CornerSpec[]): KitGeometry => turned(profile, exactSegments(80, 60));

export function addFrame(body: Assembly, fine: Assembly, detail: Detail): void {
  for (const s of SIDES) addHead(body, fine, s);
  for (const bearing of COLUMNS) addColumn(body, bearing);
  for (const y of GANGWAYS) addGangway(body, fine, y);
  addCrew(fine);
  addStacks(body);
  addTanks(body, detail);
}

/** The casting at either end of the core, the same part turned over; s = 1 is the upper one. */
function addHead(body: Assembly, fine: Assembly, s: number): void {
  const over = rotate(s < 0 ? PI : 0);
  const H = CORE_TOP;
  const casting = hoop([
    [0, H + 0.02],
    [1.7, H + 0.02],
    [1.92, H + 0.1, 0.03],
    [1.92, H + 0.3, 0.03],
    [1.66, H + 0.4],
    [1.5, H + 0.78, 0.05],
    [1.0, H + 1.02, 0.05],
    [0.66, H + 1.1],
    [0.66, H + 1.9],
    [0, H + 1.9],
  ]);
  body.add(casting, 'forged', over);
  const rim = hoop([
    [1.94, H + 0.13],
    [2.0, H + 0.13],
    [2.0, H + 0.27],
    [1.94, H + 0.27],
  ]);
  body.add(rim, 'machined', over);
  const seal = hoop([
    [1.3, H - 0.02],
    [1.66, H - 0.02],
    [1.66, H + 0.03],
    [1.3, H + 0.03],
  ]);
  body.add(seal, 'copper', over);
  around(24, (a) => {
    const rib = compose(turnY(a), translate(1.66, s * (H + 0.5), 0), rotate(0, 0, s * 0.35));
    body.add(box(0.1, 0.3, 0.06, 0.012), 'forged', rib);
    const bolt = stand([1.8 * cos(a), H + 0.335, 1.8 * sin(a)], [0.3 * cos(a), 1, 0.3 * sin(a)]);
    fine.add(stud(0.036), 'machined', compose(over, bolt));
  });
  const coolant = [
    [0.5, H + 1.5],
    [1.24, H + 1.5],
    [1.55, H + 1.1],
    [1.55, H + 0.4],
  ];
  around(
    8,
    (a, i) => {
      const path = coolant.map(([r, y]): Vec3 => [r * cos(a), s * y, r * sin(a)]);
      body.add(pipe(path, { r: 0.07, bend: 0.22, radial: 10, step: 0 }), i % 2 ? 'copper' : 'steel');
    },
    PI / 8,
  );
  const collar = turned(
    [
      [0.68, H + 1.3],
      [0.76, H + 1.3],
      [0.76, H + 1.66],
      [0.68, H + 1.66],
    ],
    36,
  );
  body.add(collar, 'copper', over);
  addHeadFrame(body, s);
}

/** Spokes from a head out to the frame, the ring they end in, and the buffers a sleeve lands on. */
function addHeadFrame(body: Assembly, s: number): void {
  const over = rotate(s < 0 ? PI : 0);
  const level = s * FRAME_TOP;
  for (const a of [...COLUMNS, 0, HALF_PI, PI, -HALF_PI]) {
    const [c, n] = [cos(a), sin(a)];
    addGirder(body, [0.62 * c, level, 0.62 * n], [(RAIL + 0.02) * c, level, (RAIL + 0.02) * n], {
      startDepth: 0.46,
      endDepth: 0.24,
      flange: 0.16,
      flangeThickness: 0.04,
      web: 0.05,
      bays: 5,
      side: [-n, 0, c],
    });
  }
  const ring = hoop([
    [RAIL - 0.16, FRAME_TOP - 0.15, 0.03],
    [RAIL + 0.2, FRAME_TOP - 0.15, 0.03],
    [RAIL + 0.2, FRAME_TOP + 0.15, 0.03],
    [RAIL - 0.16, FRAME_TOP + 0.15, 0.03],
  ]);
  body.add(ring, 'forged', over);
  const facing = hoop([
    [RAIL + 0.2, FRAME_TOP - 0.05],
    [RAIL + 0.24, FRAME_TOP - 0.05],
    [RAIL + 0.24, FRAME_TOP + 0.05],
    [RAIL + 0.2, FRAME_TOP + 0.05],
  ]);
  body.add(facing, 'machined', over);
  around(
    8,
    (a) => {
      const seat = compose(turnY(a), translate(RAIL - 0.3, s * (FRAME_TOP - 0.14), 0));
      body.add(box(0.2, 0.26, 0.3, 0.03), 'forged', seat);
      const buffer = turned(
        [
          [0, 0],
          [0.08, 0],
          [0.08, 0.22],
          [0, 0.22],
        ],
        12,
      );
      body.add(buffer, 'copper', compose(turnY(a), translate(RAIL - 0.34, s * (FRAME_TOP - 0.38) - 0.11, 0)));
    },
    PI / 8,
  );
}

/** A column with the two rams that the sleeves slide on, end to end beside it, and pipes on its back. */
function addColumn(body: Assembly, bearing: number): void {
  const [c, n] = [cos(bearing), sin(bearing)];
  const turn = turnY(bearing);
  const across = ramSide(bearing);
  addGirder(body, [RAIL * c, -FRAME_TOP, RAIL * n], [RAIL * c, FRAME_TOP, RAIL * n], {
    startDepth: 0.3,
    flange: 0.3,
    flangeThickness: 0.05,
    web: 0.06,
    bays: 16,
    side: [-n, 0, c],
    holes: 'square',
  });
  for (const s of SIDES) {
    const ram = rod([RAMS.r, s * 0.16, across * RAMS.z], [RAMS.r, s * (FRAME_TOP - 0.1), across * RAMS.z], 0.05, 14);
    body.add(ram, 'machined', turn);
    for (const y of [0.16, FRAME_TOP - 0.12]) {
      const bracket = compose(turn, translate(RAMS.r + 0.04, s * y, across * RAMS.z * 0.8));
      body.add(box(0.2, 0.12, 0.26, 0.02), 'forged', bracket);
    }
  }
  for (const z of [-0.09, 0.09]) {
    const path: Vec3[] = [
      [RAIL + 0.19, -FRAME_TOP, z],
      [RAIL + 0.19, FRAME_TOP, z],
    ];
    body.add(pipe(path, { r: 0.026, radial: 8, step: 0 }), z > 0 ? 'copper' : 'steel', turn);
  }
  for (let i = -4; i <= 4; i++) {
    body.add(box(0.05, 0.05, 0.28, 0.01), 'forged', compose(turn, translate(RAIL + 0.18, i * 0.8, 0)));
  }
}

const GANGWAYS = [-2.02, 2.02];

function addGangway(body: Assembly, fine: Assembly, y: number): void {
  const floor = hoop([
    [RAIL + 0.2, y - 0.03],
    [RAIL + 0.5, y - 0.03],
    [RAIL + 0.5, y + 0.01],
    [RAIL + 0.2, y + 0.01],
  ]);
  body.add(floor, 'deck');
  const edge = hoop([
    [RAIL + 0.49, y - 0.08],
    [RAIL + 0.53, y - 0.08],
    [RAIL + 0.53, y + 0.03],
    [RAIL + 0.49, y + 0.03],
  ]);
  body.add(edge, 'forged');
  fine.add(railing(arcPoints(RAIL + 0.49, 0, TAU, 40, y + 0.02), { h: 0.13, r: 0.0055, pitch: 0.24 }), 'steel');
  around(8, (a) => {
    const strut = rod(
      [(RAIL + 0.08) * cos(a), y - 0.36, (RAIL + 0.08) * sin(a)],
      [(RAIL + 0.46) * cos(a), y - 0.05, (RAIL + 0.46) * sin(a)],
      0.022,
      7,
    );
    body.add(strut, 'machined');
    body.add(box(0.02, 0.02, 0.2, 0.004), 'lamp', compose(turnY(a + 0.2), translate(RAIL + 0.535, y - 0.03, 0)));
  });
  // four consoles
  around(
    8,
    (a, i) => {
      if (i % 2) return;
      body.add(box(0.14, 0.26, 0.34, 0.02), 'forged', compose(turnY(a), translate(RAIL + 0.36, y + 0.14, 0)));
      body.add(box(0.012, 0.05, 0.2, 0.003), 'lamp', compose(turnY(a), translate(RAIL + 0.435, y + 0.18, 0)));
    },
    PI / 8,
  );
}

/** Bearing and gangway of the people on it. */
const CREW = [
  [-1.35, -2.02],
  [-1.22, -2.02],
  [-1.86, -2.02],
  [-2.3, -2.02],
  [-0.7, -2.02],
  [0.6, -2.02],
  [2.2, -2.02],
  [-1.7, 2.02],
  [-1.0, 2.02],
];

function addCrew(fine: Assembly): void {
  for (const [bearing, y] of CREW) {
    const at = compose(turnY(bearing), translate(RAIL + 0.4, y + 0.01, 0), rotate(0, -HALF_PI, 0));
    fine.add(person(PERSON), 'black', at);
  }
}

/** x, z, height and radius of the stacks on the upper head. */
const STACKS = [
  [0, 0, 1.5, 0.2],
  [0.36, 0.18, 0.95, 0.12],
  [-0.3, 0.26, 1.15, 0.09],
];

function addStacks(body: Assembly): void {
  for (const [x, z, height, r] of STACKS) {
    const stack = turned(
      [
        [r * 0.8, 0],
        [r, 0],
        [r, height * 0.72],
        [r * 1.22, height * 0.78],
        [r * 1.22, height * 0.97],
        [r, height],
        [r * 0.8, height],
      ],
      24,
    );
    body.add(stack, r > 0.15 ? 'forged' : 'steel', translate(x, FRAME_TOP + 0.12, z));
  }
  for (const y of [0.35, 0.75]) {
    const collar = turned(
      [
        [0.2, y],
        [0.25, y],
        [0.25, y + 0.05],
        [0.2, y + 0.05],
      ],
      24,
    );
    body.add(collar, 'copper', translate(0, FRAME_TOP + 0.12, 0));
  }
  body.add(rod([0, FRAME_TOP + 1.6, 0], [0, FRAME_TOP + 2.0, 0], 0.014, 6, 0.005), 'steel');
}

/** Four pale tanks round a mast below the lower head, each with its strap and its drain. */
function addTanks(body: Assembly, detail: Detail): void {
  around(
    4,
    (a) => {
      const middle = compose(turnY(a), translate(1.05, -FRAME_TOP - 0.8, 0));
      body.add(tank(0.36, 1.3, detail === 1 ? 28 : 18), 'ceramic', middle);
      for (const y of [-0.3, 0.3]) {
        const strap = turned(
          [
            [0.355, y - 0.035],
            [0.39, y - 0.035],
            [0.39, y + 0.035],
            [0.355, y + 0.035],
          ],
          28,
        );
        body.add(strap, 'forged', middle);
      }
      const drain = [
        [1.05, -FRAME_TOP - 1.4],
        [1.05, -FRAME_TOP - 1.6],
        [0.3, -FRAME_TOP - 1.6],
      ].map(([r, y]): Vec3 => [r * cos(a), y, r * sin(a)]);
      body.add(pipe(drain, { r: 0.045, bend: 0.14, radial: 8 }), 'copper');
      body.add(box(0.5, 0.1, 0.12, 0.015), 'forged', compose(turnY(a), translate(0.62, -FRAME_TOP - 0.6, 0)));
    },
    PI / 4,
  );
  body.add(truss([0, -FRAME_TOP, 0], [0, -FRAME_TOP - 2.1, 0], { w: 0.4, bays: 7, r: 0.024 }), 'steel');
  const foot = turned(
    [
      [0, -FRAME_TOP - 2.2],
      [0.34, -FRAME_TOP - 2.2],
      [0.42, -FRAME_TOP - 2.1],
      [0.42, -FRAME_TOP - 1.95],
      [0, -FRAME_TOP - 1.95],
    ],
    24,
  );
  body.add(foot, 'forged');
}
