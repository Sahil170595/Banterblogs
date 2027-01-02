import type { CornerSpec } from '../../kit';

// The measures of the bridge, in the machine's own units: the hole lies
// towards -Z. The model and the light that falls into it read the same numbers.

export const ROOM = {
  /** z of the forward bulkhead, and how high the middle of its round window is */
  wall: -1.78,
  eye: 0.35,
  /** radii of the window: its opening, and the ring its spokes run in to */
  glass: 1.36,
  clear: 1.04,
  spokes: 8,
  /** z and height of the rail */
  rail: -1.6,
  railHeight: 0.3,
  /** x and z of the person at the rail: against the bright band of the sky, which cuts them out from head to coat */
  figure: [-0.41, -1.49],
  /** how far off the hole is: the distance the act puts the machine at */
  hole: 39,
} as const;

/**
 * The rail: how far it reaches to the sides, its posts, half of what a post is across, the radius of its hand rail and of
 * its wires, and how high those run.
 */
export const RAIL = { reach: 1.5, posts: 6, post: 0.007, bar: 0.011, wire: 0.0028, wires: [0.1, 0.2] } as const;
/** From one post to the next. */
export const RAIL_APART = (2 * RAIL.reach) / (RAIL.posts - 1);

/** A hoop about the window's axis: its inner radius, how thick it is, and from where to where it stands along z, from the bulkhead's face. */
export interface Hoop {
  radius: number;
  thick: number;
  back: number;
  front: number;
}
/**
 * The hoops of the window's frame whose inner faces the light from outside falls on, and the thin lamp round them. The
 * floor mirrors these.
 */
export const HOOPS = {
  ring: { radius: ROOM.glass, thick: 0.04, back: -0.13, front: 0.02 },
  /** the heavy one before it, which has a wider brow */
  brow: { radius: ROOM.glass + 0.03, thick: 0.12, back: -0.02, front: 0.06 },
  lip: { radius: ROOM.glass - 0.012, thick: 0.02, back: -0.24, front: -0.17 },
  /** the one the spokes run in to */
  middle: { radius: ROOM.clear - 0.018, thick: 0.036, back: -0.24, front: -0.16 },
  seam: { radius: ROOM.glass + 0.156, thick: 0.012, back: 0, front: 0.012 },
} as const satisfies Record<string, Hoop>;
/** z of the spokes, from the bulkhead's face */
export const SPOKES_AT = -0.2;

/** The roof is part of a cylinder along Z: its ribs, their radius, and how high its axis lies. */
export const ROOF = { ribs: [-0.42, 0.94, 2.3], radius: 2.5, axis: -0.1 } as const;
export const LAST_RIB = ROOF.ribs[2];

/**
 * The way in: half the width and the height of the hatch, the cut of its upper corners, and where the tunnel starts and
 * ends. While the caption stands the camera is at its end, and only a very wide picture shows its walls.
 */
export const HATCH = { halfWidth: 1.16, height: 1.62, cut: 0.42, rear: 2.44, end: 4.15 } as const;

/**
 * The two frames whose inner faces a very wide picture shows: how far outside the hatch's opening the face lies, and
 * from where, seen from the rear bulkhead, and how deep it is.
 */
export const HATCH_FACES = {
  frame: { inner: 0.02, from: -0.17, depth: 0.34 },
  /** the first frame of the tunnel */
  rib: { inner: -0.035, from: 0.14, depth: 0.24 },
} as const;

/** The hatch's outline, grown by `by` on every side; its lower edge is `sunk` under the floor. */
export function hatchOutline(by: number, sunk = by): CornerSpec[] {
  const { halfWidth, height, cut } = HATCH;
  return [
    [-halfWidth - by, -sunk],
    [halfWidth + by, -sunk],
    [halfWidth + by, height - cut + by * 0.4],
    [halfWidth - cut + by * 0.4, height + by],
    [cut - halfWidth - by * 0.4, height + by],
    [-halfWidth - by, height - cut + by * 0.4],
  ];
}

export interface ScreenPlace {
  x: number;
  /** its height once it has risen on its mast */
  y: number;
  z: number;
  width: number;
  height: number;
  /** radians it is turned towards the middle of the room */
  yaw: number;
}
/** The first two are the large ones, over the other two. */
export const SCREENS: readonly ScreenPlace[] = [
  { x: 1.69, y: 0.93, z: -1.16, width: 0.82, height: 0.615, yaw: -0.2 },
  { x: -1.69, y: 0.93, z: -1.16, width: 0.82, height: 0.615, yaw: 0.2 },
  { x: 1.7, y: 0.36, z: -1.04, width: 0.62, height: 0.465, yaw: -0.24 },
  { x: -1.7, y: 0.36, z: -1.04, width: 0.62, height: 0.465, yaw: 0.24 },
];
