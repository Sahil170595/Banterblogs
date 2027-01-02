import {
  Assembly,
  HALF_PI,
  Y_TO_X,
  Y_TO_Z,
  addGirder,
  around,
  box,
  circle,
  compose,
  exactSegments,
  filleted,
  lathe,
  outline,
  person,
  pipe,
  railing,
  rod,
  rotate,
  slab,
  stand,
  stud,
  tank,
  translate,
  turned,
  type CornerSpec,
  type Vec3,
} from '../../kit';
import { ARM_RAM, HINGE, HULL, HULL_HALF, PERSON, SIDES, THRUSTERS, WHEEL } from './measures';

// One of the six modules: a pressure hull that lies along the ring, a radiator
// saddle on its outer side, and the arm that holds it. Three outfits tell the
// modules apart.

const { abs } = Math;

/** The hinge in the module's frame. */
const FOOT = HINGE - WHEEL;

export function addModule(module: Assembly, fine: Assembly): void {
  addHull(module, fine);
  addSaddle(module);
  addThrusters(module);
  addTrim(fine);
  addArm(module);
}

/** On the hull: turned by `angle` about its length, 0 facing the camera, and on towards -y. */
const onHull = (angle: number) => compose(rotate(angle), translate(0, 0, HULL));

function addHull(module: Assembly, fine: Assembly): void {
  const seg = exactSegments(40, 26);
  const hull = turned(
    [
      [0, -HULL_HALF, 0.03],
      [0.3, -HULL_HALF, 0.03],
      [HULL, -HULL_HALF + 0.13, 0.05],
      [HULL, HULL_HALF - 0.13, 0.05],
      [0.3, HULL_HALF, 0.03],
      [0, HULL_HALF, 0.03],
    ],
    seg,
  );
  module.add(hull, 'forged', Y_TO_X);
  for (const x of [-0.36, -0.12, 0.12, 0.36]) {
    const hoop = turned(
      [
        [HULL - 0.01, x - 0.022],
        [HULL + 0.03, x - 0.022],
        [HULL + 0.03, x + 0.022],
        [HULL - 0.01, x + 0.022],
      ],
      seg,
    );
    module.add(hoop, abs(x) > 0.2 ? 'machined' : 'forged', Y_TO_X);
  }
  for (const s of SIDES) {
    const port = turned(
      [
        [0.24, s * 0.525 - 0.025],
        [0.33, s * 0.525 - 0.025],
        [0.33, s * 0.525 + 0.025],
        [0.24, s * 0.525 + 0.025],
      ],
      28,
    );
    module.add(port, 'machined', Y_TO_X);
    around(10, (a) => {
      const bolt = compose(translate(s * 0.415, 0, 0), rotate(a), stand([0, 0.36, 0], [s * 0.7, 0.7, 0]));
      fine.add(stud(0.016), 'machined', bolt);
    });
  }
  // windows, white tiles above and below them, and rails along the hull
  for (const x of [-0.24, 0, 0.24]) {
    module.add(box(0.2, 0.17, 0.05, 0.012), 'forged', compose(onHull(0.05), translate(x, 0, 0.005)));
    module.add(box(0.14, 0.035, 0.014, 0.003), 'lamp', compose(onHull(0.05), translate(x, 0.02, 0.032)));
  }
  for (const a of [-0.62, 0.66]) {
    for (const x of [-0.24, 0.24]) {
      module.add(box(0.2, 0.2, 0.035, 0.012), 'ceramic', compose(onHull(a), translate(x, 0, 0.004)));
    }
  }
  for (const a of [-1.1, 1.15, 2.4, 3.6]) {
    module.add(box(0.86, 0.05, 0.05, 0.01), 'forged', compose(onHull(a), translate(0, 0, 0.02)));
  }
  for (const s of SIDES) {
    const line: Vec3[] = [
      [-0.42, 0.18 * s + 0.02, 0.4],
      [-0.3, 0.2 * s + 0.02, 0.44],
      [0.3, 0.2 * s + 0.02, 0.44],
      [0.42, 0.18 * s + 0.02, 0.4],
    ];
    module.add(pipe(line, { r: 0.014, bend: 0.05, radial: 6, step: 0 }), 'copper');
  }
}

/** Two thrusters low on its flanks, for the way here: a casing in a bracket, and a bell. */
function addThrusters(module: Assembly): void {
  for (const [x, y, z] of THRUSTERS) {
    const casing = turned(
      [
        [0, 0.14],
        [0.06, 0.14, 0.01],
        [0.075, 0.2, 0.01],
        [0.075, 0.42, 0.02],
        [0.04, 0.48, 0.01],
        [0, 0.48],
      ],
      18,
    );
    module.add(casing, 'machined', compose(translate(x, y, z), Y_TO_X));
    const bell = lathe(
      filleted(
        [
          [0.04, 0.16],
          [0.05, 0.16],
          [0.085, 0],
          [0.075, 0],
        ],
        0.002,
      ),
      { seg: 20, closed: true, support: 0 },
    );
    module.add(bell, 'black', compose(translate(x, y, z), Y_TO_X));
    module.add(box(0.1, 0.09, 0.16, 0.012), 'forged', translate(x + 0.32, y, z * 0.82));
  }
}

