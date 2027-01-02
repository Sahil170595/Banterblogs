import * as THREE from 'three';
import { span } from '../kit';
import type { HoleParams } from './hole/quality';

// Radial blur is what a shutter does when the camera moves towards something:
// none at rest, none sideways. It comes and goes by degrees, whatever the
// camera does: cut off, it turned every star from a dash into a point at once.

const { abs, max, min, tan } = Math;

/** seconds the shutter is open */
const EXPOSURE = 1 / 96;
/** the longest blur, as a share of the distance from its centre */
const LONGEST = { high: 0.028, low: 0.022 };
/** u a second: up to the first the picture counts as still, and from the second on it has all of its blur */
const SLOWEST = [0.02, 0.06] as const;
/** half the stretch of the path, in u, over which the camera's speed is taken */
const STRETCH = 0.004;
/** the share of its motion that goes along the line of sight: none of the blur up to the first, all of it from the second on */
const ALONG = [0.35, 0.6] as const;
/**
 * Over so much of u the blur grows to its longest at the soonest, and goes from there. The camera may turn from one way
 * to another within less: from the last gate to Echo it does in a hundredth.
 */
const COMES = 0.032;
/** how far apart the places are that are looked at for that */
const APART = 0.002;
/** nothing nearer than this counts: the blur would grow without end */
const NEAREST_FOCUS = 2;

export interface Motion {
  u: number;
  /** u a second */
  velocity: number;
  /** distance to what is in focus */
  focus: number;
  camera: THREE.PerspectiveCamera;
  positionAt: (u: number, out: THREE.Vector3) => THREE.Vector3;
}

type Blur = Pick<HoleParams, 'rush' | 'rushCentre'>;

const ahead = new THREE.Vector3();
const behind = new THREE.Vector3();
const heading = new THREE.Vector3();

/**
 * How much of the way at u goes along the line of sight of this camera, in world units to one of u, and less the more of
 * it goes across. `heading` is then the way itself, in the camera's frame.
 */
function goesAlong(u: number, { camera, positionAt }: Motion): number {
  positionAt(u - STRETCH, behind);
  positionAt(u + STRETCH, ahead);
  heading.subVectors(ahead, behind).divideScalar(2 * STRETCH);
  const speed = heading.length();
  const along = abs(heading.transformDirection(camera.matrixWorldInverse).z);
  return speed * along * span(along, ...ALONG);
}

/** The blur of this moment, or none. `share`: how much of the shutter the act wants. */
export function shutterBlur(motion: Motion, high: boolean, share: number): Blur | null {
  const { u, velocity, focus, camera } = motion;
  const quick = abs(velocity);
  // for one unit of the way, as a share of the distance from the centre of the blur
  const exposed = (quick * span(quick, ...SLOWEST) * EXPOSURE) / max(focus, NEAREST_FOCUS);
  const own = goesAlong(u, motion) * exposed;
  if (own === 0) return null;
  const zoom = 1 / tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const rushCentre: Blur['rushCentre'] = [
    0.5 + (((0.5 * zoom) / camera.aspect) * heading.x) / -heading.z,
    0.5 + (0.5 * zoom * heading.y) / -heading.z,
  ];
  const longest = high ? LONGEST.high : LONGEST.low;
  let length = min(longest, own);
  for (let away = APART; away < COMES; away += APART) {
    const more = (longest * away) / COMES;
    for (const near of [u - away, u + away]) length = min(length, goesAlong(near, motion) * exposed + more);
  }
  return { rush: length * share, rushCentre };
}
