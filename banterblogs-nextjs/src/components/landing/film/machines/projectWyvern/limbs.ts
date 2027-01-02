import {
  around,
  band,
  box,
  compose,
  filleted,
  grid,
  lathe,
  loft,
  outline,
  pipe,
  ring,
  rod,
  rotate,
  transformed,
  translate,
  turnY,
  type Assembly,
  type Detail,
  type GridPoint,
  type KitGeometry,
} from '../../kit';
import { BLADES, DUCT, REACH, SIDES } from './common';

// What moves on the craft, one of each: an arm with its duct, the hub and the
// blades that turn in it, a leg and the foot that slides in it.

const { PI, cos, sin } = Math;

/** Hinge at the origin, duct on +X. */
export function addArm(arm: Assembly, detail: Detail): void {
  addBeam(arm);
  addDuct(arm, detail);
  addMotor(arm);
}

function addBeam(arm: Assembly): void {
  const stations = [0.1, 0.42, 0.86].map((z, i) => ({
    z,
    r: 0.02,
    corners: [
      [-0.1 + i * 0.018, 0.075 - i * 0.012],
      [0.1 - i * 0.018, 0.075 - i * 0.012],
      [0.135 - i * 0.02, 0],
      [0.09 - i * 0.015, -0.085 + i * 0.012],
      [-0.09 + i * 0.015, -0.085 + i * 0.012],
      [-0.135 + i * 0.02, 0],
    ] as const,
  }));
  arm.add(transformed(loft(stations), rotate(0, PI / 2, 0)), 'skin');
  arm.add(box(0.24, 0.185, 0.3, 0.03), 'ceramic', translate(0.42, 0, 0));
  const pivot = filleted(
    [
      [0, -0.19],
      [0.1, -0.19],
      [0.12, -0.16],
      [0.12, 0.17],
      [0.1, 0.2],
      [0, 0.2],
    ],
    0.01,
  );
  arm.add(lathe(pivot, { seg: 24, support: 0 }), 'steel');
  const nut = filleted(
    [
      [0, 0.2],
      [0.05, 0.2],
      [0.05, 0.23],
      [0, 0.23],
    ],
    0.006,
  );
  arm.add(lathe(nut, { seg: 6, support: 0 }), 'copper');
  // the ram that unfolds it, and the motor's supply
  arm.add(rod([0.14, -0.13, 0.05], [0.44, -0.115, 0.05], 0.045, 10), 'graphite');
  arm.add(rod([0.44, -0.115, 0.05], [0.74, -0.1, 0.05], 0.024, 10), 'steel');
  const supply = pipe(
    [
      [0.1, 0.1, -0.05],
      [0.3, 0.12, -0.05],
      [0.62, 0.11, -0.05],
      [0.8, 0.02, -0.05],
    ],
    { r: 0.014, bend: 0.06, radial: 7, step: 0 },
  );
  arm.add(supply, 'copper');
}

/** A deep lip, a copper liner where the tips run, and pale armour on the outside. */
function addDuct(arm: Assembly, detail: Detail): void {
  const fullDetail = detail === 1;
  const centre = translate(REACH, 0, 0);
  const lip = outline(
    [
      [0, -0.2],
      [0.05, -0.215],
      [0.105, -0.13],
      [0.125, 0.04],
      [0.1, 0.13],
      [0.045, 0.17],
      [0.005, 0.12],
    ],
    { r: 0.022, seg: 2 },
  );
  arm.add(ring(lip, { radius: DUCT, seg: fullDetail ? 72 : 44 }), 'skin', centre);
  const seg = fullDetail ? 64 : 40;
  arm.add(band(DUCT - 0.01, 0.014, 0.12, { seg }), 'copper', compose(centre, translate(0, 0.03, 0)));
  arm.add(band(DUCT + 0.108, 0.014, 0.024, { seg }), 'seam', compose(centre, translate(0, -0.085, 0)));
  for (const a of [-1.15, 0.05, 1.25]) {
    const armour = outline(
      [
        [0, -0.055],
        [0.03, -0.055],
        [0.034, 0.05],
        [0.006, 0.095],
        [-0.02, 0.095],
      ],
      { r: 0.008, seg: 1 },
    );
    const third = { radius: DUCT + 0.112, a0: a - 0.5, a1: a + 0.5, seg: fullDetail ? 18 : 10 };
    arm.add(ring(armour, { ...third, bevel: 0.008, bseg: 1, support: 0 }), 'ceramic', centre);
  }
  const clamp = box(0.05, 0.13, 0.05, 0.01);
  around(8, (a) => arm.add(clamp, 'graphite', compose(centre, turnY(a), translate(DUCT + 0.12, -0.02, 0))), 0.65);
}

