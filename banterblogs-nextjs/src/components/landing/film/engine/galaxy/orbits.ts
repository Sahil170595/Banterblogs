import * as THREE from 'three';
import { seenNear } from './sagittarius';

// The bright young stars that go round Sagittarius A*, S2 and the others. They are few, so where each of them is seen is
// worked out here for every picture, and the shader only draws it (shaders/stars.ts). Lengths are in radii of the hole.
//
// Where they are is told from the lens: x is the way to it from the hole, y is to the left of that and z upwards. So no
// change of the flight brings one of them before the words. The lens does turn a little about the hole on the way in,
// and they turn with it, but while it does that the hole is hardly more than a dot.

const { PI, abs, atan2, cos, exp, hypot, max, min, sin, sqrt } = Math;
const { degToRad, smoothstep } = THREE.MathUtils;

/** One ellipse. Its angles are in degrees. */
export interface Orbit {
  /** half its length, and how near to the hole it comes */
  large: number;
  near: number;
  /** where it is nearest: how far from the way to the lens, and where round that */
  away: number;
  round: number;
  /** which way it goes there: 0 along a circle about the way to the lens, or turned so far out of that */
  leans: number;
  /** how far on it is when the film begins, as a share of its time for a round */
  begins: number;
}

/**
 * All unlike, long, and tilted every way, as the real ones are, but for two things. None comes between the lens and the
 * black disc, where words stand. And they are so far on that there is always one that sweeps past while a reader stays, on
 * a phone nearly always. They were searched for with that in mind, and tests hold them to it.
 */
export const ORBITS: readonly Orbit[] = [
  { large: 4.9, near: 3, away: 84, round: 346, leans: 212, begins: 0.29 },
  { large: 4.9, near: 2.9, away: 113, round: 54, leans: 50, begins: 0.68 },
  { large: 5.1, near: 3, away: 84, round: 129, leans: 190, begins: 0.13 },
  { large: 5.4, near: 3.3, away: 115, round: 164, leans: 308, begins: 0.12 },
  { large: 5.4, near: 3.3, away: 83, round: 211, leans: 327, begins: 0.93 },
  { large: 5.8, near: 3.2, away: 110, round: 348, leans: 124, begins: 0.49 },
  { large: 6, near: 3.7, away: 66, round: 288, leans: 146, begins: 0.44 },
  { large: 6.1, near: 3.4, away: 75, round: 85, leans: 217, begins: 0.37 },
  { large: 6.6, near: 3.5, away: 92, round: 48, leans: 305, begins: 0.15 },
  { large: 6.8, near: 4.2, away: 89, round: 355, leans: 120, begins: 0.11 },
  { large: 8.5, near: 3.4, away: 104, round: 175, leans: 303, begins: 0.22 },
  { large: 8.6, near: 3.1, away: 119, round: 213, leans: 118, begins: 0.89 },
  { large: 8.7, near: 3.5, away: 86, round: 260, leans: 227, begins: 0.84 },
  { large: 9.1, near: 3.2, away: 106, round: 290, leans: 235, begins: 0.61 },
  { large: 9.1, near: 3, away: 103, round: 109, leans: 57, begins: 0.29 },
  { large: 9.6, near: 4.1, away: 81, round: 11, leans: 119, begins: 0.02 },
  { large: 9.6, near: 3.8, away: 104, round: 237, leans: 295, begins: 0.46 },
  { large: 10.1, near: 3.9, away: 95, round: 309, leans: 242, begins: 0.66 },
];

/**
 * Seconds for a round at one radius of the hole, if there were one. Farther off it takes as much longer as Kepler says.
 * The hot gas goes by the same clock (ROUND_IN and ROUND_AT in shaders/swarm.ts). In truth it would be minutes.
 */
const ONCE = 2.89;
/** steps to find the place on an ellipse */
const KEPLER = 6;
/** Nothing here goes faster than this, as a share of the speed of light. */
const FASTEST = 0.7;

