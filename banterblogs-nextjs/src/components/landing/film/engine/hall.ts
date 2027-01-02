import * as THREE from 'three';
import { thisSite } from '../acts';
import { HALF_PI, TAU, ease, lerp, span, track, type Key } from '../kit';
import { RADIUS, type TunnelRun } from '../machines/archive';
import type { StageLight } from './lightRig';
import type { Placed } from './galaxy/galaxy';
import type { CameraPath } from './path';
import { FILM_END, timedAct } from './timeline';

// The flight down the tunnel of plates. It lies in the dark of the hole. When the
// rim of that has left the picture a light goes on beside the lens and runs ahead of
// it, all the way to the far end, and everything it has passed stays lit. At the end
// of it the reader stays longest: there the sky is on the move by itself.

const act = timedAct('this-site');
const { hall } = thisSite;
const { tunnel, height, distance } = hall;
/** Where the frame of the archive stands in the world. It runs back towards the viewer. */
export const HALL_PLACE = new THREE.Vector3(0, height, -distance);

const FROM = act.at(tunnel.from);
const [SINKS, GONE] = tunnel.sinks.map(act.at);
const AMBIENT = tunnel.ambient.map(act.at);
const timed = (keys: readonly Key<number>[]) => track(keys.map(([k, value]) => [act.at(k), value]));
const light = timed(tunnel.light);
const embers = timed(tunnel.embers);
const GLOWS_FROM = act.at(tunnel.embers[0][0]);
/**
 * The nearest row that is seen in the black disc keeps clear of its rim, where the hot gas is: by less and less, so that
 * none is there that the rim would overtake.
 */
const CLEAR = { first: 1.5, last: 1.15 };
const lamp = { ahead: timed(tunnel.lamp.ahead), power: timed(tunnel.lamp.power) };

/** The plates are there: at first those that are seen in the black disc alone. The others would stand before the stars, black. */
export const isTunnelThere = (u: number): boolean => u > GLOWS_FROM;

const at = new THREE.Vector3();
/**
 * How far down it the lens and the light are, as long as there is anything of it to fly through. shadow: half the angle
 * of the black disc, in radians.
 */
export function runAt(u: number, path: CameraPath, shadow: number): TunnelRun | null {
  if (u >= GONE) return null;
  const lens = -distance - path.hallPositionAt(u, at).z;
  const beyond = u < FROM ? (lerp(CLEAR.first, CLEAR.last, span(u, GLOWS_FROM, FROM)) * RADIUS) / Math.tan(Math.min(shadow, HALF_PI - 1e-3)) : 0;
  return { lens, light: lens - light(u), sunk: span(u, SINKS, GONE, ease.in), embers: { power: embers(u), beyond } };
}

/** The lamp in front of the light, and what falls on the plates besides, which comes up behind it. */
export function lightTunnel(u: number, path: CameraPath, stage: StageLight, shadow: number): StageLight {
  const share = span(u, AMBIENT[0], AMBIENT[1]);
  stage.keyPower *= share;
  stage.rimPower *= share;
  stage.diskPower *= share;
  stage.skyPower *= share;
  const run = runAt(u, path, shadow);
  if (run) {
    stage.core.set(0, height, -distance - run.lens + lamp.ahead(u));
    stage.corePower = lamp.power(u);
  }
  return stage;
}

/** How much of the sky the plates reflect, against how much they would. */
export const reflectedAt = (u: number): number => span(u, AMBIENT[0], AMBIENT[1]);

/**
 * Over the archive the band turns to and fro behind the floor, about the vertical, by so many radians, once in so many
 * seconds: some two pixels a second. At this moment it stands as it was laid out, for the still pictures.
 */
const DRIFTS = { by: 0.03, every: 80, from: 12 };
/** It gets going while the last of the way is flown, and is under way when the picture stands. */
const WAKES = act.at(hall.live[0]);
const turned = new THREE.Matrix3();
const drift = new THREE.Matrix4();

/** Lets the sky of the last picture live: it drifts, and its stars twinkle. */
export function wakeSky(placed: Placed, u: number, time: number): Placed {
  const share = span(u, WAKES, FILM_END);
  placed.twinkles = share;
  if (share > 0) {
    drift.makeRotationY(DRIFTS.by * share * Math.sin((TAU * (time - DRIFTS.from)) / DRIFTS.every));
    placed.frame.premultiply(turned.setFromMatrix4(drift));
  }
  return placed;
}
