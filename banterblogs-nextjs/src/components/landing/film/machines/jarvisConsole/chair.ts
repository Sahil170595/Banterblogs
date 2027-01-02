import * as THREE from 'three';
import {
  TAU,
  box,
  circle,
  compose,
  filleted,
  grid,
  lathe,
  pipe,
  polygon,
  slab,
  rod,
  rotate,
  sweep,
  track,
  translate,
  type Assembly,
  type GridPoint,
  type Key,
  type KitGeometry,
  type Vec2,
  type Vec3,
} from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';

// An operator's chair: a round foot on the floor, a post, a seat between two
// arms, and a back that is bent about whoever sits in it. It is seen from
// behind, against the screens, so its back is all outline: broad at the
// shoulders, narrow at the waist and the head, with a copper welt round it that
// catches the light of the window.

const { PI, abs, cos, max, min, sign, sin } = Math;
const SIDES = [-1, 1];

/** Height of the seat, and of the back from there up to where its rounded top begins. */
const SEAT = 0.15;
const BACK = 0.255;
/** Half the width of the back, how far its sides come forward, and how far back it leans, by the share of that height. */
const HALF_WIDTH: readonly Key<number>[] = [
  [0, 0.064],
  [0.3, 0.083],
  [0.6, 0.1],
  [0.74, 0.092],
  [0.86, 0.066],
  [1, 0.06],
];
const WRAP: readonly Key<number>[] = [
  [0, 0.05],
  [0.6, 0.045],
  [0.86, 0.014],
  [1, 0.01],
];
const LEAN: readonly Key<number>[] = [
  [0, 0.082],
  [0.35, 0.09],
  [1, 0.142],
];
const THICK = 0.02;
/** The rounded top: how high it is, its rows of points, and the angle (radians) of the last, just short of closing. */
const TOP = { height: 0.026, rows: 5, last: 1.4 };
/** Rows of points below it, and points in a row. */
const ROWS = 16;
const POINTS = 32;
/** How square the section of the shell is: 2 is an ellipse, more is a rectangle with round corners. */
const SQUARENESS = 3.2;

const halfWidth = track(HALF_WIDTH);
const wrap = track(WRAP);
const lean = track(LEAN);

interface Level {
  y: number;
  half: number;
  thick: number;
  wrap: number;
  z: number;
}
/** The back from the seat to the crown, level by level. */
const LEVELS: readonly Level[] = [
  ...Array.from({ length: ROWS }, (_, i): Level => {
    const at = i / (ROWS - 1);
    return { y: SEAT + BACK * at, half: halfWidth(at), thick: THICK, wrap: wrap(at), z: lean(at) };
  }),
  ...Array.from({ length: TOP.rows }, (_, i): Level => {
    const a = ((i + 1) / TOP.rows) * TOP.last;
    const over = TOP.height * sin(a);
    return {
      y: SEAT + BACK + over,
      half: halfWidth(1) * cos(a),
      thick: THICK * cos(a) ** 0.5,
      wrap: wrap(1) * cos(a) ** 2,
      z: lean(1) + (over * (lean(1) - lean(0.9))) / (0.1 * BACK),
    };
  }),
];

const squared = (x: number) => sign(x) * abs(x) ** (2 / SQUARENESS);
/** A point of the shell, by its angle in the section at that level. */
const onLevel = ({ y, half, thick, wrap: forward, z }: Level, a: number): THREE.Vector3 => {
  const across = squared(cos(a));
  return new THREE.Vector3(half * across, y, z + (thick / 2) * squared(sin(a)) - forward * across * across);
};

/** The shell of the back. Its sitter faces -Z. */
function backShell(): KitGeometry {
  const points = LEVELS.map((level) => Array.from({ length: POINTS }, (_, i) => onLevel(level, ((i + 0.5) / POINTS) * TAU)));
  const rows = points.map((row, j) =>
    row.map((p, i): GridPoint => {
      const round = row[(i + 1) % POINTS].clone().sub(row[(i + POINTS - 1) % POINTS]);
      const up = points[min(j + 1, points.length - 1)][i].clone().sub(points[max(j - 1, 0)][i]);
      return { p: p.toArray(), n: up.cross(round).normalize().toArray(), uv: [p.x, p.y] };
    }),
  );
  return grid(rows, { closed: true, caps: true });
}

