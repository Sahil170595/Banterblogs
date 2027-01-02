import type { MaterialKey } from '../../materials/keys';
import {
  Assembly,
  TAU,
  around,
  box,
  compose,
  outline,
  ring,
  rotate,
  slab,
  stand,
  stud,
  translate,
  turnY,
  turned,
  type KitGeometry,
} from '../../kit';
import { hoop } from './frame';
import { COLUMNS, DOGS, RAMS, ramSide } from './measures';

// What moves: the armoured sleeve that shuts the core in, twice (the lower one
// is the same part turned over by half a tooth), and the dogs that clamp the
// joint between the two.

const { PI, abs, atan2, ceil, cos, sin } = Math;

/**
 * The joint: widths of its teeth and gaps, in turn, along half the ring. The other half is the negative of this one, so
 * that the part turned over fits into itself.
 */
const JOINT = [2.4, 0.8, 0.8, 1.5, 0.8, 2.4, 1.5, 0.8, 0.8, 2.4, 0.8, 1.5, 2.4, 0.8, 0.8, 1.5];
/** How far a tooth reaches past the joint, and the top of the sleeve above it. */
const TOOTH = 0.1;
const SLEEVE_TOP = 1.66;
/** Height of the collar by which the sleeve holds its rams. */
const GLAND = 0.86;

/** A curved plate between two radii and two heights, `half` radians to either side of +X. */
const wall = (r0: number, r1: number, y0: number, y1: number, half: number, seg: number, bevel: number): KitGeometry =>
  ring(
    outline(
      [
        [0, y0],
        [r1 - r0, y0],
        [r1 - r0, y1],
        [0, y1],
      ],
      { r: 0.022, seg: 2 },
    ),
    { radius: r0, a0: -half, a1: half, seg, bevel, bseg: 1, support: 0 },
  );

const isNear = (angle: number, bearings: readonly number[], within: number) =>
  bearings.some((bearing) => abs(atan2(sin(angle - bearing), cos(angle - bearing))) < within);

export function addSleeve(sleeve: Assembly): void {
  addShell(sleeve);
  addJoint(sleeve);
  addArmour(sleeve);
  for (const bearing of COLUMNS) addShoe(sleeve, bearing);
}

function addShell(sleeve: Assembly): void {
  const top = SLEEVE_TOP;
  const shell = hoop([
    [2.2, TOOTH],
    [2.34, TOOTH],
    [2.34, top],
    [2.2, top],
  ]);
  sleeve.add(shell, 'forged');
  const lining = hoop([
    [2.14, TOOTH + 0.03],
    [2.2, TOOTH + 0.03],
    [2.2, top - 0.06],
    [2.14, top - 0.06],
  ]);
  sleeve.add(lining, 'copper');
  const flange = hoop([
    [2.34, top - 0.17],
    [2.54, top - 0.14, 0.03],
    [2.54, top - 0.02, 0.03],
    [2.34, top],
  ]);
  sleeve.add(flange, 'forged');
  const flangeFacing = hoop([
    [2.54, top - 0.11],
    [2.555, top - 0.11],
    [2.555, top - 0.05],
    [2.54, top - 0.05],
  ]);
  sleeve.add(flangeFacing, 'machined');
  const lowerRib = hoop([
    [2.34, 0.1],
    [2.45, 0.1, 0.02],
    [2.45, 0.24, 0.02],
    [2.34, 0.3],
  ]);
  sleeve.add(lowerRib, 'machined');
  const upperRib = hoop([
    [2.34, 1.1],
    [2.44, 1.12],
    [2.44, 1.17],
    [2.34, 1.19],
  ]);
  sleeve.add(upperRib, 'machined');
}

function addJoint(sleeve: Assembly): void {
  const unit = PI / JOINT.reduce((sum, width) => sum + width, 0);
  let angle = 0;
  JOINT.forEach((width, i) => {
    const half = (width * unit) / 2;
    angle += half;
    const tooth = wall(2.19, 2.425, -TOOTH + 0.004, TOOTH + 0.04, half - 0.005, 1 + ceil(width * 2), 0.012);
    sleeve.add(tooth, width > 2 ? 'forged' : 'machined', turnY(i % 2 ? -angle : angle));
    angle += half;
  });
}

