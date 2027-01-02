import * as THREE from 'three';
import {
  CITY_MATERIALS,
  Machine,
  TAU,
  addTower,
  assemblies,
  band,
  box,
  city,
  compose,
  ease,
  figure,
  filleted,
  lathe,
  lerp,
  railing,
  rod,
  rotate,
  scale,
  span,
  stand,
  translate,
  truss,
  turnY,
  turnZ,
  type Assembly,
  type BuildContext,
  type KitGeometry,
  type Parts,
  type Rig,
  type Vec2,
  type Vec3,
} from '../kit';
import type { MaterialKey } from '../materials/keys';
import { ENVIRONMENT, type MachineMaterials } from '../materials/machineMaterials';
import { FOCAL_LENGTH, HINGE, PIVOT, YOKE, addHead, addMount, addPetal } from './echo/dishParts';
import { addMastTop } from './echo/mastTop';

// Echo: a mast with five dishes on jointed arms, one for each channel. The arms
// swing out, the dishes open petal by petal and turn to their targets.

const { PI, asin, atan2, min, sin } = Math;

export interface Dish {
  /** where its arm leaves the mast: height, and bearing round it in radians (0 is right, more is towards the viewer) */
  y: number;
  bearing: number;
  arm: number;
  radius: number;
  /** where the open dish points */
  look: Vec3;
}

/** One for each channel. The gateway act draws a call from every one of them. */
export const DISHES: readonly Dish[] = [
  { y: 2.0, bearing: 2.86, arm: 1.75, radius: 1.22, look: [-0.5, 0.36, 0.75] },
  { y: 1.2, bearing: -0.1, arm: 1.72, radius: 1.2, look: [0.5, 0.45, -0.74] },
  { y: 0.1, bearing: 2.55, arm: 1.75, radius: 1.04, look: [-0.95, 0.12, 0.36] },
  { y: -0.95, bearing: 0.55, arm: 1.5, radius: 0.88, look: [0.42, 0.2, 0.9] },
  { y: -1.85, bearing: 2.75, arm: 1.6, radius: 0.8, look: [-0.35, 0.05, 0.95] },
];
const PETALS = 16;
/**
 * The lattice of a radio mast is painted, off-white. Bare steel only shows what it mirrors, which here is the galaxy
 * behind it: the mast was as brown and as grainy as the clouds, and lost in them.
 */
const PAINTED = { color: 0xc4bbad, metalness: 0.15, roughness: 0.5, wear: 0, dirt: 0.5, brush: 0.4, roughVar: 0.2, tone: 0.2 };
/** How much of the sky all of it mirrors in its own act: little, so that its dark side is dark against the lit one. */
const MIRRORED = 0.5;
/** Where an arm is hinged, off the mast's axis, and how far below it the foot of its jack stands. */
const ROOT = 0.4;
const JACK = 0.62;

/** An arm, one unit long: a box truss that carries a waveguide and its cables. */
function addArm(arm: Assembly): void {
  arm.add(truss([0.08, 0, 0], [0.96, 0, 0], { w: 0.17, bays: 7, r: 0.013 }), 'steel');
  arm.add(box(0.86, 0.045, 0.03, 0.005), 'copper', translate(0.52, 0.03, 0.05));
  for (const [y, z, r] of [
    [0.05, -0.02, 0.015],
    [0.052, -0.05, 0.011],
    [-0.05, 0.03, 0.013],
  ]) {
    arm.add(rod([0.02, y, z], [0.98, y, z], r, 6), 'black');
  }
  for (let i = 0; i < 6; i++) arm.add(box(0.022, 0.13, 0.15, 0.006), 'dark', translate(0.16 + i * 0.145, 0, 0));
  for (const z of [-0.12, 0.12]) arm.add(box(0.2, 0.15, 0.035, 0.01), 'hull', translate(0.05, 0, z));
  arm.add(rod([0.0, 0, -0.17], [0.0, 0, 0.17], 0.04, 12), 'copper');
  arm.add(box(0.13, 0.24, 0.25, 0.02), 'hull', translate(0.98, 0.0, 0));
  const seat: Vec2[] = [
    [0, 0],
    [0.12, 0],
    [0.12, 0.05],
    [0.1, 0.07],
    [0, 0.07],
  ];
  arm.add(lathe(filleted(seat, 0.006), { seg: 24 }), 'dark', translate(1.0, 0.11, 0));
}

