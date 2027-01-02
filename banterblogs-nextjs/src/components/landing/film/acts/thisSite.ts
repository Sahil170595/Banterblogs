import type { Vec3 } from '../kit/maths';
import type { Key } from '../kit/motion';
import type { Aisle } from '../machines/archive/walker';
import type { ActScene, ByShape } from './scene';

/** The camera in the archive's own frame, which runs back towards the viewer. */
export interface HallKey {
  k: number;
  eye: Vec3;
  /** degrees */
  pitch: number;
  yaw: number;
  fov: number;
  /** radians */
  roll: number;
  focus: number;
  aperture: number;
}

/** The far side of the hole: the archive, under the galaxy. */
export interface Hall {
  /** from here on its camera draws the picture: on the way into the hole, where nothing but the galaxy is seen (k) */
  cut: number;
  /** where the archive stands against the origin, from where it is lit (`hallDisk`): above it, and how far in front */
  height: number;
  distance: number;
  tunnel: {
    /** there, and dark, from here on: the rim of the hole has just left the picture (k) */
    from: number;
    /** Before that the seams of its plates glow in the black of the hole, as far as they are seen in that: how strongly (k) */
    embers: readonly Key<number>[];
    /** a light runs down it: how far before the lens it has come (k) */
    light: readonly Key<number>[];
    /** what is seen of it on the walls: a lamp that goes on before the lens, so far ahead and so strong (k) */
    lamp: { ahead: readonly Key<number>[]; power: readonly Key<number>[] };
    /** all other light on the plates comes up behind it, between these (k) */
    ambient: readonly [from: number, to: number];
    /** the plates that are not the archive's own sink away between these, below the picture, and are gone for good (k) */
    sinks: readonly [from: number, to: number];
  };
  /** the tunnel unrolls, and its rows draw together, between these (k) */
  unroll: readonly [from: number, to: number];
  drift: readonly [from: number, to: number];
  /** the edge of which column of plates somebody walks along: where the light is, and the gap behind them */
  aisle: ByShape<Aisle>;
  /** the plate under them lights up between these, as an invitation (k) */
  invites: readonly [from: number, to: number];
  /** the plates come to answer the pointer between these: not before the last of them lies flat (k) */
  live: readonly [from: number, to: number];
  /** the end of each takes in the whole floor, clear of the rail at the right edge of the page; a phone sees its middle */
  camera: ByShape<readonly HallKey[]> & { tablet: readonly HallKey[] };
}

/** An upright frame opens wider, to take in as much of the walls. */
type Shape = 'landscape' | 'portrait';
/**
 * Down the tunnel, along its axis: how far from the archive, how wide the lens is open, and how far it has rolled. It
 * begins in the hole, where only the galaxy is seen and the way it goes does not matter. From where the light comes on it
 * goes slower all the time, and never stops: every plate comes nearer until it is out of the picture.
 */
const DOWN: readonly { k: number; z: number; fov: Record<Shape, number>; roll: number }[] = [
  // never seen: with it everything is on the move already when this camera takes over
  { k: -0.019, z: 92, fov: { landscape: 43, portrait: 56 }, roll: 1.5 },
  { k: 0, z: 90, fov: { landscape: 43, portrait: 56 }, roll: 1.5 },
  { k: 0.056, z: 85, fov: { landscape: 52.6, portrait: 64.6 }, roll: 1.42 },
  { k: 0.112, z: 78, fov: { landscape: 61.2, portrait: 72.4 }, roll: 1.22 },
  { k: 0.168, z: 69, fov: { landscape: 68, portrait: 78.6 }, roll: 0.98 },
  { k: 0.263, z: 54, fov: { landscape: 72, portrait: 82 }, roll: 0.6 },
  { k: 0.368, z: 39, fov: { landscape: 69, portrait: 80 }, roll: 0.26 },
];
const down = (shape: Shape): readonly HallKey[] =>
  DOWN.map(({ k, z, fov, roll }) => ({ k, eye: [0, 0, z], pitch: 0, yaw: 0, fov: fov[shape], roll, focus: 9, aperture: 0 }));

export interface ThisSiteScene extends ActScene {
  hall: Hall;
}