/** Cooling fins in short packs with armour between them, and a belt of armour above, no two plates alike. */
function addArmour(sleeve: Assembly): void {
  const FINS = 72;
  /** of every twelve places these have a fin */
  const FIN_PACK = [0, 1, 2, 3, 9, 10];
  const fin = slab(
    outline(
      [
        [-0.02, 0.33, 0.004],
        [0.07, 0.33, 0.02],
        [0.15, 0.5, 0.05],
        [0.15, 0.86, 0.05],
        [0.06, 1.09, 0.02],
        [-0.02, 1.09, 0.004],
      ],
      { seg: 2 },
    ),
    0.034,
    0.007,
  );
  around(
    FINS,
    (a, i) => {
      if (!FIN_PACK.includes(i % 12) || isNear(a, COLUMNS, 0.24) || isNear(a, DOGS, 0.06)) return;
      sleeve.add(fin, 'forged', compose(turnY(a), translate(2.34, 0, -0.017)));
    },
    PI / FINS,
  );
  around(6, (a, i) => addArmourPlate(sleeve, a, i % 3), (TAU / FINS) * 6.5);

  const belt: readonly (readonly [bearing: number, half: number, material: MaterialKey])[] = [
    [0.25, 0.42, 'ceramic'],
    [0.94, 0.2, 'forged'],
    [1.62, 0.4, 'ceramic'],
    [2.3, 0.2, 'machined'],
    [3.0, 0.38, 'forged'],
    [3.72, 0.26, 'ceramic'],
    [4.5, 0.44, 'ceramic'],
    [5.2, 0.18, 'forged'],
    [5.78, 0.32, 'machined'],
  ];
  for (const [bearing, half, material] of belt) {
    const piece = wall(2.34, 2.4, 1.215, 1.455, half, 3 + ceil(half * 16), 0.014);
    sleeve.add(piece, material, turnY(bearing));
  }
  around(
    32,
    (a) => {
      sleeve.add(stud(0.026), 'machined', compose(turnY(a), stand([2.47, SLEEVE_TOP - 0.03, 0], [0, 1, 0])));
      sleeve.add(stud(0.018), 'forged', compose(turnY(a), stand([2.45, 0.17, 0], [1, 0, 0])));
    },
    PI / 32,
  );
}

/** Plain armour between two packs of fins, in three kinds: faced with ceramic, split in three, or barred. */
function addArmourPlate(sleeve: Assembly, bearing: number, kind: number): void {
  if (isNear(bearing, COLUMNS, 0.3)) return;
  const add = (y0: number, y1: number, half: number, material: MaterialKey, turn = 0, r = 2.4) =>
    sleeve.add(wall(2.335, r, y0, y1, half, 5, 0.014), material, turnY(bearing + turn));
  if (kind === 0) {
    add(0.36, 1.06, 0.19, 'forged');
    add(0.5, 0.92, 0.12, 'ceramic', 0, 2.415);
  } else if (kind === 1) {
    add(0.36, 0.62, 0.19, 'forged');
    add(0.66, 1.06, 0.11, 'machined', -0.08);
    add(0.66, 1.06, 0.07, 'forged', 0.12);
  } else {
    add(0.36, 1.06, 0.19, 'forged');
    for (const y of [0.52, 0.71, 0.9]) {
      const bar = compose(turnY(bearing), translate(2.4, y, 0));
      sleeve.add(box(0.02, 0.03, 0.62, 0.006), y === 0.71 ? 'lamp' : 'copper', bar);
    }
  }
}

/** At each column: a shoe that runs on it, and the collar that holds the ram. */
function addShoe(sleeve: Assembly, bearing: number): void {
  const at = (x: number, y: number, z: number) => compose(turnY(bearing), translate(x, y, z));
  const across = ramSide(bearing) * RAMS.z;
  sleeve.add(box(0.36, 1.05, 0.36, 0.03), 'forged', at(2.5, 0.72, 0));
  for (const y of [0.34, 1.1]) sleeve.add(box(0.1, 0.18, 0.4, 0.012), 'copper', at(2.72, y, 0));
  const gland = turned(
    [
      [0.052, -0.2],
      [0.12, -0.2, 0.02],
      [0.12, 0.2, 0.02],
      [0.052, 0.2],
    ],
    20,
  );
  sleeve.add(gland, 'forged', at(RAMS.r, GLAND, across));
  const wiper = turned(
    [
      [0.052, 0.2],
      [0.085, 0.2],
      [0.085, 0.25],
      [0.052, 0.25],
    ],
    20,
  );
  sleeve.add(wiper, 'copper', at(RAMS.r, GLAND, across));
  sleeve.add(box(0.34, 0.24, 0.2, 0.03), 'forged', at(2.54, GLAND, across));
  sleeve.add(box(0.012, 0.05, 0.12, 0.003), 'lamp', at(2.685, 0.72, -0.05));
}

/** What a dog hooks onto: a block on the upper sleeve. */
export function addCatch(assembly: Assembly): void {
  assembly.add(box(0.12, 0.12, 0.22, 0.02), 'machined', translate(2.49, 0.19, 0));
}

/** The clamp that holds the joint shut. Its pivot is at the origin, x outward, y up. */
export function addDog(assembly: Assembly): void {
  const hook = outline(
    [
      [-0.02, -0.14, 0.03],
      [0.16, -0.14, 0.05],
      [0.16, 0.66, 0.05],
      [-0.06, 0.66, 0.02],
      [-0.06, 0.55, 0.02],
      [0.05, 0.5, 0.02],
      [0.05, 0.04, 0.02],
      [-0.02, 0.02, 0.02],
    ],
    { seg: 2 },
  );
  assembly.add(slab(hook, 0.15, 0.014), 'forged', translate(0, 0, -0.075));
  const pivot = turned(
    [
      [0, -0.14],
      [0.05, -0.14],
      [0.05, 0.14],
      [0, 0.14],
    ],
    12,
  );
  assembly.add(pivot, 'machined', rotate(PI / 2));
  assembly.add(box(0.012, 0.3, 0.05, 0.003), 'seam', translate(0.164, 0.28, 0));
  for (const e of [-1, 1]) assembly.add(box(0.14, 0.16, 0.05, 0.012), 'forged', translate(-0.03, -0.02, e * 0.12));
}