/** where a star is, and how fast it goes, as a share of the speed of light */
interface Place {
  at: THREE.Vector3;
  runs: THREE.Vector3;
}

export class Star {
  /** the way to where it is nearest, and the way it goes there */
  private readonly out = new THREE.Vector3();
  private readonly on = new THREE.Vector3();
  private readonly long: number;
  private readonly place: Place = { at: new THREE.Vector3(), runs: new THREE.Vector3() };
  /** seconds */
  readonly takes: number;

  constructor(private readonly orbit: Orbit) {
    const { large, near, away, round, leans } = orbit;
    this.long = 1 - near / large;
    this.takes = ONCE * large ** 1.5;
    const [a, r] = [degToRad(away), degToRad(round)];
    this.out.set(cos(a), sin(a) * cos(r), sin(a) * sin(r));
    this.on.set(0, -sin(r), cos(r)).applyAxisAngle(this.out, degToRad(leans));
  }

  /** From the hole, told from the lens. The next call writes over it. */
  placeAt(time: number): Place {
    const { orbit, long, out, on, place, takes } = this;
    const { large, begins } = orbit;
    const share = begins + time / takes;
    const mean = 2 * PI * (share - Math.floor(share));
    let angle = mean + long * sin(mean);
    for (let i = 0; i < KEPLER; i++) angle -= (angle - long * sin(angle) - mean) / (1 - long * cos(angle));
    const flat = sqrt(1 - long * long);
    place.at.copy(out).multiplyScalar(large * (cos(angle) - long)).addScaledVector(on, large * flat * sin(angle));
    const off = place.at.length();
    // as fast as something that falls so far is, for one who hovers there
    const speed = min(sqrt((1 / off - 0.5 / large) * (off / (off - 1))), FASTEST);
    place.runs.copy(on).multiplyScalar(flat * cos(angle)).addScaledVector(out, -sin(angle)).setLength(speed);
    return place;
  }
}

/**
 * The clock of the stars and of the hot gas. In a phone's loop each of them goes back to where the loop began at a moment
 * of its own, so that it has no seam (shaders/round.ts).
 */
export interface Round {
  /** seconds of ambient time */
  time: number;
  /** how much of the loop is over, as a share, and the seconds it lasts */
  over: number;
  seconds: number;
  /** how much light the calls have: they go out before the loop tells its sentence again (engine/links.ts) */
  calls?: number;
}
/** The page has no loop: time goes on. */
export const onAndOn = (time: number): Round => ({ time, over: 0, seconds: 0 });
/** how long a bright star takes to go out before it goes back, and to come up again, as a share of the loop */
const DIMS_IN = 0.06;

/** The time of one of them, and how much of its light it has. own: 0 to 1. */
export function timeOf(own: number, { time, over, seconds }: Round): { time: number; there: number } {
  const at = THREE.MathUtils.lerp(DIMS_IN, 1 - DIMS_IN, own);
  return { time: over > at ? time - seconds : time, there: min(abs(over - at) / DIMS_IN, 1) };
}

/** white with a little warmth in it, or with a little blue */
const WARM = new THREE.Vector3(1.06, 0.96, 0.84);
const PALE = new THREE.Vector3(0.84, 0.95, 1.16);
/**
 * What comes at the lens so fast is brighter and bluer, and what goes from it dimmer and redder. As powers of the shift,
 * and far less than in truth: half of them would be lost while they go.
 */