// The plunge. The lens flies into the hole in the middle of the galaxy, whose shadow
// grows until all is black. As its rim leaves the picture a light goes on all about the
// lens: it is in a tunnel of plates, and the light runs ahead down that. At its far end
// is the sky again. The tunnel opens from there back towards the lens, which is still
// on its way, and lies down as a road under the band of the galaxy. What lies ahead at
// the end is the archive, one plate for every report.
// `camera` ends where the flight begins; hall.camera is all the rest.
export const thisSite: ThisSiteScene = {
  id: 'this-site',
  camera: {
    landscape: [
      { k: 0, about: 'hole', eye: [19, 3.6, 397], offset: [0.27, -0.33], fov: 43, roll: -0.07, focus: 20, aperture: 0 },
      { k: 0.06, about: 'hole', eye: [18.1, 3.5, 397.8], offset: [0, 0], fov: 54, roll: -0.09, focus: 19, aperture: 0 },
      { k: 1, about: 'hole', eye: [4.8, 1.2, 410], offset: [0, 0], fov: 62, roll: -0.45, focus: 6, aperture: 0 },
    ],
    portrait: [
      { k: 0, about: 'hole', eye: [24, 4.2, 397], offset: [0, 0], fov: 56, roll: -0.05, focus: 20, aperture: 0 },
      { k: 0.06, about: 'hole', eye: [22.8, 4, 397.8], offset: [0, 0], fov: 65, roll: -0.07, focus: 19, aperture: 0 },
      { k: 1, about: 'hole', eye: [4.8, 1.2, 410], offset: [0, 0], fov: 82, roll: -0.36, focus: 6, aperture: 0 },
    ],
  },
  grade: {
    exposure: [
      [0, 0.95],
      [0.38, 1],
      [1, 1],
    ],
    // hardly any of the shutter: a report's number should stay readable while it goes by, and a star between two plates a point
    rush: [
      [0, 1],
      [0.17, 0.2],
      [1, 0.2],
    ],
    sheen: [
      [0.3, 0.5],
      [0.5, 0.6],
      [0.72, 2.6],
      [0.9, 3],
    ],
    letters: [
      [0.04, 2.4],
      [0.18, 1.8],
      [0.3, 1],
      [0.44, 1],
      [0.7, 1.1],
      [0.95, 1.3],
    ],
    hallDisk: [
      [0.1, 4],
      [0.42, 4],
      [0.55, 5],
      [0.82, 30],
    ],
  },
  light: {
    key: [-0.5, 0.6, 0.6],
    keyPower: 0.3,
    rimPower: 0.4,
    diskPower: 3,
    skyPower: 0.1,
    core: { at: [0, 0, 0], power: 0 },
  },
  hall: {
    cut: 0,
    height: 3.6,
    distance: 28,
    tunnel: {
      from: 0.187,
      embers: [
        [0.112, 0],
        [0.155, 0.55],
        [0.26, 0.55],
        [0.32, 0],
      ],
      light: [
        [0.187, -3],
        [0.3, 98],
      ],
      lamp: {
        ahead: [
          [0.187, 4],
          [0.212, 10],
          [0.3, 14],
        ],
        power: [
          [0.187, 0],
          [0.193, 60],
          [0.2, 90],
          [0.3, 75],
          [0.42, 45],
          [0.56, 0],
        ],
      },
      ambient: [0.2, 0.32],
      sinks: [0.6, 0.668],
    },
    unroll: [0.36, 0.7],
    drift: [0.3, 0.6],
    aisle: { landscape: { column: 7, side: -1 }, portrait: { column: 5, side: 1 } },
    invites: [0.76, 0.85],
    live: [0.79, 0.84],
    camera: {
      landscape: [
        ...down('landscape'),
        { k: 0.474, eye: [0, 0.2, 28], pitch: 0.5, yaw: 0, fov: 63, roll: 0.06, focus: 9, aperture: 1 },
        { k: 0.555, eye: [0, 1.3, 21.8], pitch: 0.8, yaw: 0, fov: 56, roll: 0, focus: 11, aperture: 1 },
        { k: 0.658, eye: [0.8, 4.6, 17.1], pitch: -0.2, yaw: 2, fov: 48.6, roll: 0, focus: 13, aperture: 1 },
        { k: 0.789, eye: [4.2, 5, 14.3], pitch: -13.4, yaw: 12.4, fov: 43.6, roll: 0, focus: 15, aperture: 1 },
        // to the right of the middle: the near rows then lie further left than the hole does, and clear of the rail
        { k: 1, eye: [5.2, 5, 13.2], pitch: -15.7, yaw: 14.9, fov: 42.6, roll: 0, focus: 16, aperture: 1 },
      ],
      tablet: [
        ...down('portrait'),
        { k: 0.474, eye: [0, 0.2, 31], pitch: 1, yaw: 0, fov: 76, roll: 0.06, focus: 9, aperture: 1 },
        { k: 0.555, eye: [0, 2.2, 25], pitch: 2, yaw: 0, fov: 71, roll: 0, focus: 12, aperture: 1 },
        { k: 0.658, eye: [0, 8.6, 20.4], pitch: 1.5, yaw: 0, fov: 67, roll: 0, focus: 16, aperture: 1 },
        { k: 0.789, eye: [0, 8.4, 18], pitch: -19, yaw: 0, fov: 65.4, roll: 0, focus: 19, aperture: 1 },
        { k: 1, eye: [0, 8, 17], pitch: -23, yaw: 0, fov: 65, roll: 0, focus: 20, aperture: 1 },
      ],
      portrait: [
        ...down('portrait'),
        { k: 0.474, eye: [0, 0.2, 28], pitch: 1, yaw: 0, fov: 74, roll: 0.06, focus: 7, aperture: 1 },
        { k: 0.555, eye: [0, 1.3, 20], pitch: 3, yaw: 0, fov: 69, roll: 0, focus: 9, aperture: 1 },
        { k: 0.658, eye: [0, 4.4, 14.2], pitch: 3.4, yaw: 0, fov: 64.5, roll: 0, focus: 11, aperture: 1 },
        { k: 0.789, eye: [0, 2.7, 10.7], pitch: -15.8, yaw: 0, fov: 63.2, roll: 0, focus: 13, aperture: 1 },
        { k: 1, eye: [0, 2.4, 9.9], pitch: -18, yaw: 0, fov: 63, roll: 0, focus: 14, aperture: 1 },
      ],
    },
  },
};
