import type { SystemId } from '@/lib/ecosystem';
import type { ActId } from '../../acts';
import type { Vec2, Vec3 } from '../kit/maths';
import type { Key } from '../kit/motion';

// What each act is made of, as data. When it runs is in ../../acts.ts, which
// the page reads too. Here k counts from 0 at the act's start to 1 at its end
// (it may lie outside), and u is the position in the whole film.

/** A frame's shape decides which camera is used. */
export interface ByShape<T> {
  landscape: T;
  portrait: T;
  /** for the wider upright frames, where the portrait one is made for a phone's */
  tablet?: T;
}

interface Lens {
  k: number;
  /** where the subject sits in the frame, from its centre: -1 to 1 across and up */
  offset?: Vec2;
  /** degrees, top to bottom */
  fov: number;
  /** radians */
  roll?: number;
  /** distance in focus; left out, it is the subject's */
  focus?: number;
  aperture?: number;
  /**
   * In a wide window this picture is fitted into the room that the page's words leave it: all of the roll call
   * (engine/fit.ts), a machine beside the words of its act (engine/beside.ts)
   */
  fits?: boolean;
}
/** The camera about the hole, which is its subject. */
export interface HoleKey extends Lens {
  about: 'hole';
  eye: readonly [distance: number, height: number, bearingDegrees: number];
}
/** The camera in the frame of the act's machine: +X along the orbit, +Y up, -Z towards the hole. */
export interface MachineKey extends Lens {
  about?: undefined;
  eye: Vec3;
  look: Vec3;
}
export type CameraKey = HoleKey | MachineKey;

export interface SceneLight {
  /** the direction the key light comes from, in the machine's frame */
  key: Vec3;
  keyPower: number;
  /** how much of that power it has, over k: less where the lens goes by the dark side of something large */
  keyShare?: readonly Key<number>[];
  /** the same for the light that draws the edges, where the act wants it from somewhere else than usual (engine/light.ts) */
  rim?: Vec3;
  rimPower: number;
  /** light from the disk, and from the sky */
  diskPower: number;
  skyPower: number;
  /** the colour of the first of these, where it is not the usual orange */
  disk?: number;
  /** a warm light inside the machine, in its frame */
  core: { at: Vec3; power: number };
}

/** The film's normal grade. An act may override any line of it with keys of its own. */
export const GRADE = {
  exposure: 1,
  /** share of its light that the galaxy has behind the machines: less where one would not stand out from its clouds */
  sky: 1,
  /** how far the galaxy stands behind an upright picture as it does behind a wide one (engine/wideSky.ts) */
  wideSky: 0,
  /** share of the shutter that motion blur gets */
  rush: 1,
  /** reflections on the archive's plates, light in their lettering, and light from the disk in the hall */
  sheen: 0.14,
  letters: 1,
  hallDisk: 1,
};
export type GradeName = keyof typeof GRADE;

/** A machine on the orbit round the hole, facing it. */
export interface MachineStage {
  /** distance from the hole, degrees round it, height off its level */
  place: { distance: number; bearing: number; height: number };
  /** radians it is turned further; the camera's keys do not turn with it */
  turn?: number;
  /** its action runs from 0 to 1 between these two (k) */
  action: readonly [from: number, to: number];
  /**
   * It is there only between these two (k), moments when it is out of frame. Beyond them it would hang behind another
   * act. Infinity: until the line-up.
   */
  seen: readonly [from: number, to: number];
  /** It comes on stage dark, and all of its light is there from this k on: for one that is behind something with gaps in it. */
  wakes?: number;
  /** from this k on it goes straight out from the hole, by so many times its distance, not back along the orbit */
  leave?: { from: number; by: number };
}

/** Who needs how much room where an act's words stand beside its machine: for the keys that say `fits`. */
export interface Beside {
  /** px: how wide the words are at the height of the machine that comes nearest to them */
  words: number;
  /** the same of the name among them, in the smallest and the largest type that the window's size gives it */
  name?: Vec2;
  /** how far that comes towards them from the middle of the picture, and how far the machine goes away from them, in its heights */
  towards: number;
  away: number;
}

export interface ActScene {
  id: ActId;
  machine?: MachineStage;
  /** only of a machine that a small window has to move aside for its words (engine/beside.ts) */
  beside?: Beside;
  /** whose light this act has, when it has no machine of its own */
  lit?: SystemId;
  camera: ByShape<readonly CameraKey[]>;
  light: SceneLight;
  grade?: Partial<Record<GradeName, readonly Key<number>[]>>;
}
