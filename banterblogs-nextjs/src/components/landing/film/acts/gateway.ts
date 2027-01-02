import type { SystemId } from '@/lib/ecosystem';
import type { Vec3 } from '../kit/maths';
import type { Key } from '../kit/motion';
import type { ActScene, ByShape } from './scene';

/** Where one machine stands on the common orbit while it is named. */
export interface Stand {
  /** degrees round the orbit from the point nearest the camera, + to the right */
  at: number;
  /** from the hole */
  distance: number;
  /** off the plane of the orbit */
  height: number;
}

/**
 * What the act says, call by call: the web console, the phone and the five channels call the gateway, the gateway
 * answers, and it calls the core.
 */
export const CALL_STEPS = ['console', 'phone', 'channels', 'answer', 'core'] as const;
export type CallStep = (typeof CALL_STEPS)[number];

/** The light that runs along the true connections. Who calls whom is in engine/links.ts. */
export interface CallsStage {
  /** when each step happens, one after the other (k): a line grows from caller to called, or the gateway opens */
  steps: Readonly<Record<CallStep, readonly [from: number, to: number]>>;
  /** the lines go again between these (k) */
  out: readonly [from: number, to: number];
  /**
   * While it is told, machines that nobody in it calls stand back: how much of their light is left, and how much of
   * their names. They step back between the first two, and are here again between the last two (k).
   */
  aside: {
    at: readonly [number, number, number, number];
    light: number;
    name: number;
  };
  /** where on the gateway the calls arrive, in its frame */
  arrive: Readonly<Record<'jarvis-console' | 'chimeradroid' | 'echo', Vec3>>;
  leave: ByShape<Port>;
}

/**
 * The port in its drum that the call to the core leaves by, where that looks, and how tight the line winds from there:
 * 1 as light does, less wider, more straighter at first (engine/infall.ts)
 */
export interface Port {
  at: Vec3;
  faces: Vec3;
  tight: number;
}

/**
 * How far the machines reach in the wide picture while they stand there, in its heights from its middle, to the right and
 * down. engine/fit.ts finds room for all of it in every window.
 */
export interface Outline {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** the lowest of what stands over the page's words */
  overWords: number;
  /** the rightmost of the gateway, which goes down beside the page's words */
  besideWords: number;
  /** where the line to the gateway's name starts */
  name: readonly [right: number, down: number];
}

export interface LineUp {
  /**
   * Between the first two the lens draws back from the hole past the machines, which come into the picture by its edges.
   * Between the others it flies on at the hole, and they leave by them (k).
   */
  gather: readonly [from: number, to: number];
  leave: readonly [from: number, to: number];
  /**
   * Where it comes to rest (k). All but there at the end of `gather`, it goes on drawing back from then on, ever slower,
   * while the names are read.
   */
  rests: ByShape<number>;
  /** and there it never hangs quite still: with time it goes so far nearer to the hole and further from it, once in so many seconds */
  drifts: ByShape<{ by: number; every: number }>;
  /** how much nearer to the hole it is before the one and after the other: past the last of them */
  passes: ByShape<number>;
  /** degrees the plane of the orbit leans down towards the camera */
  tilt: ByShape<number>;
  /** one size for all, so that they stay true to each other */
  scale: ByShape<number>;
  /** and by how much more or less that is for one of them: a phone at its true size beside a tower would not be read */
  size: Partial<Readonly<Record<SystemId, number>>>;
  /** how much of its light is left to a machine that stands straight behind the hole: from beside it on it gets less */
  behind: number;
  /** and how far the dust has it there, 0 to 1 */
  dust: number;
  /**
   * The light of the hole falls on each from the side where that is in the picture, from so far, and on the nearest so
   * many degrees from behind it as well. On the side that looks away from it this much of all light is gone.
   */
  lit: { from: number; off: number; shade: number };
  /** near enough to show their small parts */
  close: readonly SystemId[];
  stand: ByShape<Readonly<Record<SystemId, Stand>>>;
  outline: Outline;
  /** how far a machine's action has run, or keys for it (k); 1 unless it is here */
  pose: Partial<Readonly<Record<SystemId, number | readonly Key<number>[]>>>;
  /**
   * radians each is turned from facing the camera: `turn`, unless it is in `face`. The handset has to look away, or its
   * glass mirrors the disk as a white patch
   */
  turn: number;
  face: Partial<Readonly<Record<SystemId, number>>>;
  /** light on a machine beyond what falls on all, or keys for it (k): dark metal has to stand out from the dark */
  lift: Partial<Readonly<Record<SystemId, number | readonly Key<number>[]>>>;
  calls: CallsStage;
}

