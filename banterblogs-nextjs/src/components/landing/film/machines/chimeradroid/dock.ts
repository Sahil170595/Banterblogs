import {
  addGirder,
  addTower,
  around,
  band,
  box,
  compose,
  figure,
  polygon,
  railing,
  rod,
  rotate,
  slab,
  translate,
  truss,
  turnY,
  turned,
  type Assembly,
  type Detail,
  type Vec2,
  type Vec3,
} from '../../kit';
import { HEIGHT } from './common';

// The dock the handset is opened on: a bench with two rails that turns on a
// pillar. Every layer stands on a carriage of its own; shut, the carriages lie
// against each other like the leaves of a book. People walk beside it.

const { PI } = Math;
const SIDES = [-1, 1];

/** The rails: half the distance between them, the height the carriages run at, and how far they reach either way. */
const RAILS = { x: 0.5, y: -1.99, reach: 3.5 };
/** Thickness of a carriage. Shut, they stand this far apart and just fit side by side. */
export const LEAF = 0.022;

const GIRDER = { depth: 0.26, flange: 0.12, plate: 0.03 };
const GIRDER_Y = RAILS.y - GIRDER.depth / 2 - GIRDER.plate / 2;
/** Underside of the bench, where it sits on the turntable. */
const SADDLE_Y = GIRDER_Y - GIRDER.depth / 2 - 0.02;

/** The two walkways: across (from, to), height, along (from, to). The high one is on the far side from the lens. */
const LOW_WALK = { x: [-1.16, -0.72], y: -1.97, z: [-2.9, 3.1] } as const;
const HIGH_WALK = { x: [0.98, 1.4], y: -0.98, z: [-2.3, 1.7] } as const;
type Walk = typeof LOW_WALK | typeof HIGH_WALK;

const PERSON = 0.33;
/** Who stands where, and which way they look (radians, 0 is towards the front). */
const CREW = [
  { walk: HIGH_WALK, x: 1.12, z: 0.62, facing: -PI / 2 - 0.25 },
  { walk: HIGH_WALK, x: 1.2, z: -1.25, facing: -PI / 2 + 0.5 },
  { walk: LOW_WALK, x: -0.98, z: 1.62, facing: PI / 2 + 0.7 },
  { walk: LOW_WALK, x: -0.86, z: 1.9, facing: PI / 2 + 0.95 },
];

export function addDock(bench: Assembly, fine: Assembly, detail: Detail): void {
  addRails(bench);
  addDrive(bench);
  addWalk(bench, LOW_WALK);
  addWalk(bench, HIGH_WALK);
  addSupports(bench);
  addHandrails(fine);
  const person = figure(PERSON, detail === 1 ? 0.024 : 0.034);
  for (const { walk, x, z, facing } of CREW) {
    bench.add(person, 'black', compose(translate(x, walk.y, z), rotate(0, facing, 0)));
  }
}

function addRails(bench: Assembly): void {
  const { x, reach } = RAILS;
  for (const s of SIDES) {
    addGirder(bench, [s * x, GIRDER_Y, -reach], [s * x, GIRDER_Y, reach], {
      startDepth: GIRDER.depth,
      flange: GIRDER.flange,
      flangeThickness: GIRDER.plate,
      web: 0.03,
      bays: 14,
      material: 'graphite',
      flangeMaterial: 'steel',
    });
    bench.add(box(0.03, 0.022, reach * 2, 0.006), 'steel', translate(s * x, RAILS.y + 0.008, 0));
  }
  const TIES = 13;
  for (let i = 0; i < TIES; i++) {
    const z = -reach + 0.28 + (i * (2 * reach - 0.56)) / (TIES - 1);
    bench.add(box(x * 2 - 0.05, 0.06, 0.09, 0.01), 'graphite', translate(0, GIRDER_Y - 0.05, z));
  }
  // the ends of the track
  for (const s of SIDES) {
    bench.add(box(1.34, 0.3, 0.09, 0.02), 'graphite', translate(0, GIRDER_Y + 0.02, s * (reach + 0.03)));
    for (const side of SIDES) {
      const buffer = rod(
        [side * 0.3, GIRDER_Y + 0.1, s * (reach - 0.2)],
        [side * 0.3, GIRDER_Y + 0.1, s * reach],
        0.045,
        12,
      );
      bench.add(buffer, 'copper');
    }
    bench.add(box(0.05, 0.05, 0.02, 0.006), 'seam', translate(0.58, GIRDER_Y + 0.08, s * (reach + 0.08)));
    bench.add(box(0.05, 0.05, 0.02, 0.006), 'seam', translate(-0.58, GIRDER_Y + 0.08, s * (reach + 0.08)));
  }
  bench.add(box(1.5, 0.12, 1.5, 0.03), 'graphite', translate(0, SADDLE_Y + 0.05, 0));
}