/** The jack that pushes an arm out, one unit long. */
function addJack(jack: Assembly): void {
  jack.add(rod([0, 0, 0], [0.56, 0, 0], 0.036, 12), 'dark');
  jack.add(rod([0.5, 0, 0], [1, 0, 0], 0.02, 10), 'steel');
  jack.add(band(0.034, 0.012, 0.04, { seg: 16 }), 'copper', compose(translate(0.55, 0, 0), rotate(0, 0, PI / 2)));
  for (const x of [0, 1]) jack.add(box(0.07, 0.07, 0.06, 0.012), 'hull', translate(x, 0, 0));
}

/** The pipes and cables that run the length of the mast: x, z, radius. */
const RISERS: readonly (readonly [number, number, number, MaterialKey])[] = [
  [0.2, 0.2, 0.024, 'copper'],
  [0.14, 0.24, 0.018, 'black'],
  [0.09, 0.24, 0.018, 'black'],
  [-0.2, 0.2, 0.024, 'copper'],
  [-0.14, 0.23, 0.016, 'black'],
  [-0.23, -0.12, 0.022, 'black'],
  [0.23, -0.1, 0.022, 'black'],
];

/** The mast: a lattice round a pressure tube, risers, a cable tray and a ladder. */
function addMast(body: Assembly, fine: Assembly): void {
  body.add(truss([0, -3.4, 0], [0, 3.35, 0], { w: 0.56, bays: 18, r: 0.022 }), 'steel');
  body.add(rod([0, -3.5, 0], [0, 3.5, 0], 0.12, 14), 'dark');
  for (let i = 0; i < 24; i++) {
    body.add(band(0.118, 0.018, 0.03, { seg: 16 }), i % 4 ? 'dark' : 'copper', translate(0, -3.2 + i * 0.28, 0));
  }
  for (const [x, z, r, material] of RISERS) body.add(rod([x, -3.35, z], [x, 3.35, z], r, 7), material);
  for (let i = 0; i < 30; i++) {
    fine.add(box(0.56, 0.016, 0.03, 0.003), 'steel', translate(0, -3.2 + i * 0.22, 0.262));
  }
  for (const x of [-0.05, 0.05]) fine.add(rod([x, -3.3, 0.3], [x, 3.2, 0.3], 0.007, 5), 'steel');
  for (let i = 0; i < 90; i++) {
    fine.add(rod([-0.05, -3.28 + i * 0.072, 0.3], [0.05, -3.28 + i * 0.072, 0.3], 0.004, 4), 'steel');
  }
}

/** The room at the root of arm `index`, with its balcony and someone on it. */
function addRoom(body: Assembly, fine: Assembly, { y, bearing }: Dish, index: number, someone: KitGeometry): void {
  body.add(box(0.7, 0.3, 0.7, 0.03), 'hull', translate(0, y, 0));
  body.add(box(0.94, 0.05, 0.94, 0.012), 'dark', translate(0, y - 0.19, 0));
  body.add(box(0.6, 0.05, 0.6, 0.012), 'copper', translate(0, y + 0.17, 0));
  const floor = y - 0.165;
  const balcony: Vec3[] = [
    [-0.46, floor, -0.46],
    [0.46, floor, -0.46],
    [0.46, floor, 0.46],
    [-0.46, floor, 0.46],
  ];
  fine.add(railing(balcony, { h: 0.11, r: 0.0045, pitch: 0.115, closed: true }), 'steel');
  for (const [x, z] of [
    [0, 1],
    [1, 0],
    [-1, 0],
  ]) {
    body.add(
      city(0.56, 0.22, { seed: 30 + index * 3 + x, min: 0.07, depth: 0.045 }),
      'dark',
      stand([x * 0.35, y, z * 0.35], [x, 0, z]),
      CITY_MATERIALS,
    );
  }
  const towardsArm = (height: number, out: number) =>
    compose(translate(0, height, 0), turnY(bearing), translate(out, 0, 0));
  body.add(box(0.26, 0.24, 0.3, 0.02), 'dark', towardsArm(y, 0.36));
  body.add(box(0.2, 0.12, 0.2, 0.02), 'hull', towardsArm(y - JACK, 0.3));
  body.add(band(0.4, 0.03, 0.05, { seg: 32 }), 'steel', translate(0, y - JACK, 0));
  body.add(band(0.43, 0.02, 0.02, { seg: 32 }), 'copper', translate(0, y - JACK, 0));
  fine.add(someone, 'black', translate(index % 2 ? 0.4 : -0.38, floor, 0.38));
}

