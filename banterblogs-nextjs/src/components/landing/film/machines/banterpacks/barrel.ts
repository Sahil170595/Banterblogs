import type { MaterialKey } from '../../materials/keys';
import {
  Assembly,
  TAU,
  Y_TO_Z,
  around,
  band,
  box,
  compose,
  exactSegments,
  person,
  pipe,
  rod,
  rotate,
  stand,
  stud,
  translate,
  turnZ,
  turned,
  type Detail,
  type KitGeometry,
  type Vec3,
} from '../../kit';
import { MOUTH, PERSON, SIDES } from './measures';

// The barrel that runs back from the ring towards the hole. Outside: a shell,
// four frames and pipes. Inside: frames that stand proud, panels between them,
// and a dashed line of light on the back of every other frame.

const { PI, cos, sin } = Math;

/** Bearing round the barrel, radius and material of the pipes along its shell. */
const SHELL_PIPES: readonly (readonly [bearing: number, r: number, material: MaterialKey])[] = [
  [0.9, 0.05, 'copper'],
  [1.02, 0.035, 'steel'],
  [1.12, 0.05, 'copper'],
  [2.1, 0.06, 'steel'],
  [2.24, 0.04, 'copper'],
  [-0.5, 0.05, 'steel'],
  [3.7, 0.05, 'copper'],
];

export function addShell(body: Assembly, fine: Assembly): void {
  const shell = turned(
    [
      [1.74, -1.0],
      [2.02, -1.12],
      [2.02, MOUTH + 0.2],
      [1.9, MOUTH],
      [1.66, MOUTH],
    ],
    exactSegments(80, 56),
  );
  body.add(shell, 'hull', Y_TO_Z);
  for (const z of [-1.5, -2.3, -3.1, -3.9]) {
    const frame = turned(
      [
        [2.0, z - 0.09],
        [2.2, z - 0.07],
        [2.2, z + 0.07],
        [2.0, z + 0.09],
      ],
      exactSegments(72, 48),
    );
    body.add(frame, 'forged', Y_TO_Z);
    around(12, (a) => fine.add(stud(0.026), 'machined', compose(turnZ(a), stand([2.2, 0, z], [1, 0, 0]))), 0.13);
  }
  const pipePath = [
    [2.0, -1.2],
    [2.29, -1.32],
    [2.29, MOUTH + 0.4],
    [1.95, MOUTH + 0.15],
  ];
  for (const [bearing, r, material] of SHELL_PIPES) {
    const path = pipePath.map(([q, z]): Vec3 => [q * cos(bearing), q * sin(bearing), z]);
    body.add(pipe(path, { r, bend: 0.12, radial: 8, step: 0 }), material);
  }
  const mouth = turned(
    [
      [1.46, MOUTH + 0.04],
      [1.46, MOUTH - 0.16],
      [1.9, MOUTH - 0.16, 0.03],
      [2.04, MOUTH - 0.02, 0.03],
      [2.04, MOUTH + 0.24],
      [1.6, MOUTH + 0.24],
    ],
    exactSegments(96, 64),
  );
  body.add(mouth, 'forged', Y_TO_Z);
}

const FRAMES = [0.5, -0.2, -0.9, -1.6, -2.3, -3.0, -3.7, -4.4];
/** From a frame to the middle of the panels behind it. */
const HALF_BAY = 0.35;
/** Panels round the barrel, and those that are left out so that the pipes behind them show. */
const CELLS = 16;
const CELL = TAU / CELLS;
const OPEN_CELLS = [2, 5, 8, 15];
/** The kinds of panel, in the order they repeat. */
const PANELS = ['tile', 'ribbed', 'instrument', 'tile', 'ribbed'] as const;

/** Offset from the middle of an open cell (radians), radius and material of the pipes in it. */
const CELL_PIPES: readonly (readonly [offset: number, r: number, material: MaterialKey])[] = [
  [-0.1, 0.036, 'copper'],
  [-0.02, 0.028, 'steel'],
  [0.045, 0.028, 'copper'],
  [0.11, 0.022, 'black'],
];

/** A piece of a hoop, `half` radians to either side of +X. */
const hoopPiece = (radius: number, thick: number, wide: number, half: number, seg = 3): KitGeometry =>
  band(radius, thick, wide, { a0: -half, a1: half, seg });

/** Below the roadway nothing is lined. `clearance`: how much of the barrel's height that leaves out. */
const underRoad = (angle: number, clearance: number) => sin(angle) < clearance - 1;

export function addLining(lining: Assembly, fine: Assembly, detail: Detail): void {
  const sleeve = turned(
    [
      [1.64, MOUTH + 0.1],
      [1.7, MOUTH + 0.1],
      [1.7, 0.6],
      [1.64, 0.6],
    ],
    exactSegments(72, 48),
  );
  lining.add(sleeve, 'forged', Y_TO_Z);
  FRAMES.forEach((z, bay) => {
    addFrame(lining, fine, z, bay, detail);
    if (bay < FRAMES.length - 1) addPanels(lining, z - HALF_BAY, bay);
  });
  for (const cell of OPEN_CELLS) {
    for (const [offset, r, material] of CELL_PIPES) {
      const a = (cell + 0.5) * CELL + offset;
      const path = [0.45, -4.35].map((z): Vec3 => [1.585 * cos(a), 1.585 * sin(a), z]);
      lining.add(pipe(path, { r, radial: 8, step: 0 }), material);
    }
  }
}