/** The screw that drives the carriages, its bearings, and the lamps along the track. */
function addDrive(bench: Assembly): void {
  const { reach, x } = RAILS;
  const y = GIRDER_Y + 0.06;
  bench.add(rod([0, y, -reach], [0, y, reach], 0.032, 12), 'copper');
  for (const side of [-0.16, 0.16])
    bench.add(rod([side, y - 0.03, -reach], [side, y - 0.03, reach], 0.014, 6), 'black');
  const LAMPS = 14;
  for (let i = 0; i < LAMPS; i++) {
    const z = -reach + 0.25 + (i * (2 * reach - 0.5)) / (LAMPS - 1);
    for (const s of SIDES) {
      bench.add(box(0.012, 0.022, 0.3, 0.004), 'seam', translate(s * (x - 0.035), GIRDER_Y + 0.07, z));
    }
  }
}

/** Plates with a gap between them, on two stringers. */
function addWalk(bench: Assembly, { x: [x0, x1], y, z: [z0, z1] }: Walk): void {
  const GAP = 0.02;
  const PLATE = 0.4;
  const count = Math.round((z1 - z0) / PLATE);
  const pitch = (z1 - z0) / count;
  for (let i = 0; i < count; i++) {
    const at = translate((x0 + x1) / 2, y - 0.012, z0 + (i + 0.5) * pitch);
    bench.add(box(x1 - x0, 0.024, pitch - GAP, 0.006), 'graphite', at);
  }
  for (const x of [x0 + 0.03, x1 - 0.03]) {
    bench.add(box(0.03, 0.07, z1 - z0, 0.008), 'steel', translate(x, y - 0.055, (z0 + z1) / 2));
  }
}

/** What holds the walkways: brackets under the low one, posts and struts under the high one. */
function addSupports(bench: Assembly): void {
  for (let i = 0; i < 6; i++) {
    const z = LOW_WALK.z[0] + 0.3 + i * 1.08;
    bench.add(rod([-0.5, GIRDER_Y - 0.08, z], [-1.1, LOW_WALK.y - 0.09, z], 0.022, 7), 'steel');
  }
  const [z0, z1] = HIGH_WALK.z;
  const POSTS = 4;
  for (let i = 0; i < POSTS; i++) {
    const z = z0 + 0.12 + (i * (z1 - z0 - 0.24)) / (POSTS - 1);
    bench.add(box(0.86, 0.1, 0.1, 0.014), 'graphite', translate(0.95, GIRDER_Y - 0.02, z));
    bench.add(truss([1.19, GIRDER_Y, z], [1.19, HIGH_WALK.y - 0.08, z], { w: 0.15, bays: 6, r: 0.013 }), 'steel');
    bench.add(box(0.05, 0.05, 0.05, 0.01), 'lamp', translate(1.43, HIGH_WALK.y - 0.06, z));
  }
  // a pipe rack under the high walkway
  for (const [y, r, material] of [
    [-0.16, 0.022, 'copper'],
    [-0.22, 0.016, 'black'],
    [-0.27, 0.016, 'black'],
  ] as const) {
    bench.add(rod([1.3, HIGH_WALK.y + y, z0], [1.3, HIGH_WALK.y + y, z1], r, 8), material);
  }
}

