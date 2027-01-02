import { ease, span, trackAll, type Key } from '../../kit';

// The craft's way from the pad: it climbs, turns its tail to the lens, leads the
// way out over the band of the galaxy and peels off to the left as the dive begins.

/** Off the place where it hangs over the pad, and radians its nose is turned, tipped down and rolled. */
export interface Attitude {
  x: number;
  y: number;
  z: number;
  yaw: number;
  dip: number;
  roll: number;
}

const { PI } = Math;

/** Against the action. The nose starts out towards the lens, goes round by the right, and leaves by the left. */
const COURSE: readonly Key<readonly [number, number, number, number, number, number]>[] = [
  [0.53, [0, 0, 0, 0, 0, 0]],
  [0.6, [0.1, 0.2, -0.5, 0.35 * PI, 0.06, 0.1]],
  [0.665, [0.35, 0.35, -2.2, 0.9 * PI, 0.26, 0.06]],
  [0.74, [0.8, 0.1, -6.6, 1.0 * PI, 0.36, 0]],
  [0.79, [0.6, -0.2, -10.2, 1.04 * PI, 0.26, -0.35]],
  [0.825, [-2.2, 0.8, -12.8, 1.2 * PI, 0.06, -0.95]],
  [0.86, [-9.5, 4, -13.6, 1.42 * PI, -0.12, -1.1]],
  [0.89, [-19, 8, -13, 1.5 * PI, -0.12, -0.8]],
];
/** From here on it hangs over its pad again. By now the lens has left the pad behind, and this is how it stands in the roll call. */
const HOME = 0.93;

/** The feet are drawn in between these, once it is under way. */
const LEGS_IN = [0.58, 0.68] as const;

const course = trackAll(COURSE);
const HOVER: Attitude = { x: 0, y: 0, z: 0, yaw: 0, dip: 0, roll: 0 };

export function flightAt(action: number): Attitude {
  if (action <= COURSE[0][0] || action >= HOME) return HOVER;
  const [x, y, z, yaw, dip, roll] = course(action);
  return { x, y, z, yaw, dip, roll };
}

/** How far the feet are drawn in, 0 to 1. */
export const legsIn = (action: number): number => (action >= HOME ? 0 : span(action, ...LEGS_IN, ease.inOut));
