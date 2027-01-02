import {
  Assembly,
  HALF_PI,
  Y_TO_Z,
  around,
  box,
  circle,
  compose,
  exactSegments,
  gear,
  outline,
  ring,
  rod,
  rotate,
  slab,
  stud,
  tank,
  translate,
  turnZ,
  turned,
  type CornerSpec,
  type Detail,
} from '../../kit';
import { ARM_RAM, HINGE, MODULES, SIDES } from './measures';

// The hub: an open ring, so that the sky shows through it, with a hinge for
// every arm and the tanks behind.

const { PI, cos, sin } = Math;

export function addHub(hub: Assembly, detail: Detail): void {
  addRing(hub, detail);
  addRingTrim(hub);
  around(MODULES, (a) => addHinge(hub, a));
  around(MODULES, (a) => addTank(hub, a));
  const backRing = turned(
    [
      [1.08, -0.86],
      [1.18, -0.86],
      [1.18, -0.8],
      [1.08, -0.8],
    ],
    exactSegments(80, 56),
  );
  hub.add(backRing, 'forged', Y_TO_Z);
  around(
    12,
    (a) => {
      const [x, y] = [1.13 * cos(a), 1.13 * sin(a)];
      hub.add(rod([x, y, -0.82], [x, y, -0.24], 0.022, 7), 'machined');
    },
    PI / 12,
  );
}

function addRing(hub: Assembly, detail: Detail): void {
  const seg = exactSegments(96, 64);
  const body = turned(
    [
      [1.0, -0.26, 0.03],
      [1.3, -0.26, 0.04],
      [1.36, -0.16, 0.03],
      [1.36, 0.12, 0.03],
      [1.26, 0.24, 0.03],
      [1.04, 0.24, 0.03],
      [0.96, 0.12, 0.03],
      [0.96, -0.16, 0.03],
    ],
    seg,
  );
  hub.add(body, 'forged', Y_TO_Z);
  const innerFacing = turned(
    [
      [1.05, 0.24],
      [1.1, 0.24],
      [1.1, 0.275],
      [1.05, 0.275],
    ],
    seg,
  );
  hub.add(innerFacing, 'machined', Y_TO_Z);
  const outerFacing = turned(
    [
      [1.2, 0.235],
      [1.24, 0.235],
      [1.24, 0.26],
      [1.2, 0.26],
    ],
    seg,
  );
  hub.add(outerFacing, 'machined', Y_TO_Z);
  const glow = turned(
    [
      [0.945, -0.05],
      [0.962, -0.05],
      [0.962, -0.015],
      [0.945, -0.015],
    ],
    detail === 1 ? 96 : 56,
    0.003,
  );
  hub.add(glow, 'seam', Y_TO_Z);
  const teeth = gear(80, 0.955, 1.0, { r: 0.004 });
  hub.add(slab(teeth, 0.09, 0.006, { holes: [circle(0.9, 72)] }), 'machined', translate(0, 0, 0.06));
}

/** Bolts all round, and pale tiles in pairs on the rim. */
function addRingTrim(hub: Assembly): void {
  const BOLTS = 24;
  around(
    BOLTS,
    (a, i) => {
      hub.add(stud(0.026), 'machined', compose(turnZ(a), translate(1.15, 0, 0.243)));
      if (i % 4 !== 1 && i % 4 !== 2) return;
      const section = outline(
        [
          [0, 0],
          [0.02, 0],
          [0.02, 0.2],
          [0, 0.2],
        ],
        { r: 0.006, seg: 1 },
      );
      const tile = ring(section, { radius: 1.355, a0: -0.1, a1: 0.1, seg: 3, bevel: 0.006, bseg: 1, support: 0 });
      hub.add(tile, 'ceramic', compose(turnZ(a), translate(0, 0, -0.12), Y_TO_Z));
    },
    PI / BOLTS,
  );
}

/** Three lugs and a pin for an arm, and the bracket its ram stands on. */
function addHinge(hub: Assembly, bearing: number): void {
  const at = (x: number, y: number, z: number) => compose(turnZ(bearing - HALF_PI), translate(x, y, z));
  const lug: CornerSpec[] = [
    [-0.2, 0, 0.01],
    [0.2, 0, 0.01],
    [0.12, 0.26, 0.1],
    [-0.12, 0.26, 0.1],
  ];
  for (const s of [-1, 0, 1]) {
    const across = compose(at(s * 0.3 - 0.0275, HINGE - 0.17, -0.02), rotate(0, HALF_PI, 0));
    hub.add(slab(outline(lug, { seg: 3 }), 0.055, 0.01), 'forged', across);
  }
  hub.add(rod([-0.38, HINGE, -0.02], [0.38, HINGE, -0.02], 0.052, 14), 'machined', at(0, 0, 0));
  hub.add(box(0.2, 0.3, 0.44, 0.03), 'forged', at(0, 1.14, -0.4));
  for (const s of SIDES) {
    hub.add(box(0.045, 0.2, 0.2, 0.012), 'forged', at(s * 0.1, ARM_RAM.hub[1], ARM_RAM.hub[2]));
  }
  hub.add(box(0.11, 0.022, 0.012, 0.003), 'lamp', at(0, 1.165, 0.262));
}

function addTank(hub: Assembly, bearing: number): void {
  const turn = turnZ(bearing);
  hub.add(tank(0.13, 0.52, 20), 'ceramic', compose(turn, translate(1.16, 0, -0.5)));
  for (const z of [-0.62, -0.38]) {
    const strap = turned(
      [
        [0.128, -0.018],
        [0.146, -0.018],
        [0.146, 0.018],
        [0.128, 0.018],
      ],
      20,
    );
    hub.add(strap, 'forged', compose(turn, translate(1.16, 0, z), Y_TO_Z));
  }
  hub.add(box(0.1, 0.34, 0.06, 0.012), 'forged', compose(turn, translate(1.06, 0, -0.38)));
}
