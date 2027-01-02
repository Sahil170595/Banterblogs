import * as THREE from 'three';
import { compose, ease, lerp, rotate, span, track, trackAll, translate, turnZ, type Key, type Vec3 } from '../../kit';

// The last module comes in from the furnace, half way round the hole, and the
// camera rides behind it. Its way is written about the hole, as the camera's
// is, so that the two keep together between their keys.

const { PI, atan2, cos, hypot, min, sin, tan } = Math;
const DEGREE = PI / 180;

/** Where the wheel stands: distance from the hole, degrees round it, height. The act puts it there. */
export const WHEEL_PLACE = { distance: 24.5, bearing: 143, height: 0.42 } as const;
/** The wheel's own time, in shares of its act: from the first moment it is there until it has gone from the bridge's window. */
export const WHEEL_TIME = { from: -0.3, to: 1.45 } as const;

/** It comes up out of the distance on the camera's right: from a speck on a very wide screen, off the picture on others. */
const COMES = { until: -0.04, from: [0.8, -0.04, 0.6], away: 32, speck: 0.09 } as const;
/** It leaves under the bridge's window sill: to the side alone it would hang in the roof's panes. */
const SINKS = { from: 1.1, to: 1.4, by: 7.5 };

/** How far the whole wheel is from its place, in its own frame. */
export function wheelOffset(progress: number): THREE.Vector3 {
  const size = lerp(COMES.speck, 1, span(progress, WHEEL_TIME.from, COMES.until, ease.inOut));
  const sunk = span(progress, SINKS.from, SINKS.to, ease.in);
  const offset = new THREE.Vector3(...COMES.from).multiplyScalar(COMES.away * (1 / size - 1));
  offset.y -= SINKS.by * sunk;
  return offset;
}

/** The module that is late, the top one, and when it is home. */
export const LATE = 0;
export const DOCKED = 0.372;

/** Its way, as what is still missing to its berth: degrees round the hole, distance from it, height, and a lean (radians). */
const WAY: readonly Key<readonly [bearing: number, distance: number, height: number, lean: number]>[] = [
  [-0.26, [-89.9, 4.7, 2.6, 0.32]],
  [-0.2, [-85.6, 3.45, 1, 0.3]],
  [-0.14, [-80.3, 2.1, -0.25, 0.24]],
  [-0.08, [-72.9, 1.55, -1, 0.15]],
  [0, [-56.5, 1.95, -1.15, 0.06]],
  [0.1, [-37.2, 2.9, -0.55, 0.02]],
  [0.2, [-19.1, 3.3, 0.1, 0.02]],
  [0.27, [-8.8, 2.1, 0.65, 0.01]],
  [0.32, [-2.2, 0.55, 0.75, 0]],
  [0.35, [-0.3, 0.05, 0.42, 0]],
  [DOCKED, [0, 0, 0, 0]],
];
const way = trackAll(WAY);
/** Degrees from its berth at which it starts to fly steadily. */
const STEADY_WITHIN = 20;

/** Turns the wheel's frame into one that stands in the hole, with the wheel at +Z. */
const toHole = (() => {
  const { distance, height } = WHEEL_PLACE;
  return compose(translate(0, height, distance), rotate(atan2(-height, distance)));
})();
const fromHole = toHole.clone().invert();

/** A place about the hole in the wheel's own frame, where its act writes the camera down. */
function seenFromWheel(bearing: number, distance: number, height: number): Vec3 {
  const round = (bearing - WHEEL_PLACE.bearing) * DEGREE;
  return new THREE.Vector3(distance * sin(round), height, distance * cos(round)).applyMatrix4(fromHole).toArray();
}

export interface View {
  /** the lens: degrees round the hole, distance from it, height */
  from: readonly [bearing: number, distance: number, height: number];
  /** degrees it looks to the right of the hole, and up */
  turn: number;
  rise?: number;
  /** how far off its subject is */
  away: number;
}

/** A camera beside the late module: where it is and what it looks at, in the wheel's own frame. */
export function rideAlong({ from: [bearing, distance, height], turn, rise = 0, away }: View): { eye: Vec3; look: Vec3 } {
  const across = away * sin(turn * DEGREE);
  const inward = distance - away * cos(turn * DEGREE);
  const further = bearing + atan2(across, inward) / DEGREE;
  return {
    eye: seenFromWheel(bearing, distance, height),
    look: seenFromWheel(further, hypot(across, inward), height + away * tan(rise * DEGREE)),
  };
}

/** How strongly it burns: hard as it overtakes, off before it touches. */
export const burn = track([
  [-0.24, 1],
  [0.05, 0.8],
  [0.2, 0.55],
  [0.29, 0],
]);

/** How the late module is moved from its berth, in the wheel's frame, and how it leans about its own middle. */
export interface Flight {
  move: THREE.Matrix4;
  lean: THREE.Matrix4;
}

/** Where the late module is at a share of the act; nothing once it is home. */
export function onItsWay(progress: number, time: number): Flight | null {
  if (progress >= DOCKED) return null;
  const [bearing, distance, height, lean] = way(progress);
  // free flight is never quite steady; close to the wheel it is
  const free = min(1, -bearing / STEADY_WITHIN);
  const bob = 0.035 * free * sin(time * 0.9);
  return {
    move: compose(fromHole, rotate(0, bearing * DEGREE), translate(0, height + bob, distance), toHole),
    lean: turnZ(lean + 0.012 * free * sin(time * 0.7)),
  };
}
