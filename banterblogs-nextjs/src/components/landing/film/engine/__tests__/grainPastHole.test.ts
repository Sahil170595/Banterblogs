import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shadowFrom } from '../galaxy/sagittarius';
import { LENSING } from '../galaxy/shaders/lensing';
import { RESOLVE_FRAGMENT } from '../hole/shaders/resolve';
import { ringFrom } from './ringFrom';
import { Glsl, type Texture } from './runGlsl';

// The glow between the stars has a grain as fine as a pixel, which the picture gives it (galaxy/shaders/unfolded.ts). The
// hole bends the light of the stars, and the grain has to go the same way as they do from one frame to the next. Where it
// did not, the bright band fizzed for as long as one scrolled.

/** how many radii off the lens is in one frame of a slow scroll and in the next, and the camera there */
const FRAMES = [
  { u: 9.65, far: [12.2645, 12.0344], proj: [1.2568, 2.0109, 0, 0], pixel: 7.37e-4 },
  { u: 10.415, far: [36.1429, 36.3505], proj: [1.6064, 2.5702, 0, 0], pixel: 5.76e-4 },
  { u: 11.6, far: [30.4852, 30.3141], proj: [1.875, 3, 0, 0], pixel: 4.94e-4 },
] as const;
type Frame = (typeof FRAMES)[number];
/** on a screen of 1350 lines */
const POINT = 1.45;
const LINES = 1350;

/** how the galaxy stands in the picture: the way to its core, to the left of that, and out of its plane */
const turn = new THREE.Matrix3().setFromMatrix4(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)),
);
/** the way to the hole, a little off the middle of the picture */
const axis = new THREE.Vector3(0.06, -0.04, -1).normalize();
const across = new THREE.Vector3(1, 0, 0).cross(axis).normalize();

/** The texture of the grain, each of its texels with a value of its own. */
const TEXELS = 2048;
const texel = (x: number, y: number) => THREE.MathUtils.euclideanModulo(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, 1);
const stardust: Texture = ([u, v]) => {
  const [x, y] = [u, v].map((at) => THREE.MathUtils.euclideanModulo(at, 1) * TEXELS - 0.5);
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const { lerp } = THREE.MathUtils;
  const row = (down: number) => lerp(texel(i, down), texel(i + 1, down), x - i);
  return [lerp(row(j), row(j + 1), y - j)];
};

/** The grain in the picture at an angle from the hole, and so far round it. */
function grainOf({ proj, pixel }: Frame, far: number) {
  // the same letters for the parts of a colour and of a place, which are all that runGlsl.ts knows
  const picture = new Glsl(
    RESOLVE_FRAGMENT.replace(/\.r\b/g, '.x'),
    {
      uCamToWorld: new THREE.Matrix4().elements,
      uFrame: turn.elements,
      uEye: [0, 0, 0],
      uProj: proj,
      uPix: pixel,
      uPoint: POINT,
      uHole: [...axis.clone().applyMatrix3(turn.clone().transpose()).toArray(), far],
    },
    { tStardust: stardust },
  );
  return (seen: number, round: number): number => {
    const ray = axis.clone().multiplyScalar(Math.cos(seen)).addScaledVector(across.clone().applyAxisAngle(axis, round), Math.sin(seen));
    return Number(picture.call('dustIn', [ray.x, ray.y].map((way, i) => ((way / -ray.z) * proj[i]) / 2 + 0.5)));
  };
}
/** Places all round the hole, between two angles from it. */
const placesIn = (from: number, to: number) =>
  Array.from({ length: 240 }, (_, i) => ({ seen: from + (to - from) * ((i * 0.618) % 1), round: i * 2.4 }));
/** How like two rows of numbers are: 1, the same; 0, they have nothing to do with each other. */
function likeness(pairs: readonly (readonly [number, number])[]): number {
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const [a, b] = [0, 1].map((side) => mean(pairs.map((pair) => pair[side])));
  const spread = (side: 0 | 1, middle: number) => Math.sqrt(mean(pairs.map((pair) => (pair[side] - middle) ** 2)));
  return mean(pairs.map(([x, y]) => (x - a) * (y - b))) / (spread(0, a) * spread(1, b));
}

describe('the grain of the glow past the hole', () => {
  const lens = new Glsl(LENSING);

  it.each(FRAMES)('goes with the stars from one frame to the next, at $u', (frame) => {
    const [before, after] = frame.far.map((far) => grainOf(frame, far));
    // from close by the black disc to the edge of the picture
    const pairs = placesIn(shadowFrom(frame.far[0]) * 1.5, Math.atan(1 / frame.proj[1])).map(({ seen, round }) => {
      // where a star that is seen there has gone by the next frame
      const stands = Number(lens.call('standsAt', seen, frame.far[0], 1));
      return [before(seen, round), after(Number(lens.call('seenAt', stands, frame.far[1], 1, {})), round)] as const;
    });
    expect(likeness(pairs)).toBeGreaterThan(0.8);
  });

  it.each(FRAMES)('is as fine where the sky is drawn out into a ring, at $u: drawn out with it, it would be brush strokes', (frame) => {
    // as an angle: twice as far as a star is wide
    const ASIDE = (2 * POINT * 2) / (frame.proj[1] * LINES);
    const grain = grainOf(frame, frame.far[0]);
    const ring = ringFrom(frame.far[0]);
    const places = placesIn(0.9 * ring, 1.1 * ring);
    const away = places.map(({ seen, round }) => [grain(seen, round), grain(seen + ASIDE, round)] as const);
    const roundIt = places.map(({ seen, round }) => [grain(seen, round), grain(seen, round + ASIDE / Math.sin(seen))] as const);
    for (const pairs of [away, roundIt]) expect(Math.abs(likeness(pairs))).toBeLessThan(0.3);
  });
});