const SHIFTS = { light: 1, red: -0.12, blue: 0.12 } as const;
/** How bright and how wide the faintest and the brightest are, in the light of the film and in pixels of a screen with 900 lines, from the middle to where most of it is gone. */
const LIGHT = [12, 18] as const;
const WIDE = [1.02, 1.28] as const;
/** From farther off than this they are fainter and smaller, by these powers, and one that is nearer to the lens than the hole is, is brighter and larger. */
const NEAR = { from: 10, light: 0.3, wide: 0.24 } as const;
const NEARER = { light: 0.7, wide: 0.25 } as const;
/** and never brighter than this, whatever the hole does */
const BRIGHTEST = 30;
/** less light than this is none; the second image of most is less */
const LEAST = 1.2;
/** So near the hole, as a share of the way there, they are still one light with all the others, and here they stand alone. */
const APART = { from: 0.006, to: 0.03 } as const;
/** each is seen twice: the second time by the light that went round the other side of the hole */
export const IMAGES = 2 * ORBITS.length;

/** The stars as the lens sees them. */
export class BrightStars {
  private readonly stars = ORBITS.map((orbit) => new Star(orbit));
  /** for the shader: the way to each image in the frame of the galaxy, and how wide it is; 0: it is not seen */
  readonly ways = Array.from({ length: IMAGES }, () => new THREE.Vector4());
  /** its light */
  readonly lights = Array.from({ length: IMAGES }, () => new THREE.Vector3());
  /** the lens, and what is x, y and z here in the frame of the galaxy */
  private readonly lens = new THREE.Vector3();
  private readonly frame = new THREE.Matrix4();
  private readonly toLens = new THREE.Vector3();
  private readonly left = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly leaves = new THREE.Vector3();

  /** from: where the lens is from the hole, in the frame of the galaxy and in radii of the hole. Never right above it. */
  see(from: THREE.Vector3, round: Round): void {
    const { lens, frame, toLens, left, up, side, leaves, stars, ways, lights } = this;
    const far = from.length();
    lens.set(far, 0, 0);
    toLens.copy(from).divideScalar(far);
    left.set(0, 0, 1).cross(toLens).normalize();
    frame.makeBasis(toLens, left, up.crossVectors(toLens, left));
    const closeness = min(NEAR.from / far, 1);
    stars.forEach((star, i) => {
      const rank = (i * 0.618034) % 1;
      const { time, there } = timeOf(rank, round);
      const { at, runs } = star.placeAt(time);
      const off = at.length();
      // from the way through the hole and on
      const beside = max(hypot(at.y, at.z), 1e-6);
      side.set(0, at.y, at.z).divideScalar(beside);
      const stands = atan2(beside, -at.x);
      const away = at.distanceTo(lens);
      const isPale = i % 3 !== 0;
      const nearer = far / away;
      const light =
        there *
        THREE.MathUtils.lerp(...LIGHT, rank) *
        closeness ** NEAR.light *
        nearer ** NEARER.light *
        smoothstep(off / far, APART.from, APART.to);
      const wide = THREE.MathUtils.lerp(...WIDE, rank) * closeness ** NEAR.wide * nearer ** NEARER.wide;
      for (const second of [0, 1]) {
        const sign = second ? -1 : 1;
        const image = seenNear(sign * stands, off, far);
        // the way that light goes when it leaves the star
        leaves.copy(at).multiplyScalar(cos(image.leaves) / off);
        leaves.addScaledVector(side, sign * cos(stands) * sin(image.leaves));
        leaves.x += sign * sin(stands) * sin(image.leaves);
        const shift = sqrt(1 - runs.lengthSq()) / (1 - runs.dot(leaves));
        const arrives = light * image.gain * shift ** SHIFTS.light;
        const shown = max(BRIGHTEST * (1 - exp(-arrives / BRIGHTEST)) - LEAST, 0);
        const way = ways[2 * i + second];
        way.w = shown > 0 ? wide : 0;
        if (!shown) continue;
        const { x, y, z } = leaves.set(-cos(image.seen), 0, 0).addScaledVector(side, sign * sin(image.seen)).applyMatrix4(frame);
        way.set(x, y, z, wide);
        const tint = isPale ? PALE : WARM;
        lights[2 * i + second].set(tint.x * shift ** SHIFTS.red, tint.y, tint.z * shift ** SHIFTS.blue).multiplyScalar(shown);
      }
    });
  }
}