/** The foot, where power and people come in. */
function addFoot(body: Assembly): void {
  addTower(body, 0, 0, -4.75, [
    [0.6, 0.3, 0.6, 'dark'],
    [1.2, 0.34, 1.2],
    [1.7, 0.5, 1.7],
    [1.1, 0.4, 1.1, 'dark'],
    [0.7, 0.24, 0.7],
  ]);
  body.add(
    city(1.6, 1.6, { seed: 6, min: 0.13, depth: 0.12, tall: 0.25 }),
    'dark',
    stand([0, -3.61, 0], [0, 1, 0]),
    CITY_MATERIALS,
  );
  for (const [x, z] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    body.add(
      city(1.5, 0.44, { seed: 7 + x, min: 0.12, depth: 0.07 }),
      'dark',
      stand([x * 0.85, -3.86, z * 0.85], [x, 0, z]),
      CITY_MATERIALS,
    );
    body.add(rod([x * 0.8, -3.6, z * 0.8], [x * 0.28, -2.85, z * 0.28], 0.035, 8), 'steel');
  }
}

export function build({ detail }: BuildContext) {
  const groups = assemblies('body', 'fine', 'petal', 'head', 'mount', 'arm', 'jack');
  addPetal(groups.petal, PETALS, detail);
  addHead(groups.head, PETALS, detail);
  addMount(groups.mount);
  addArm(groups.arm);
  addJack(groups.jack);
  addMast(groups.body, groups.fine);
  const someone = figure(0.16, detail === 1 ? 0.044 : 0.06);
  DISHES.forEach((dish, i) => addRoom(groups.body, groups.fine, dish, i, someone));
  addFoot(groups.body);
  addMastTop(groups.body, groups.fine, detail);
  return groups;
}

/** A movement as a span of the action. Every dish is `delay` behind the one before it. */
interface Cue {
  from: number;
  to: number;
  delay: number;
}
const ARM_SWINGS: Cue = { from: 0, to: 0.36, delay: 0.045 };
const DISH_TURNS: Cue = { from: 0.1, to: 0.7, delay: 0.05 };
const PETALS_OPEN: Cue = { from: 0.2, to: 0.66, delay: 0.07 };
const during = (action: number, { from, to, delay }: Cue, index: number) =>
  span(action, from + index * delay, to + index * delay, ease.inOut);

/** Radians over the horizontal: an arm folded up the mast, and swung out. */
const ARM_ANGLE = { folded: 1.36, out: 0.06 };
/** Where an arm of a dish begins, `angle` over the horizontal, along +X. */
const hingeOf = ({ y, bearing }: Dish, angle: number) =>
  compose(translate(0, y, 0), turnY(bearing), translate(ROOT, 0, 0), turnZ(angle));
/** The seat of a dish is so far over its arm. */
const SEAT = 0.17;

/** What an open dish gathers its waves in, in front of the middle of it. Its channel's call starts there. */
export function feedOf(dish: Dish): Vec3 {
  const feed = new THREE.Vector3(dish.arm - ROOT, SEAT, 0).applyMatrix4(hingeOf(dish, ARM_ANGLE.out));
  feed.y += YOKE * dish.radius;
  const along = new THREE.Vector3(...dish.look).normalize();
  return feed.addScaledVector(along, (PIVOT + FOCAL_LENGTH) * dish.radius).toArray();
}

