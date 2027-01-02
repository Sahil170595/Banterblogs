import { Assembly, box, turned, type Vec2, type Vec3 } from '../../kit';
import { DECK, HINGE } from './measures';

// The lights that lead in: small ones along both edges of the approach, with a
// pulse that runs towards the gate, and slow beacons on everything that stands
// out.

const { exp } = Math;

export function addBulb(assembly: Assembly): void {
  assembly.add(box(0.05, 0.02, 0.09, 0.006), 'lamp');
}

export function addBeacon(assembly: Assembly): void {
  const dome = turned(
    [
      [0, 0],
      [0.034, 0],
      [0.034, 0.05, 0.02],
      [0, 0.07],
    ],
    10,
  );
  assembly.add(dome, 'lamp');
}

/** x and z of two lights, one on either edge. */
const pair = (x: number, z: number): Vec2[] => [
  [-x, z],
  [x, z],
];

/** The outer edge of the pier, where the approach begins, and how long the pulse's way is. */
const APPROACH_START = 5.4;
const APPROACH_LENGTH = 10;
/** In front of this z the lights stand on the pier; behind it on the higher kerb of the roadway. */
const PIER_FROM = 1.3;

/** On the pier and in the barrel: along the pier's sides, across its end, and along the roadway. */
const FIXED: readonly Vec2[] = [
  ...[5.25, 4.95, 4.65].flatMap((z) => pair(1.08, z)),
  ...[-3, -2, -1, 0, 1, 2, 3].map((i): Vec2 => [i * 0.3, 5.36]),
  ...Array.from({ length: 10 }, (_, i) => 1.12 - i * 0.58).flatMap((z) => pair(0.755, z)),
];
/** On the drawbridge, in its frame. */
const ON_BRIDGE: readonly Vec2[] = Array.from({ length: 8 }, (_, i) => 0.18 + i * 0.34).flatMap((z) => pair(0.8, z));

/** A row of lights: where each one stands, and how far along the approach. */
interface EdgeLights {
  places: readonly Vec3[];
  along: readonly number[];
}
export const FIXED_LIGHTS: EdgeLights = {
  places: FIXED.map(([x, z]) => [x, DECK + (z > PIER_FROM ? 0.03 : 0.085), z]),
  along: FIXED.map(([, z]) => z),
};
export const BRIDGE_LIGHTS: EdgeLights = {
  places: ON_BRIDGE.map(([x, z]) => [x, 0.135, z]),
  along: ON_BRIDGE.map(([, z]) => z + HINGE[2]),
};

/** Brightness of an edge light at z on the approach: the pulse that runs in towards the gate, over a steady glow. */
export function chase(z: number, time: number): number {
  const STEADY = 0.42;
  const PEAK = 2.1;
  /** ways a second, and how narrow the pulse is */
  const SPEED = 0.32;
  const NARROW = 260;
  const phase = ((APPROACH_START - z) / APPROACH_LENGTH - time * SPEED) % 1;
  const x = (phase < 0 ? phase + 1 : phase) - 0.5;
  return STEADY + PEAK * exp(-x * x * NARROW);
}

/** On the masts, on the pier, on the crown and over the barrel. */
export const BEACONS: readonly Vec3[] = [
  [3.62, 6.26, 0],
  [-3.62, 6.26, 0],
  [1.1, DECK + 0.12, 5.35],
  [-1.1, DECK + 0.12, 5.35],
  [0.5, 4.5, 0],
  [0, 2.26, -4.5],
];

/** Brightness of a beacon: a slow flash, the same for both of a pair. */
export function flash(beacon: number, time: number): number {
  const pairIndex = beacon >> 1;
  const phase = (time * 0.42 + pairIndex * 0.31) % 1;
  return 0.25 + 1.7 * exp(-((phase - 0.5) ** 2) * 70);
}
