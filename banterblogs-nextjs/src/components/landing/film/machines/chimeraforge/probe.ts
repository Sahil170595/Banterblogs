import { Y_TO_X, band, compose, filleted, lathe, track, translate, type Assembly, type Vec2 } from '../../kit';
import type { MaterialKey } from '../../materials/keys';
import { LAST_GATE } from './bed';

// The candidate that runs the gates, and the path it takes.

const { cos, max, min, sin } = Math;

/** A plain instrument about the X axis: a dark turned body, one narrow slit that shows the heat inside, a short bell behind. */
export function addProbe(probe: Assembly): void {
  const SEG = 40;
  const addTurned = (profile: readonly Vec2[], material: MaterialKey) =>
    probe.add(lathe(filleted(profile, 0.006), { seg: SEG, support: 0 }), material, Y_TO_X);
  addTurned(
    [
      [0, -0.3],
      [0.078, -0.3],
      [0.108, -0.23],
      [0.114, -0.06],
      [0.114, 0.095],
      [0.106, 0.1],
      [0, 0.1],
    ],
    'slab',
  );
  addTurned(
    [
      [0, 0.112],
      [0.106, 0.112],
      [0.114, 0.118],
      [0.112, 0.2],
      [0.094, 0.3],
      [0.058, 0.385],
      [0.022, 0.42],
      [0, 0.42],
    ],
    'slab',
  );
  probe.add(band(0.09, 0.0175, 0.03, { seg: SEG }), 'seam', compose(translate(0.106, 0, 0), Y_TO_X));
  for (const [x, r, wide] of [
    [-0.19, 0.109, 0.03],
    [0.235, 0.104, 0.012],
  ]) {
    probe.add(band(r, 0.008, wide, { seg: SEG }), 'steel', compose(translate(x, 0, 0), Y_TO_X));
  }
  const bell: Vec2[] = [
    [0.058, -0.3],
    [0.066, -0.3],
    [0.09, -0.42],
    [0.082, -0.42],
    [0.056, -0.31],
  ];
  // glassy, because the probe's own lamp hangs just behind the bell and must not light it
  probe.add(lathe(filleted(bell, 0.002), { seg: SEG, support: 0, closed: true }), 'glassy', Y_TO_X);
}

/** How far along its track the probe is, against the action: a slow approach, a run at full speed, then out under the Milky Way. */
export const distanceRun = track([
  [0, -10.6],
  [0.122, -7.2],
  [0.25, -5.0],
  [0.34, -3.4],
  [0.516, 2.9],
  [0.629, 9],
  [0.698, 14.5],
  [0.78, 23],
  [1, 50],
]);

/** Behind the last gate the track bends once: where, on what radius, and by how much (radians). */
const BEND = { at: LAST_GATE + 1.0, radius: 10, by: 0.5 };
/** It climbs this much for every radian of the bend. */
const CLIMB = 0.05;

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  /** radians it is turned off the line of the gates */
  yaw: number;
}

/** The place at a distance along the track; 0 is in the middle gate. */
export function onTrack(distance: number): TrackPoint {
  if (distance < BEND.at) return { x: distance, y: 0, z: 0, yaw: 0 };
  const turned = min((distance - BEND.at) / BEND.radius, BEND.by);
  const beyond = max(0, distance - BEND.at - BEND.radius * BEND.by);
  return {
    x: BEND.at + BEND.radius * sin(turned) + beyond * cos(turned),
    y: CLIMB * turned,
    z: BEND.radius * (1 - cos(turned)) + beyond * sin(turned),
    yaw: -turned,
  };
}