/** Radians: a petal folded over the hub. */
const PETAL_FOLDED = 1.1;
/** The last petal of a dish starts this share of the opening after the first. */
const PETAL_SPREAD = 0.3;

const TARGETS = DISHES.map(({ look }) => new THREE.Vector3(...look).normalize());
const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** Where open dish `index` points: it follows its target slowly and is never quite still. */
function aim(index: number, turned: number, time: number, out: THREE.Vector3): THREE.Vector3 {
  out.copy(TARGETS[index]).applyAxisAngle(UP, 0.07 * sin(time * 0.22 + index * 1.9));
  out.y += 0.05 * sin(time * 0.17 + index * 2.6);
  return out.lerp(UP, 1 - turned).normalize();
}

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  materials.addSurface('steel', PAINTED);
  const machine = new Machine('echo', parts, materials);
  machine.take('body');
  machine.take('fine');
  const heads = machine.takeCopies('head', DISHES.length);
  const mounts = machine.takeCopies('mount', DISHES.length);
  const arms = machine.takeCopies('arm', DISHES.length);
  const jacks = machine.takeCopies('jack', DISHES.length);
  const petals = machine.takeCopies('petal', DISHES.length * PETALS, { noOcclusion: true });
  const foot = new THREE.Vector3();
  const reach = new THREE.Vector3();
  const seat = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const swing = new THREE.Quaternion();

  /** The jack stands on the mast below the arm and pushes under it. */
  const placeJack = (i: number, { y, bearing }: Dish, hinge: THREE.Matrix4, length: number) => {
    foot.set(ROOT - 0.05, -JACK, 0).applyMatrix4(compose(translate(0, y, 0), turnY(bearing)));
    reach
      .set(length * 0.42, -0.08, 0)
      .applyMatrix4(hinge)
      .sub(foot);
    const stretch = new THREE.Vector3(reach.length(), 1, 1);
    swing.setFromUnitVectors(X_AXIS, reach.normalize());
    jacks.setMatrixAt(i, new THREE.Matrix4().compose(foot, swing, stretch));
  };

  const placeDish = (i: number, dish: Dish, action: number, time: number) => {
    const { x, y, z } = aim(i, during(action, DISH_TURNS, i), time, facing);
    const turntable = compose(translate(seat.x, seat.y, seat.z), rotate(0, atan2(-z, x), 0), scale(dish.radius));
    const elevation = asin(min(1, y)) - PI / 2;
    const head = compose(turntable, translate(0, YOKE, 0), turnZ(elevation), translate(0, PIVOT, 0));
    mounts.setMatrixAt(i, turntable);
    heads.setMatrixAt(i, head);
    const open = during(action, PETALS_OPEN, i);
    for (let k = 0; k < PETALS; k++) {
      const late = (k / PETALS) * PETAL_SPREAD;
      const opened = span(open, late, 1 - PETAL_SPREAD + late, ease.inOut);
      const petal = compose(
        head,
        turnY((k / PETALS) * TAU),
        translate(HINGE, 0.012, 0),
        turnZ(PETAL_FOLDED * (1 - opened)),
      );
      petals.setMatrixAt(i * PETALS + k, petal);
    }
  };

  const update = (action: number, time: number) => {
    DISHES.forEach((dish, i) => {
      const length = dish.arm - ROOT;
      const hinge = hingeOf(dish, lerp(ARM_ANGLE.folded, ARM_ANGLE.out, during(action, ARM_SWINGS, i)));
      arms.setMatrixAt(i, compose(hinge, scale(length, 1, 1)));
      placeJack(i, dish, hinge, length);
      seat.set(length, SEAT, 0).applyMatrix4(hinge);
      placeDish(i, dish, action, time);
    });
    materials.light(0.85, 0.3 + 0.7 * span(action, 0.5, 0.9));
    materials.reflect(machine.place === 'lineUp' ? ENVIRONMENT : MIRRORED);
    machine.moving = action > 0 && action < 1;
  };
  return machine.finish({ bounds: 4.8, rest: 1, update });
}
