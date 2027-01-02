import {
  CITY_MATERIALS,
  TAU,
  Y_TO_Z,
  around,
  band,
  box,
  circle,
  city,
  compose,
  exactSegments,
  outline,
  pipe,
  polygon,
  ring,
  rod,
  rotate,
  roundRect,
  sector,
  slab,
  stand,
  stud,
  translate,
  turnZ,
  type Assembly,
  type CornerSpec,
  type Vec2,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';
import { HATCH, HATCH_FACES, HOOPS, LAST_RIB, ROOF, ROOM, SPOKES_AT, hatchOutline, type Hoop } from './room';
import { addBay } from './wallBays';

// The room itself: what it stands on, the bulkhead with the round window, the
// roof, the side walls, and the rear with the tunnel that leads in.

const { PI, cos, hypot, max, sin } = Math;
const SIDES = [-1, 1];
/** Lays an outline flat: its y becomes z, and it hangs below. */
const FLAT = rotate(PI / 2);

/** The floor plan, `by` times its size. */
const floorPlan = (by: number): CornerSpec[] => [
  [-2.0 * by, ROOM.wall],
  [2.0 * by, ROOM.wall],
  [2.52 * by, -1.25 * by],
  [2.52 * by, 2.42 * by],
  [-2.52 * by, 2.42 * by],
  [-2.52 * by, -1.25 * by],
];

/** The walls of the tunnel stand so far outside the hatch's opening. */
const TUNNEL_WALL = 0.05;
/**
 * The polished floor in one piece, from the window to the end of the tunnel: the camera stands in there, and where the
 * stone ended all that it mirrors would end with it, in a line across the picture.
 */
function polishedPlan(): CornerSpec[] {
  const [foreLeft, foreRight, right, rearRight, rearLeft, left] = floorPlan(1);
  const side = HATCH.halfWidth + TUNNEL_WALL;
  const [, rear] = rearRight;
  return [
    foreLeft,
    foreRight,
    right,
    rearRight,
    [side, rear],
    [side, HATCH.end],
    [-side, HATCH.end],
    [-side, rear],
    rearLeft,
    left,
  ];
}

/** The polished floor, and the hull that hangs under it in five steps. */
export function addFloorAndHull(floor: Assembly, body: Assembly): void {
  floor.add(slab(polygon(polishedPlan(), 0.03), 0.03, 0.004), 'glassy', FLAT);
  const addDeck = (plan: readonly CornerSpec[], thickness: number, y: number, material: MaterialKey) =>
    body.add(slab(polygon(plan, 0.05), thickness, 0.02), material, compose(translate(0, y, 0), FLAT));
  addDeck(floorPlan(1.03), 0.16, -0.012, 'dark');
  addDeck(
    [
      [-1.75, -1.7],
      [1.75, -1.7],
      [2.4, -1.0],
      [2.4, 2.3],
      [1.9, 2.55],
      [-1.9, 2.55],
      [-2.4, 2.3],
      [-2.4, -1.0],
    ],
    0.44,
    -0.17,
    'plate',
  );
  addDeck(
    [
      [-1.1, -1.3],
      [1.1, -1.3],
      [1.9, -0.6],
      [1.9, 1.2],
      [1.2, 1.9],
      [-1.2, 1.9],
      [-1.9, 1.2],
      [-1.9, -0.6],
    ],
    0.42,
    -0.6,
    'slab',
  );
  addDeck(
    [
      [-0.7, -0.9],
      [0.7, -0.9],
      [1.1, -0.3],
      [1.1, 0.6],
      [0.7, 1.1],
      [-0.7, 1.1],
      [-1.1, 0.6],
      [-1.1, -0.3],
    ],
    0.7,
    -1.0,
    'plate',
  );
  body.add(slab(circle(0.42, 32), 0.6, 0.02), 'slab', compose(translate(0, -1.65, 0), FLAT));
  body.add(slab(circle(0.24, 20), 0.3, 0.02), 'copper', compose(translate(0, -2.2, 0), FLAT));
}

/** The outline of a bulkhead: the arch of the roof on a boat-shaped foot. */
function bulkheadOutline(): CornerSpec[] {
  const STEPS = 32;
  const radius = ROOF.radius + 0.04;
  const arch = Array.from({ length: STEPS + 1 }, (_, i): Vec2 => {
    const a = (i / STEPS) * PI;
    return [radius * cos(a), radius * sin(a) + ROOF.axis];
  });
  return [[-2.54, -0.5], [-1.8, -1.12], [1.8, -1.12], [2.54, -0.5], ...arch];
}

/** The forward bulkhead, with the round window cut through it. */
export function addForwardBulkhead(body: Assembly, fine: Assembly): void {
  const window = circle(ROOM.glass + 0.05, exactSegments(96, 32), 0, ROOM.eye);
  const wall = slab(polygon(bulkheadOutline(), 0.004), 0.16, 0.01, { holes: [window] });
  body.add(wall, 'dark', translate(0, 0, ROOM.wall - 0.17));
  addWindowFrame(body);
  addWindowTiles(body, fine);
  for (const s of SIDES) {
    body.add(
      city(0.5, 0.62, { seed: 31 + s, min: 0.09, depth: 0.05 }),
      'dark',
      translate(s * 2.16, 0.36, ROOM.wall),
      CITY_MATERIALS,
    );
    for (let i = 0; i < 4; i++) {
      body.add(box(0.09, 0.012, 0.008, 0.003), 'lamp', translate(s * 2.18, 0.76 + i * 0.045, ROOM.wall + 0.012));
    }
    addWallPipes(body, s);
  }
}

/** Hoops about the window's axis (room.ts), and the spokes between two of them. */
function addWindowFrame(body: Assembly): void {
  const { wall, eye, glass, clear, spokes } = ROOM;
  const place = compose(translate(0, eye, wall), Y_TO_Z);
  const seg = exactSegments(112, 80);
  // `along` is the radius its panels are laid out on
  const addHoop = ({ radius, thick, back, front }: Hoop, along: number, material: MaterialKey, brow = false) => {
    const inner = radius - along;
    const outer = inner + thick;
    const face: CornerSpec[] = brow
      ? [
          [outer, front - 0.01],
          [inner + 0.02, front + 0.02],
        ]
      : [[outer, front]];
    const section: CornerSpec[] = [[inner, back], [outer, back], ...face, [inner, front]];
    body.add(
      ring(outline(section, { r: 0.008, seg: 1 }), { radius: along, seg, bevel: 0.004, bseg: 1, support: 0 }),
      material,
      place,
    );
  };
  addHoop(HOOPS.ring, glass, 'copper');
  addHoop({ radius: glass + 0.01, thick: 0.04, back: -0.3, front: -0.12 }, glass, 'dark');
  addHoop(HOOPS.brow, glass, 'dark', true);
  addHoop(HOOPS.seam, HOOPS.seam.radius, 'seam');
  addHoop(HOOPS.lip, HOOPS.lip.radius, 'copper');
  addHoop(HOOPS.middle, clear, 'dark');
  for (let i = 0; i < spokes; i++) {
    const a = ((i + 0.5) / spokes) * TAU;
    body.add(
      box(glass - clear, 0.026, 0.07, 0.006),
      'dark',
      compose(translate(0, eye, wall + SPOKES_AT), turnZ(a), translate((glass + clear) / 2, 0, 0)),
    );
  }
}

/** Two rings of tiles round the window, wherever the floor and the roof leave room for one. */
function addWindowTiles(body: Assembly, fine: Assembly): void {
  const { wall, eye, glass } = ROOM;
  const inner = slab(sector(glass + 0.2, glass + 0.5, -0.17, 0.17, { r: 0.02, seg: 8 }), 0.035, 0.008);
  const outer = slab(sector(glass + 0.54, glass + 0.86, -0.113, 0.113, { r: 0.02, seg: 6 }), 0.026, 0.008);
  around(
    17,
    (a) => {
      if (eye + (glass + 0.2) * sin(a) <= -0.1) return;
      body.add(inner, 'hull', compose(translate(0, eye, wall), turnZ(a)));
      for (const q of [-0.135, 0.135]) {
        for (const r of [0.235, 0.465]) {
          const corner = compose(translate(0, eye, wall + 0.035), turnZ(a + q), translate(glass + r, 0, 0));
          fine.add(stud(0.011), 'steel', corner);
        }
      }
    },
    0.09,
  );
  around(26, (a, i) => {
    const foot = eye + (glass + 0.54) * sin(a);
    const x = (glass + 0.86) * cos(a);
    const y = eye + (glass + 0.86) * sin(a);
    if (foot <= 0 || hypot(x, y - ROOF.axis) >= ROOF.radius - 0.08) return;
    body.add(outer, i % 4 ? 'dark' : 'hull', compose(translate(0, eye, wall), turnZ(a)));
  });
}

/** Three pipes that climb one side of the bulkhead and follow the arch: radius, distance from the first. */
function addWallPipes(body: Assembly, s: number): void {
  const pipes: readonly (readonly [number, number, MaterialKey])[] = [
    [0.03, 0.0, 'copper'],
    [0.022, 0.09, 'black'],
    [0.022, 0.15, 'black'],
  ];
  const z = ROOM.wall + 0.05;
  for (const [r, w, material] of pipes) {
    const run = pipe(
      [
        [s * (2.05 + w), 0.02, z],
        [s * (2.05 + w), 1.0, z],
        [s * (1.7 + w), 1.62, z],
        [s * (0.9 + w), 2.12 + w * 0.4, z],
      ],
      { r, radial: 8, soft: true, step: 0.12 },
    );
    body.add(run, material);
  }
}

/** Ribs, purlins, and a spine with machinery on it. Between them there is glass (panes.ts). */
export function addRoof(body: Assembly): void {
  for (const z of ROOF.ribs) addRib(body, z);
  const length = LAST_RIB - ROOM.wall;
  const middle = (LAST_RIB + ROOM.wall) / 2;
  for (const a of [0.24, 0.62, 1.02, PI - 1.02, PI - 0.62, PI - 0.24]) {
    const place = compose(translate(ROOF.radius * cos(a), ROOF.radius * sin(a) + ROOF.axis, middle), rotate(0, 0, a));
    body.add(box(0.1, 0.05, length, 0.012), 'dark', place);
  }
  for (const s of SIDES) body.add(rod([s * 0.6, 2.34, ROOM.wall], [s * 0.6, 2.34, LAST_RIB], 0.022, 8), 'copper');
  body.add(box(1.24, 0.16, length, 0.03), 'dark', translate(0, 2.43, middle));
  for (let i = 0; i < 9; i++) {
    body.add(box(1.3, 0.05, 0.05, 0.01), i % 2 ? 'steel' : 'hull', translate(0, 2.34, ROOM.wall + 0.3 + i * 0.46));
  }
  for (const s of SIDES) body.add(box(0.03, 0.012, length - 0.6, 0.004), 'lamp', translate(s * 0.44, 2.345, middle));
  body.add(box(1.0, 0.26, length - 0.5, 0.05), 'plate', translate(0, 2.62, middle));
  body.add(box(0.56, 0.22, length - 1.3, 0.04), 'slab', translate(0, 2.84, middle));
  for (const [z, long] of [
    [-0.95, 0.5],
    [0.1, 0.9],
    [1.25, 0.62],
  ]) {
    body.add(box(0.34, 0.09, long, 0.03), 'plate', translate(0, 2.98, z + 0.1));
  }
  for (const [x, h] of [
    [-0.2, 1.1],
    [0.25, 0.7],
    [0.05, 0.45],
  ]) {
    body.add(rod([x, 2.9, 0.9 - h], [x, 2.9 + h, 0.9 - h], 0.016, 6, 0.004), 'steel');
  }
}

/** One arch of the roof with its strip of light, and the blocks it stands on. The last one closes the room and is the heaviest. */
function addRib(body: Assembly, z: number): void {
  const { radius, axis } = ROOF;
  const last = z === LAST_RIB;
  const wide = last ? 0.3 : 0.15;
  const thick = last ? 0.24 : 0.15;
  const place = compose(translate(0, axis, z), rotate(-PI / 2));
  const arc = (from: number, full: number, half: number) => ({
    a0: from,
    a1: PI - from,
    seg: exactSegments(full, half),
  });
  body.add(band(radius, thick, wide, arc(0.04, 56, 40)), last ? 'plate' : 'dark', place);
  body.add(band(radius + thick, 0.03, wide * 0.5, arc(0.06, 56, 48)), 'steel', place);
  body.add(band(radius - 0.008, 0.01, 0.018, arc(0.62, 48, 40)), 'lamp', place);
  for (const s of SIDES) body.add(box(0.36, 0.34, 0.36, 0.04), 'dark', translate(s * (radius + 0.06), 0.0, z));
}

/** Cabinets to waist height, glass above them. Outside, three plates and one short row of windows. */
export function addSideWalls(body: Assembly): void {
  const BAYS = 5;
  for (const s of SIDES) {
    for (let i = 0; i < BAYS; i++) {
      const z = -1.12 + i * 0.72;
      body.add(box(0.24, 0.6, 0.7, 0.02), 'dark', translate(s * 2.42, 0.3, z));
      addBay(body, stand([s * 2.3, 0.33, z], [-s, 0, 0]), i + (s > 0 ? 3 : 1));
      body.add(box(0.006, 0.008, 0.6, 0.002), 'lamp', translate(s * 2.294, 0.06, z));
    }
    body.add(box(0.3, 0.04, 3.7, 0.012), 'steel', translate(s * 2.42, 0.62, 0.32));
    const outside = stand([s * 2.54, 0.28, 0.32], [s, 0, 0]);
    for (const [x, wide] of [
      [-1.2, 1.1],
      [0.02, 1.2],
      [1.26, 1.14],
    ]) {
      body.add(slab(roundRect(wide, 0.5, 0.06), 0.06, 0.014), 'plate', compose(outside, translate(x, 0, 0)));
    }
    for (const x of [-0.36, -0.12, 0.12, 0.36]) {
      body.add(box(0.17, 0.05, 0.012, 0.004), 'lamp', compose(outside, translate(x, 0.08, 0.062)));
    }
  }
}

/** The opening of a frame round the way in reaches so far under the floor, which goes on through it; a thin line of light does not. */
const SUNK = 0.05;

/** A frame round the way in, from one outline of the hatch to a wider one. */
function addFrame(
  body: Assembly,
  [inner, outer]: Vec2,
  depth: number,
  z: number,
  material: MaterialKey,
  bevel = 0.012,
): void {
  const holes = [polygon(hatchOutline(inner, outer > SUNK ? max(inner, SUNK) : inner), 0.02)];
  body.add(slab(polygon(hatchOutline(outer), 0.03), depth, bevel, { holes }), material, translate(0, 0, z));
}

/** The rear: a bulkhead as thick as the forward one, armoured, with the hatch in it. */
export function addRearBulkhead(body: Assembly): void {
  const { rear } = HATCH;
  const { frame } = HATCH_FACES;
  const holes = [polygon(hatchOutline(0.05), 0.02)];
  body.add(slab(polygon(bulkheadOutline(), 0.004), 0.16, 0.01, { holes }), 'slab', translate(0, 0, rear - 0.08));
  addFrame(body, [frame.inner, 0.13], frame.depth, rear + frame.from, 'plate');
  addFrame(body, [0.16, 0.34], 0.07, rear + 0.08, 'plate', 0.016);
  // armour in three sizes: five long plates that follow the arch, a tall one on each side of the way in, a sill under it
  for (const [from, to] of [
    [0.3, 0.86],
    [0.89, 1.27],
    [1.3, 1.84],
    [1.87, 2.25],
    [2.28, 2.84],
  ]) {
    const plate = slab(sector(2.13, 2.48, from, to, { r: 0.04, seg: 16 }), 0.06, 0.014);
    body.add(plate, 'plate', translate(0, ROOF.axis, rear + 0.08));
  }
  for (const s of SIDES) {
    body.add(slab(roundRect(0.5, 0.86, 0.07), 0.05, 0.014), 'plate', translate(s * 1.86, 0.02, rear + 0.08));
    for (let k = 0; k < 3; k++) {
      body.add(box(0.1, 0.035, 0.012, 0.004), 'lamp', translate(s * 1.86, 0.2 + k * 0.075, rear + 0.133));
    }
    body.add(rod([s * 1.55, -0.32, rear + 0.13], [s * 0.9, -0.32, rear + 0.13], 0.03, 10), 'copper');
    for (const x of [1.6, 0.86]) {
      body.add(box(0.13, 0.13, 0.13, 0.02), 'slab', translate(s * x, -0.32, rear + 0.13));
    }
  }
  body.add(slab(roundRect(1.4, 0.4, 0.06), 0.05, 0.014), 'plate', translate(0, -0.62, rear + 0.08));
}

/** The tunnel that leads in. */
export function addTunnel(body: Assembly): void {
  const { rear, end, halfWidth, height } = HATCH;
  const { rib } = HATCH_FACES;
  const long = end - rear;
  addFrame(body, [TUNNEL_WALL, 0.11], long, rear, 'slab', 0.004);
  // frames of two widths, unevenly spaced: they pass close to the lens
  [
    [rib.from, rib.depth],
    [0.62, 0.12],
    [1.0, 0.34],
    [1.42, 0.12],
  ].forEach(([z, depth], i) => {
    addFrame(body, [rib.inner, 0.17], depth, rear + z, i % 2 ? 'slab' : 'plate');
    for (const s of SIDES) {
      const beside = translate(s * (halfWidth + 0.028), 0.72, rear + z + depth + 0.02);
      body.add(box(0.012, 0.7, 0.012, 0.004), 'lamp', beside);
    }
  });
  addFrame(body, [0.0, 0.3], 0.12, end - 0.06, 'plate', 0.03);
  addFrame(body, [0.31, 0.34], 0.05, end - 0.02, 'copper', 0.01);
  addFrame(body, [0.012, 0.024], 0.012, end + 0.058, 'seam', 0.002);
  // what the polished floor lies on in here
  body.add(box(halfWidth * 2, 0.03, long, 0.008), 'slab', translate(0, -0.044, rear + long / 2));
  for (const s of SIDES) {
    body.add(box(0.02, 0.012, long - 0.1, 0.004), 'lamp', translate(s * (halfWidth - 0.09), 0.007, rear + long / 2));
    body.add(rod([s * 0.5, height + 0.02, rear], [s * 0.5, height + 0.02, end], 0.026, 8), 'copper');
    body.add(rod([s * (halfWidth + 0.4), -0.5, rear], [s * (halfWidth + 0.16), 0.05, end - 0.2], 0.045, 8), 'steel');
  }
}
