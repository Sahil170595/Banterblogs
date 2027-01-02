import * as THREE from 'three';
import { clamp01, lerp, type Vec2 } from '../kit/maths';
import { ROUND } from './galaxy/sagittarius';

// The way of the call to the core: out of a port in the gateway, over to the hole, and with the whirl of gas about that
// round it, clockwise in the picture. It is one curve, which bends towards the hole all along and the more the nearer it
// is. It is laid out in the sky as the lens sees it, in radii of the black disc from the middle of that, and each of its
// points is then put as far off as those of a straight line there are. So it is the same kind of curve in every window,
// however the machine and the hole stand to each other there, and what is nearer than it covers it.

const { atanh, cos, hypot, max, min, sin, sqrt, tan, tanh } = Math;

/** Pieces of the way. */
export const PIECES = 64;

/**
 * Light that is aimed so that it neither gets away from a black hole nor falls in winds onto a circle about it for ever.
 * That way is known: so far round the hole from where it came, it is 2 / (3 tanh²(round / 2 + START) - 1) radii of the
 * circle off. The circle is drawn just outside of the black disc, in radii of that: nothing bright may lie on the disc.
 */
export const CIRCLE = 1.1;
const START = atanh(1 / sqrt(3));
export const offAt = (round: number): number => (2 * CIRCLE) / (3 * tanh(round / 2 + START) ** 2 - 1);
/** the other way round: how far it has come round the hole that far off */
const roundAt = (off: number): number => 2 * (atanh(sqrt((1 + (2 * CIRCLE) / off) / 3)) - START);

/** A port is never on the circle or inside, in radii of that: there is no way there from it. */
const LEAST = 1.05;
/** So far round the hole from the port, in radians, it begins to go out, and is gone. */
const SINKS = { from: 0.35, gone: 4.5 } as const;
/** The pieces go less far round the hole at first, where that is further off: as this power. So none is much longer than a seventh of the disc's radius. */
const EVEN = 1.5;
/** So far off, in units, a thing is as good as in the sky. */
export const AS_GOOD_AS_THERE = 90;

export interface Infall {
  /** its points: where they are in the world, and how long light is on its way there from the port, in units */
  way: THREE.Vector4[];
  /** how far it has gone out at each of them, 0 to 1 */
  sunk: Float32Array;
}

export const createInfall = (): Infall => ({
  way: Array.from({ length: PIECES + 1 }, () => new THREE.Vector4()),
  sunk: new Float32Array(PIECES + 1),
});

/** What the lens sees of the hole. */
export interface Sky {
  camera: THREE.Vector3;
  /** the way to the core of the galaxy */
  core: THREE.Vector3;
  /** half the angle that the black disc there is seen under, in radians */
  shadow: number;
}

/**
 * The line in radii of the disc about its middle: x towards the port, which is `port` off, y clockwise from there.
 * With `tight` at 1 it is the way of light. Less takes it further round before it is there, more takes it there
 * straighter, but never so straight that it would bend away from the hole: its bend has the sign of
 * 1 - tight² (1 - CIRCLE / off), which is least at the port.
 */
function drawn(port: number, tight: number): { places: Vec2[]; rounds: number[] } {
  const start = max(port, LEAST * CIRCLE);
  const from = roundAt(start);
  const pace = min(tight, 1 / sqrt(1 - CIRCLE / start));
  const rounds = Array.from({ length: PIECES + 1 }, (_, i) => SINKS.gone * (i / PIECES) ** EVEN);
  const places = rounds.map((round): Vec2 => {
    const off = offAt(from + pace * round);
    return [off * cos(round), off * sin(round)];
  });
  return { places, rounds };
}

const seen = new THREE.Vector3();
const across = new THREE.Vector3();
const round = new THREE.Vector3();
const point = new THREE.Vector3();

/** Lays the line from a port in the world. */
export function layInfall({ way, sunk }: Infall, port: THREE.Vector3, tight: number, { camera, core, shadow }: Sky): void {
  const near = seen.subVectors(port, camera).length();
  const ahead = seen.dot(core);
  across.copy(seen).addScaledVector(core, -ahead).normalize();
  round.crossVectors(core, across);
  const disc = tan(shadow);
  const { places, rounds } = drawn(seen.dot(across) / ahead / disc, tight);

  let long = 0;
  let late = 0;
  const longs = places.map(([x, y], i) => {
    const [x0, y0] = places[max(i - 1, 0)];
    const piece = hypot(x - x0, y - y0);
    long += piece;
    // seen from afar, light is the slower the nearer it is to the hole: what runs along the line closes up there
    late += piece / (1 - CIRCLE / (ROUND * max(hypot(x, y), CIRCLE)));
    way[i].w = late * disc * near;
    sunk[i] = clamp01((rounds[i] - SINKS.from) / (SINKS.gone - SINKS.from));
    return long;
  });
  places.forEach(([x, y], i) => {
    // along a straight line, one over the distance grows evenly in the picture
    const far = 1 / lerp(1 / near, 1 / AS_GOOD_AS_THERE, longs[i] / long);
    point.copy(core).addScaledVector(across, x * disc).addScaledVector(round, y * disc);
    point.setLength(far).add(camera);
    way[i].set(point.x, point.y, point.z, way[i].w);
  });
}