/** A finned motor in the middle of the duct, held by vanes that straighten the flow. */
function addMotor(arm: Assembly): void {
  const centre = translate(REACH, 0, 0);
  const motor = filleted(
    [
      [0, -0.26],
      [0.06, -0.25],
      [0.125, -0.13],
      [0.135, -0.02],
      [0.12, 0.02],
      [0, 0.02],
    ],
    0.02,
  );
  arm.add(lathe(motor, { seg: 28 }), 'graphite', centre);
  const fin = box(0.03, 0.11, 0.012, 0.003);
  around(12, (a) => arm.add(fin, 'steel', compose(centre, turnY(a), translate(0.142, -0.07, 0))));
  const vane = box(DUCT - 0.13, 0.1, 0.018, 0.006);
  const pitched = rotate(0.2);
  around(
    7,
    (a) => arm.add(vane, 'graphite', compose(centre, turnY(a), translate(DUCT / 2 + 0.06, -0.12, 0), pitched)),
    0.3,
  );
}

export function addHub(hub: Assembly): void {
  const spinner = filleted(
    [
      [0, 0.02],
      [0.11, 0.02],
      [0.11, 0.07],
      [0.07, 0.13],
      [0, 0.15],
    ],
    0.014,
  );
  hub.add(lathe(spinner, { seg: 24 }), 'copper');
  const grip = box(0.1, 0.035, 0.06, 0.008);
  around(BLADES, (a) => hub.add(grip, 'steel', compose(turnY(a), translate(0.12, 0.055, 0))));
}

/** A twisted blade along +X that tapers and sweeps back. */
function blade(): KitGeometry {
  const STATIONS = 7;
  const HALF_THICKNESS = 0.009;
  const rows = Array.from({ length: STATIONS }, (_, j) => {
    const k = j / (STATIONS - 1);
    const r = 0.13 + (DUCT - 0.155) * k;
    const twist = 0.72 - 0.46 * k;
    const chord = 0.105 * (1 - 0.3 * k) * (j ? 1 : 0.6);
    const sweep = -0.05 * k * k;
    // trailing edge, upper side, leading edge, lower side
    return [-1, 0, 1, 0].map((s, i): GridPoint => {
      const side = i === 3 ? -1 : i === 1 ? 1 : 0;
      const x = s * chord;
      const y = side * HALF_THICKNESS;
      return {
        p: [r, 0.055 + x * sin(twist) + y * cos(twist), sweep + x * cos(twist) - y * sin(twist)],
        n: [0.05, side * cos(twist) + s * sin(twist) * 0.6, -side * sin(twist) + s * cos(twist) * 0.6],
        edge: s ? 0.8 : 0,
      };
    });
  });
  return grid(rows, { closed: true });
}

export function addBlades(rotor: Assembly): void {
  const wing = blade();
  const tip = box(0.05, 0.02, 0.12, 0.004);
  around(BLADES, (a) => {
    rotor.add(wing, 'black', turnY(a));
    rotor.add(tip, 'copper', compose(turnY(a), translate(DUCT - 0.055, 0.058, -0.045), rotate(0.26)));
  });
}

/** The housing, hanging from the airframe. */
export function addLeg(leg: Assembly): void {
  const housing = filleted(
    [
      [0, -0.4],
      [0.055, -0.4],
      [0.055, -0.36],
      [0.072, -0.36],
      [0.072, -0.06],
      [0.09, -0.04],
      [0.09, 0.02],
      [0, 0.02],
    ],
    0.008,
  );
  leg.add(lathe(housing, { seg: 20, support: 0 }), 'graphite');
  leg.add(band(0.072, 0.012, 0.03, { seg: 20 }), 'copper', translate(0, -0.33, 0));
  leg.add(rod([0.05, -0.02, 0.075], [0.05, -0.34, 0.085], 0.014, 7), 'steel');
}

/** The rod and the pad it stands on, for a leg that is pushed right in. */
export function addFoot(foot: Assembly): void {
  foot.add(rod([0, -0.76, 0], [0, -0.2, 0], 0.04, 14), 'steel');
  const shoe = filleted(
    [
      [0, -0.84],
      [0.17, -0.84],
      [0.19, -0.82],
      [0.17, -0.795],
      [0.08, -0.77],
      [0.055, -0.72],
      [0, -0.72],
    ],
    0.008,
  );
  foot.add(lathe(shoe, { seg: 28, support: 0 }), 'graphite');
  foot.add(band(0.17, 0.018, 0.02, { seg: 28 }), 'copper', translate(0, -0.812, 0));
  for (const s of SIDES) foot.add(rod([s * 0.03, -0.76, 0.045], [s * 0.03, -0.56, 0.07], 0.011, 6), 'steel');
}