function addHandrails(fine: Assembly): void {
  const RAIL = { h: 0.185, r: 0.0065, pitch: 0.2 };
  const low = LOW_WALK.x[0] + 0.02;
  const high = HIGH_WALK.x[1] - 0.02;
  const lowPath: Vec3[] = [
    [LOW_WALK.x[1], LOW_WALK.y, LOW_WALK.z[1] - 0.02],
    [low, LOW_WALK.y, LOW_WALK.z[1] - 0.02],
    [low, LOW_WALK.y, LOW_WALK.z[0] + 0.02],
  ];
  const highPath: Vec3[] = [
    [HIGH_WALK.x[0], HIGH_WALK.y, HIGH_WALK.z[1] - 0.02],
    [high, HIGH_WALK.y, HIGH_WALK.z[1] - 0.02],
    [high, HIGH_WALK.y, HIGH_WALK.z[0] + 0.02],
    [HIGH_WALK.x[0], HIGH_WALK.y, HIGH_WALK.z[0] + 0.02],
  ];
  fine.add(railing(lowPath, RAIL), 'steel');
  fine.add(railing(highPath, RAIL), 'steel');
}

/** One carriage: wheels on the rails, and a plate that takes the lower edge of its layer between two fingers. */
export function addCarriage(carriage: Assembly): void {
  const edge = -HEIGHT / 2;
  const shape: readonly Vec2[] = [
    [-0.62, RAILS.y + 0.03],
    [0.62, RAILS.y + 0.03],
    [0.62, RAILS.y + 0.1],
    [0.46, edge - 0.06],
    [0.46, edge + 0.07],
    [0.4, edge + 0.07],
    [0.4, edge - 0.005],
    [-0.4, edge - 0.005],
    [-0.4, edge + 0.07],
    [-0.46, edge + 0.07],
    [-0.46, edge - 0.06],
    [-0.62, RAILS.y + 0.1],
  ];
  carriage.add(slab(polygon(shape, 0.012), LEAF - 0.003, 0.004), 'steel', translate(0, 0, -LEAF / 2));
  for (const s of SIDES) {
    const wheel = rod([s * RAILS.x - 0.035, RAILS.y + 0.045, 0], [s * RAILS.x + 0.035, RAILS.y + 0.045, 0], 0.028, 14);
    carriage.add(wheel, 'copper');
  }
}

/** What stands still: the turntable's ring, and the pillar under it. */
export function addPillar(pillar: Assembly): void {
  const top = SADDLE_Y - 0.02;
  const ring = turned(
    [
      [0.62, top - 0.2],
      [0.92, top - 0.2],
      [0.92, top - 0.12],
      [0.84, top - 0.1],
      [0.84, top],
      [0.62, top],
    ],
    72,
  );
  pillar.add(ring, 'steel');
  const TEETH = 72;
  around(TEETH, (a) => {
    pillar.add(box(0.03, 0.06, 0.034, 0.004), 'graphite', compose(turnY(a), translate(0.935, top - 0.16, 0)));
  });
  pillar.add(band(0.846, 0.012, 0.03, { seg: 72 }), 'seam', translate(0, top - 0.05, 0));
  addTower(pillar, 0, 0, top - 2.2, [
    [0.34, 0.3, 0.34, 'dark'],
    [0.6, 0.34, 0.6],
    [0.84, 0.52, 0.84],
    [0.62, 0.2, 0.62, 'dark'],
    [1.1, 0.5, 1.1],
    [1.3, 0.14, 1.3, 'dark'],
  ]);
  pillar.add(band(0.5, 0.03, 0.05, { seg: 40 }), 'copper', translate(0, top - 0.9, 0));
}