/** The welt that runs up one side of the back, over the top and down the other: two pixels wide in the act's long still. */
function welt(): KitGeometry {
  const RADIUS = 0.005;
  const side = (s: number) => LEVELS.map(({ y, half, wrap: forward, z }) => new THREE.Vector3(s * half, y, z - forward));
  return sweep(circle(RADIUS, 8), [...side(-1), ...side(1).reverse()]);
}

/** A side view as a solid `width` across, centred; in it, x runs back from the desk. */
function fromProfile(profile: readonly Vec2[], width: number, bevel: number): KitGeometry {
  const ROUNDED = 0.014;
  const solid = slab(polygon(profile, ROUNDED), width, bevel);
  solid.translate(0, 0, -width / 2);
  return solid;
}

/** What is under the cushion, and the cushion, from the side. */
const PAN: readonly Vec2[] = [
  [-0.1, 0.128],
  [0.07, 0.122],
  [0.1, 0.15],
  [0.086, 0.166],
  [-0.1, 0.15],
];
const CUSHION: readonly Vec2[] = [
  [-0.105, 0.149],
  [0.06, 0.155],
  [0.068, 0.176],
  [-0.1, 0.17],
];

/**
 * What a chair wears besides the film's own surfaces. Bare metal only shows what it mirrors, and behind the lens there
 * is nothing: leather and lacquer show where the light of the window falls on them.
 */
const LEATHER = { color: 0x5a473a, metalness: 0, roughness: 0.52, wear: 0, dirt: 0.3, bump: 0.03, pit: 0, roughVar: 0.1, tone: 0.1 };
const LACQUER = { color: 0xf08a50, metalness: 0.25, roughness: 0.42, wear: 0, dirt: 0, bump: 0, pit: 0, roughVar: 0, tone: 0 };

/** Call it before taking the parts. */
export function addChairSurfaces(materials: MachineMaterials): void {
  materials.addSurface('skin', LEATHER);
  materials.addSurface('paint', LACQUER);
}

/** The round foot from its middle out, and the hoop about it, as they are turned: radius and height. */
const FOOT = filleted(
  [
    [0, 0],
    [0.108, 0],
    [0.108, 0.007],
    [0.09, 0.013],
    [0.034, 0.021],
    [0.024, 0.036],
    [0.024, 0.05],
    [0, 0.05],
  ],
  0.004,
);
const HOOP = filleted(
  [
    [0.105, 0],
    [0.1115, 0],
    [0.1115, 0.006],
    [0.105, 0.006],
  ],
  0.002,
);
const TURNED = { seg: 48, support: 0 };

/** A chair on the floor at `place`. Whoever sits in it faces -Z. */
export function addChair(body: Assembly, place: THREE.Matrix4): void {
  const sideways = compose(place, rotate(0, -PI / 2, 0));
  body.add(lathe(FOOT, TURNED), 'black', place);
  body.add(lathe(HOOP, { ...TURNED, closed: true }), 'paint', place);
  body.add(rod([0, 0.045, 0], [0, 0.128, 0], 0.0135, 14), 'steel', place);
  body.add(box(0.1, 0.02, 0.09, 0.006), 'dark', compose(place, translate(0, 0.122, 0)));
  body.add(fromProfile(PAN, 0.158, 0.01), 'plate', sideways);
  body.add(fromProfile(CUSHION, 0.14, 0.009), 'black', sideways);
  body.add(backShell(), 'skin', place);
  body.add(welt(), 'paint', place);
  for (const s of SIDES) {
    const arm: Vec3[] = [
      [s * 0.05, 0.126, 0.01],
      [s * 0.112, 0.126, 0.01],
      [s * 0.112, 0.226, 0.03],
    ];
    body.add(pipe(arm, { r: 0.0075, bend: 0.03, radial: 10 }), 'steel', place);
    body.add(box(0.03, 0.014, 0.15, 0.006), 'black', compose(place, translate(s * 0.112, 0.232, -0.005)));
    body.add(box(0.022, 0.004, 0.142, 0.0015), 'paint', compose(place, translate(s * 0.112, 0.2235, -0.005)));
  }
}