/** A radiator of standing fins between two end frames, with its feed pipes. */
function addSaddle(module: Assembly): void {
  module.add(box(0.84, 0.09, 0.5, 0.02), 'forged', translate(0, 0.43, 0));
  const endFrame: CornerSpec[] = [
    [-0.24, 0, 0.02],
    [0.24, 0, 0.02],
    [0.17, 0.4, 0.05],
    [-0.17, 0.4, 0.05],
  ];
  for (const x of [-0.4, 0.4]) {
    const frame = slab(outline(endFrame, { seg: 2 }), 0.035, 0.008, { holes: [circle(0.075, 14, 0, 0.17)] });
    module.add(frame, 'forged', compose(translate(x - 0.0175, 0.46, 0), rotate(0, HALF_PI, 0)));
  }
  for (let i = 0; i < 13; i++) {
    module.add(box(0.012, 0.32, 0.36, 0.003), 'steel', translate(-0.336 + i * 0.056, 0.65, 0));
  }
  for (const z of [-0.12, 0.12]) module.add(rod([-0.44, 0.82, z], [0.44, 0.82, z], 0.022, 8), 'copper');
}

/** What gives the module its size: a handrail, somebody at it, and four thrusters. */
function addTrim(fine: Assembly): void {
  const rail: Vec3[] = [
    [-0.4, 0.475, 0.25],
    [0.4, 0.475, 0.25],
  ];
  fine.add(railing(rail, { h: 0.075, r: 0.004, pitch: 0.1 }), 'steel');
  fine.add(person(PERSON), 'black', translate(-0.2, 0.475, 0.215));
  for (const x of [-0.42, 0.42]) {
    for (const y of [1, -1]) {
      const nozzle = lathe(
        filleted(
          [
            [0.012, 0],
            [0.036, 0.06],
            [0.03, 0.06],
            [0.006, 0.01],
          ],
          0.003,
        ),
        { seg: 10, closed: true, support: 0, fseg: 2 },
      );
      fine.add(nozzle, 'black', compose(stand([x, y * 0.3, 0.33], [0, y, 1]), Y_TO_Z));
    }
  }
}

/** A fork of two tapered girders down to the hinge pin, tied by a cross brace. */
function addArm(module: Assembly): void {
  for (const s of SIDES) {
    addGirder(module, [s * 0.2, FOOT, -0.02], [s * 0.26, -HULL + 0.1, -0.02], {
      startDepth: 0.16,
      endDepth: 0.34,
      flange: 0.09,
      flangeThickness: 0.03,
      web: 0.035,
      bays: 4,
      side: [1, 0, 0],
    });
    const eye = turned(
      [
        [0, -0.06],
        [0.13, -0.06, 0.02],
        [0.13, 0.06, 0.02],
        [0, 0.06],
      ],
      20,
    );
    module.add(eye, 'forged', compose(translate(s * 0.2, FOOT, -0.02), Y_TO_X));
  }
  for (const y of [FOOT + 0.3, FOOT + 0.72]) {
    module.add(rod([-0.2, y, -0.02], [0.24, y + 0.3, -0.02], 0.022, 7), 'machined');
  }
  module.add(box(0.34, 0.09, 0.1, 0.02), 'machined', translate(0, FOOT + ARM_RAM.arm[0], ARM_RAM.arm[1] + 0.02));
  const cable: Vec3[] = [
    [0.16, FOOT + 0.1, 0.08],
    [0.18, FOOT + 0.6, 0.08],
    [0.2, -HULL, 0.12],
  ];
  module.add(pipe(cable, { r: 0.02, radial: 7, soft: true }), 'copper');
}

export function addDishOutfit(assembly: Assembly): void {
  const pedestal = turned(
    [
      [0, 0],
      [0.09, 0],
      [0.07, 0.12],
      [0.035, 0.16],
      [0.035, 0.3],
      [0, 0.3],
    ],
    16,
  );
  assembly.add(pedestal, 'forged', translate(0, 0.86, 0));
  const dish = lathe(
    filleted(
      [
        [0.02, 0],
        [0.16, 0.035],
        [0.3, 0.12],
        [0.31, 0.125],
        [0.17, 0.02],
        [0.02, -0.02],
      ],
      0.004,
    ),
    { seg: 28, closed: true, support: 0 },
  );
  const aimed = compose(translate(0, 1.14, 0), rotate(0.7, 0, 0.25));
  assembly.add(dish, 'ceramic', aimed);
  assembly.add(rod([0, 0, 0], [0, 0.22, 0], 0.01, 6), 'forged', aimed);
}

export function addTankOutfit(assembly: Assembly): void {
  for (const x of [-0.2, 0.2]) {
    assembly.add(tank(0.14, 0.5, 20), 'ceramic', translate(x, 0.99, 0));
    for (const z of [-0.14, 0.14]) {
      const strap = turned(
        [
          [0.138, -0.02],
          [0.155, -0.02],
          [0.155, 0.02],
          [0.138, 0.02],
        ],
        20,
      );
      assembly.add(strap, 'forged', compose(translate(x, 0.99, z), Y_TO_Z));
    }
  }
  assembly.add(box(0.7, 0.03, 0.34, 0.008), 'forged', translate(0, 0.86, 0));
  const crossPipe: Vec3[] = [
    [-0.2, 0.99, 0.27],
    [-0.2, 0.99, 0.33],
    [0.2, 0.99, 0.33],
    [0.2, 0.99, 0.27],
  ];
  assembly.add(pipe(crossPipe, { r: 0.018, bend: 0.05, radial: 6 }), 'forged');
}

export function addMastOutfit(assembly: Assembly): void {
  assembly.add(box(0.5, 0.12, 0.3, 0.02), 'forged', translate(0, 0.9, 0));
  const masts = [
    [-0.16, 0.62],
    [0.05, 0.4],
    [0.17, 0.5],
  ];
  for (const [x, height] of masts) {
    assembly.add(rod([x, 0.94, 0], [x, 0.94 + height, 0], 0.012, 6, 0.005), 'forged');
    assembly.add(box(0.05, 0.03, 0.05, 0.006), 'forged', translate(x, 0.94 + height * 0.6, 0));
  }
}