/** A name stands at the end of a short line that leaves its machine at `edge` of its radius, `way` degrees round. */
export interface NamePlace {
  /** degrees on screen: 0 to the right, 90 down */
  way: number;
  edge: number;
}

export interface GatewayScene extends ActScene {
  lineUp: LineUp;
  labels: {
    /** the names come, are here, start to go, are gone (k) */
    at: readonly [number, number, number, number];
    /** the core's own stands in its black disc */
    place: ByShape<Readonly<Record<SystemId, NamePlace>>>;
  };
}

const DRUM = 2.05;
const onDrum = (degrees: number, z: number, radius = DRUM): Vec3 => {
  const angle = (degrees * Math.PI) / 180;
  return [radius * Math.cos(angle), radius * Math.sin(angle), z];
};
/** So far round the drum from its right side, in degrees, that is seen in every window, clear of the lamp on top of it. */
const BEARING = 68;
/** a port so far along the drum (machines/banterpacks/barrel.ts) */
const portAt = (z: number, tight: number): Port => ({ at: onDrum(BEARING, z), faces: onDrum(BEARING, 0, 1), tight });

// The long lens. All nine stand on one tilted orbit round the hole and are named: the
// gateway large in front, the furthest ones small, high and dimmer behind the hole. Light
// runs along the true connections, and the hole's own falls on the side of each that faces
// it. They come in as the lens draws back from the hole in the core of the galaxy, past
// them, and as it flies on at it they grow, part and are left behind. That way is
// lineUp.passes. The first of these keys and the last only turn the lens, so that the
// middle of the orbit is where the hole is in the picture (engine/lensKeys.ts says
// where that is). On an upright screen the first lets the lens go a little under it: there
// the furthest machines would otherwise cross the hole on the way back.
export const gateway: GatewayScene = {
  id: 'gateway',
  camera: {
    landscape: [
      { k: 0.02, about: 'hole', eye: [38, 7, 388], offset: [0, 0], fov: 45, roll: -0.12, focus: 28, aperture: 0 },
      { k: 0.33, about: 'hole', eye: [38, 7, 388], offset: [0, 0.26], fov: 42, roll: 0.01, focus: 28, aperture: 0.4, fits: true },
      { k: 0.7, about: 'hole', eye: [38, 7, 388], offset: [0, 0.26], fov: 42, roll: 0.01, focus: 28, aperture: 0.4, fits: true },
      { k: 0.955, about: 'hole', eye: [38, 7, 388], offset: [0, 0], fov: 36.8, roll: -0.05, focus: 28, aperture: 0 },
    ],
    // the words of a phone cover the lower half: everything is told above them. The camera holds still for it, because
    // the clip dissolves from the end of the sentence to its beginning
    portrait: [
      { k: 0.02, about: 'hole', eye: [70.4, 12.6, 390.5], offset: [0.01, 0.13], fov: 65, roll: -0.14, focus: 48, aperture: 0 },
      { k: 0.33, about: 'hole', eye: [70.4, 12.6, 390.5], offset: [0, 0.52], fov: 57, roll: 0, focus: 48, aperture: 0 },
      { k: 0.7, about: 'hole', eye: [70.4, 12.6, 390.5], offset: [0, 0.52], fov: 57, roll: 0, focus: 48, aperture: 0 },
      { k: 0.955, about: 'hole', eye: [70.4, 12.6, 390.5], offset: [0, 0], fov: 51.5, roll: -0.05, focus: 48, aperture: 0 },
    ],
    tablet: [
      { k: 0.02, about: 'hole', eye: [54, 10, 388], offset: [0, 0.24], fov: 66, roll: -0.14, focus: 44, aperture: 0 },
      { k: 0.33, about: 'hole', eye: [54, 10, 388], offset: [0, 0.28], fov: 50, roll: 0, focus: 44, aperture: 0 },
      { k: 0.7, about: 'hole', eye: [54, 10, 388], offset: [0, 0.28], fov: 50, roll: 0, focus: 44, aperture: 0 },
      { k: 0.955, about: 'hole', eye: [54, 10, 388], offset: [0, 0], fov: 46, roll: -0.05, focus: 44, aperture: 0 },
    ],
  },
  lineUp: {
    gather: [0, 0.33],
    leave: [0.7, 0.97],
    // upright it has to be still by then: a phone's clip dissolves from the end of the sentence to its beginning (scripts/film/loops.mjs)
    rests: { landscape: 0.7, portrait: 0.345, tablet: 0.7 },
    // twice the moment of the stills (MOMENT there), so that in those it is in its place
    drifts: { landscape: { by: 0.12, every: 24 }, portrait: { by: 0, every: 24 } },
    passes: { landscape: 54, portrait: 86, tablet: 60 },
    tilt: { landscape: 14, portrait: 26, tablet: 38 },
    scale: { landscape: 0.6, portrait: 0.72 },
    size: { chimeradroid: 1.4, 'jarvis-console': 1.2, chimeraforge: 0.88 },
    behind: 0.55,
    dust: 0.34,
    lit: { from: 22, off: 12, shade: 0.85 },
    close: ['banterpacks', 'jarvis-console', 'chimeradroid', 'echo'],
    stand: {
      landscape: {
        banterpacks: { at: -15, distance: 17.7, height: 1.1 },
        chimeradroid: { at: -72, distance: 18.5, height: -0.7 },
        echo: { at: -41, distance: 18.2, height: -0.8 },
        'jarvis-console': { at: -110, distance: 18.5, height: -1.6 },
        'chimera-multi-agent': { at: -142, distance: 18.1, height: -0.8 },
        banterhearts: { at: 150, distance: 16.9, height: 0.6 },
        'project-wyvern': { at: 122, distance: 16.5, height: 1 },
        'this-site': { at: 95, distance: 16.3, height: 1.6 },
        chimeraforge: { at: 60, distance: 16.5, height: -0.2 },
      },
      // The story is near and large: the callers down the left side, the gateway under the hole. The others are far
      // behind it, small and down the right edge. All of it is over the page's words, and clear of the shade of its header.
      portrait: {
        banterpacks: { at: 1.5, distance: 39.1, height: 15.7 },
        chimeradroid: { at: -17.5, distance: 30.9, height: 13.2 },
        echo: { at: -12.6, distance: 35.8, height: 10.9 },
        'jarvis-console': { at: -31, distance: 17.3, height: 13.1 },
        'chimera-multi-agent': { at: 165.4, distance: 33.6, height: -7.2 },
        banterhearts: { at: 157.1, distance: 39.6, height: -9.8 },
        'project-wyvern': { at: 151.1, distance: 35.6, height: -13.1 },
        'this-site': { at: 131, distance: 24.6, height: -13.7 },
        chimeraforge: { at: 131.1, distance: 22.2, height: -21.4 },
      },
      // a tablet held upright: the same order, wider apart, with room for a name at each
      tablet: {
        banterpacks: { at: -3, distance: 15, height: 0.9 },
        chimeradroid: { at: -46.7, distance: 16, height: 6.1 },
        echo: { at: -36.4, distance: 16.7, height: 0.3 },
        'jarvis-console': { at: -88.8, distance: 10.4, height: 5.7 },
        'chimera-multi-agent': { at: -158.7, distance: 13.3, height: 0.5 },
        banterhearts: { at: 154.8, distance: 15, height: 0 },
        'project-wyvern': { at: 126.6, distance: 14.3, height: -0.6 },
        'this-site': { at: 91.1, distance: 13.6, height: -1.4 },
        chimeraforge: { at: 57.1, distance: 12.6, height: -4.1 },
      },
    },
    // Chimeradroid is the leftmost, Banterhearts the highest, the gateway the lowest, and Chimeraforge's sled the rightmost, over the words
    outline: { left: -0.714, right: 0.7, top: -0.388, bottom: 0.476, overWords: 0.116, besideWords: -0.092, name: [-0.09, 0.218] },
    pose: {
      // the bridge comes down as it arrives; the iris opens once it has been called
      banterpacks: [
        [0.1, 0],
        [0.34, 0.34],
        [0.51, 0.34],
        [0.58, 0.6],
      ],
      // whole, and before it sinks away
      'chimera-multi-agent': 0.7,
      chimeraforge: 0.39,
      chimeradroid: 0.31,
      'this-site': 0.55,
    },
    turn: 0.35,
    face: {
      banterpacks: -0.75,
      chimeradroid: -0.15,
      // its nearest dish out of the way of the furthest one's call
      echo: -0.1,
      chimeraforge: 0.6,
      'chimera-multi-agent': -0.5,
      'project-wyvern': -0.3,
    },
    lift: {
      banterpacks: [
        [0.51, 1.6],
        [0.57, 2.3],
      ],
      'jarvis-console': 1.6,
      chimeradroid: 1.2,
      echo: 1.3,
      // the darkest of them, and stars behind them
      chimeraforge: 1.4,
      'chimera-multi-agent': 1.5,
    },
    calls: {
      steps: {
        console: [0.395, 0.445],
        phone: [0.425, 0.48],
        channels: [0.465, 0.54],
        answer: [0.52, 0.57],
        core: [0.55, 0.602],
      },
      out: [0.68, 0.73],
      // their names are links all the while: with less, the brightest of the stars behind them take them under 4.5:1
      aside: { at: [0.38, 0.43, 0.58, 0.64], light: 0.3, name: 0.8 },
      arrive: { 'jarvis-console': [-0.3, 0.9, 1.3], chimeradroid: [-0.3, 0.45, 1.3], echo: [-0.3, -0.1, 1.3] },
      // On the last hoop of the drum. A wide window has room for a wide bow beside the hole. In an upright one the port
      // lies under it: on a tablet the line leaves to the left behind the mast there, and on a phone, from a place nearer
      // the middle, between the two masts and their lamps.
      leave: { landscape: portAt(-4.59, 0.7), portrait: portAt(-2.6, 1.1), tablet: portAt(-4.59, 1) },
    },
  },
  labels: {
    at: [0.34, 0.38, 0.68, 0.74],
    place: {
      landscape: {
        banterpacks: { way: 5, edge: 0.8 },
        // these two stand before the star clouds: their names go under them, on black, and lean away from each other
        banterhearts: { way: 104, edge: 0.94 },
        'chimera-multi-agent': { way: 90, edge: 0.8 },
        // over it: its call and the phone are under it
        'jarvis-console': { way: -90, edge: 0.72 },
        chimeraforge: { way: 180, edge: 0.98 },
        echo: { way: 92, edge: 0.97 },
        chimeradroid: { way: -40, edge: 0.36 },
        // clear of the mast of the tower below it
        'project-wyvern': { way: 104, edge: 0.94 },
        'this-site': { way: 90, edge: 0.72 },
      },
      // where no call runs. A phone's page writes the first four, and the core's, over the still (../../rollCallStill.ts)
      portrait: {
        banterpacks: { way: 48, edge: 0.99 },
        'jarvis-console': { way: -56, edge: 0.85 },
        chimeradroid: { way: -90, edge: 0.52 },
        echo: { way: 90, edge: 0.99 },
        banterhearts: { way: -90, edge: 0.95 },
        'chimera-multi-agent': { way: -140, edge: 0.95 },
        chimeraforge: { way: 90, edge: 0.72 },
        'project-wyvern': { way: 90, edge: 0.95 },
        'this-site': { way: 90, edge: 0.95 },
      },
      tablet: {
        banterpacks: { way: 35, edge: 0.9 },
        banterhearts: { way: -12, edge: 0.45 },
        'chimera-multi-agent': { way: -90, edge: 0.8 },
        'jarvis-console': { way: -90, edge: 0.72 },
        chimeraforge: { way: 90, edge: 0.36 },
        echo: { way: 92, edge: 0.97 },
        // over it: beside it the gas about the hole begins
        chimeradroid: { way: -90, edge: 0.62 },
        'project-wyvern': { way: 108, edge: 0.94 },
        'this-site': { way: 90, edge: 0.75 },
      },
    },
  },
  grade: {
    exposure: [
      [0.05, 0.95],
      [0.33, 1.05],
      [0.7, 1.05],
      [0.95, 0.95],
    ],
  },
  light: {
    key: [0, 0.6, 0.8],
    keyPower: 0.9,
    rimPower: 0,
    diskPower: 140,
    // the ring is pale cream, and so is its light
    disk: 0xffdcae,
    skyPower: 0.7,
    core: { at: [0, 0, 0], power: 0 },
  },
};