function addFrame(lining: Assembly, fine: Assembly, z: number, bay: number, detail: Detail): void {
  // the camera comes within arm's length of the first frame and of the last two
  const near = bay === 0 || bay > 5;
  const frame = turned(
    [
      [1.5, z - 0.05],
      [1.5, z + 0.05],
      [1.56, z + 0.07],
      [1.64, z + 0.07],
      [1.64, z - 0.07],
      [1.56, z - 0.07],
    ],
    near ? exactSegments(96) : exactSegments(96, 64),
  );
  lining.add(frame, bay % 3 === 2 ? 'copper' : 'forged', Y_TO_Z);
  for (let i = 0; i < CELLS; i++) {
    const a = i * CELL;
    if (underRoad(a, 0.35)) continue;
    lining.add(box(0.13, 0.2, 0.17, 0.022), 'forged', compose(turnZ(a), translate(1.535, 0, z)));
    for (const y of detail === 1 ? [-0.05, 0.05] : [-0.05]) {
      fine.add(stud(0.018), 'machined', compose(turnZ(a), translate(1.51, y, z + 0.085)));
    }
    if (bay % 2 === 0 && i % 2 === 0) {
      const dash = compose(translate(0, 0, z + 0.058), turnZ(a + CELL / 2), Y_TO_Z);
      lining.add(hoopPiece(1.503, 0.014, 0.016, 0.1), 'lamp', dash);
    }
  }
}

/** Ceramic tiles, ribbed plates and instrument panels between two frames, in an order that shifts from bay to bay. */
function addPanels(lining: Assembly, middle: number, bay: number): void {
  const half = CELL / 2 - 0.022;
  for (let i = 0; i < CELLS; i++) {
    const a = (i + 0.5) * CELL;
    const at = (z: number) => compose(translate(0, 0, middle + z), turnZ(a), Y_TO_Z);
    const shift = i === 3 || i === 4 ? 0 : i % 2 ? 1 : 2;
    const kind = PANELS[(bay + shift) % PANELS.length];
    if (underRoad(a, 0.2) || OPEN_CELLS.includes(i)) continue;
    if (kind === 'tile') {
      for (const e of SIDES) lining.add(hoopPiece(1.555, 0.05, 0.235, half), 'ceramic', at(e * 0.125));
    } else if (kind === 'instrument') lining.add(hoopPiece(1.56, 0.06, 0.5, half), 'dark', at(0));
    else {
      lining.add(hoopPiece(1.575, 0.05, 0.5, half), 'forged', at(0));
      for (const e of [-0.12, 0, 0.12]) {
        lining.add(box(0.05, 0.03, 0.44, 0.008), 'forged', compose(turnZ(a + e), translate(1.55, 0, middle)));
      }
    }
  }
}

/** Distance along the gallery from its middle, distance from the axis, and height, of the people who listen in it. */
const LISTENERS = [
  [-0.52, 1.3, 0.022],
  [-0.34, 1.46, 0.152],
  [0.3, 1.3, 0.022],
  [0.46, 1.46, 0.152],
  [0.56, 1.3, 0.022],
];

/** The debate chamber: two galleries that face each other across the roadway, each with a rostrum and a speaker. */
export function addGalleries(body: Assembly, fine: Assembly): void {
  const FLOOR = -0.42;
  const MIDDLE = -2.95;
  const LENGTH = 1.36;
  for (const s of SIDES) {
    const facing = rotate(0, (-s * PI) / 2, 0);
    for (const [x, width, up] of [
      [1.36, 0.36, 0],
      [1.46, 0.2, 0.13],
    ]) {
      body.add(box(width, 0.045, LENGTH, 0.01), 'deck', translate(s * x, FLOOR + up, MIDDLE));
    }
    body.add(box(0.035, 0.13, LENGTH, 0.01), 'forged', translate(s * 1.18, FLOOR + 0.06, MIDDLE));
    body.add(box(0.02, 0.012, LENGTH - 0.1, 0.003), 'lamp', translate(s * 1.166, FLOOR + 0.02, MIDDLE));
    body.add(box(0.05, 0.02, LENGTH, 0.006), 'machined', translate(s * 1.18, FLOOR + 0.135, MIDDLE));
    for (const e of [-0.5, 0, 0.5]) {
      const strut = rod([s * 1.2, FLOOR - 0.02, MIDDLE + e], [s * 1.44, FLOOR - 0.3, MIDDLE + e], 0.022, 7);
      body.add(strut, 'machined');
    }
    const rostrum = turned(
      [
        [0, FLOOR - 0.05],
        [0.13, FLOOR - 0.05],
        [0.17, FLOOR],
        [0.17, FLOOR + 0.12],
        [0.15, FLOOR + 0.12],
        [0.15, FLOOR + 0.03],
        [0, FLOOR + 0.03],
      ],
      24,
    );
    body.add(rostrum, 'copper', translate(s * 1.1, 0, MIDDLE));
    const canopy = compose(translate(0, 0, MIDDLE), turnZ(s > 0 ? 0.42 : PI - 0.42), Y_TO_Z);
    body.add(hoopPiece(1.3, 0.03, 0.9, 0.2, 5), 'ceramic', canopy);
    fine.add(person(PERSON), 'black', compose(translate(s * 1.1, FLOOR + 0.03, MIDDLE), facing));
    for (const [along, x, up] of LISTENERS) {
      fine.add(person(PERSON), 'black', compose(translate(s * x, FLOOR + up, MIDDLE + along), facing));
    }
  }
}
