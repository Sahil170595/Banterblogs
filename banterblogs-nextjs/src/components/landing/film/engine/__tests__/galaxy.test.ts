import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { thisSite } from '../../acts';
import { Galaxy, clearFrom, glowFrom, type Placed } from '../galaxy/galaxy';
import { RADII } from '../galaxy/sagittarius';
import { designFragment } from '../galaxy/shaders/maps';
import { marchFragment, type Region } from '../galaxy/shaders/march';
import { SIZES } from '../galaxy/sizes';
import { heightsFor } from '../hole/galaxy';
import type { PassRenderer } from '../hole/passes';
import { LensFlight } from '../lensFlight';
import { CameraPath } from '../path';
import { LADDERS } from '../resolution';
import { FILM_END, timedAct } from '../timeline';
import { Glsl } from './runGlsl';

const PIXEL = 1 / 1200;
const MOST = 64;
const seen = (away: number, opens: number) => {
  const eye = new THREE.Vector3(0.2, 0.1, 1).setLength(away);
  // the plane opens to the lens by so many degrees
  const towards = eye.clone().normalize();
  const across = new THREE.Vector3(0, 1, 0).cross(towards).normalize();
  const axis = across.applyAxisAngle(towards, 1).applyAxisAngle(towards.clone().cross(across), -opens * THREE.MathUtils.DEG2RAD);
  expect(Math.asin(axis.dot(towards))).toBeCloseTo(opens * THREE.MathUtils.DEG2RAD);
  return heightsFor(MOST, eye, axis, PIXEL);
};

describe('the heights the reflected galaxy is read at', () => {
  it('are all of them from near and along the plane, where each would show as a line', () => {
    expect(seen(9, 25)).toBe(MOST);
    expect(seen(9, 0)).toBe(MOST);
  });

  it('are fewer from afar and from above, but never too few', () => {
    expect(seen(46, 36)).toBeLessThan(MOST * 0.65);
    expect(seen(4000, 89)).toBeGreaterThan(MOST * 0.55);
  });

  it('grow in number as the camera comes nearer', () => {
    const counts = [40, 20, 15, 12, 9].map((away) => seen(away, 25));
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
  });
});

describe('the old stars about the core', () => {
  it('shine alike to its left and its right, and are numbers on both sides on every GPU', () => {
    const maps = new Glsl(designFragment('light'));
    for (const along of [0.5, 5, 12, 30]) {
      const [left, right] = [along, -along].map((degrees) => maps.call('oldAt', degrees, -1.5));
      expect(left).toEqual(right);
    }
    const [near, far] = [1, -20].map((degrees) => (maps.call('oldAt', degrees, 0) as readonly number[])[0]);
    expect(near).toBeGreaterThan(5 * far);
  });
});

const renderer = { getContext: () => ({ flush: () => {} }) } as unknown as THREE.WebGLRenderer;
const drawerWith = (draw: PassRenderer['draw']) => ({ draw, drawSlice: () => {} }) as unknown as PassRenderer;

describe('the sky, as it is drawn for the lens', () => {
  const [WIDTH, HEIGHT] = [1440, 900];
  const CUT = timedAct('this-site').at(thisSite.hall.cut);
  /** seconds after which the sky behind the hole has swayed as far as it goes */
  const SWAYED = 11.5;
  /** two directions no farther apart than this, in radians, are one */
  const SAME = 1e-9;
  const { leaves, crisp } = SIZES.high;
  const programFor = (region: Region) => marchFragment({ leaves, isCrisp: crisp, region });
  const camera = new THREE.PerspectiveCamera();

  /** The film in a window: what draws its sky at u. */
  const filmIn = (width: number, height: number) => {
    const [path, flight, galaxy] = [new CameraPath(), new LensFlight(), new Galaxy(renderer, true, {})];
    path.layout(width / height);
    flight.layout(width / height, path, CUT, height);
    let drawn: THREE.RawShaderMaterial | null = null;
    const drawer = drawerWith(({ material }, target) => void (target === galaxy.target && (drawn = material)));
    const drawnAt = (u: number) => {
      path.pose(camera, u);
      const placed = flight.at(u, camera);
      galaxy.march(drawer, { camera, placed, width, height, time: SWAYED, glow: 1 });
      if (!drawn) throw new Error(`no sky at ${u}`);
      return drawn;
    };
    return { flight, drawnAt };
  };
  const { flight, drawnAt } = filmIn(WIDTH, HEIGHT);

  it('is that of the shortest program where the film begins, and nothing of the hole is in it', () => {
    const { fragmentShader, uniforms } = drawnAt(0);
    expect(fragmentShader).toBe(programFor('home'));
    expect(uniforms.uWithin.value).toBe(false);
    expect(uniforms.uHole.value.w).toBe(0);
    expect(uniforms.uGas.value).toBe(0);
  });

  it.each([
    { u: 9.25, gas: 1 },
    { u: 9.8, gas: 1 },
    // all but through the hole
    { u: 12.06, gas: 0 },
  ])('is all far off in the middle, and has the hole where the core is, with so much gas about it: at $u, $gas', ({ u, gas }) => {
    const { fragmentShader, uniforms } = drawnAt(u);
    expect(fragmentShader).toBe(programFor('middle'));
    expect(uniforms.uWithin.value).toBe(true);
    expect(uniforms.uGas.value).toBe(gas);
    // that sky is drawn the other way round and sways, and the hole may do neither
    const { x, y, z } = uniforms.uHole.value;
    const hole = new THREE.Vector3(x, y, z).applyMatrix3(uniforms.uFrame.value);
    expect(hole.distanceTo(flight.coreFor(u, camera))).toBeLessThan(SAME);
  });

  const WINDOWS = [[1440, 900], [2560, 1080], [820, 1180], [390, 844]] as const;
  const STEP = 0.004;
  it.each(WINDOWS)('has all there is to see in the program that draws it, all through the film in a window of %s by %s', (width, height) => {
    const film = filmIn(width, height);
    const regions = new Map((['home', 'stars', 'core', 'middle'] as const).map((region) => [programFor(region), region]));
    const met: (Region | undefined)[] = [];
    for (let u = 0; u < FILM_END + STEP; u += STEP) {
      const at = Math.min(u, FILM_END);
      const { fragmentShader, uniforms } = film.drawnAt(at);
      const region = regions.get(fragmentShader);
      const { uBody, uHole, uWindow, uWithin, uEye } = uniforms;
      const isNearCore = region === 'core' || region === 'middle';
      if (isNearCore) expect(uWindow.value.w, `the window at ${at}`).toBeGreaterThanOrEqual(Math.PI);
      else expect([uBody.value, uHole.value.w], `the crowd and the hole at ${at}`).toEqual([0, 0]);
      expect(uWithin.value, `in the middle at ${at}`).toBe(region === 'middle');
      if (region === 'home' || region === 'middle') expect(uEye.value.length(), `away from home at ${at}`).toBeLessThan(1e-8);
      // the acts before that do not wait for the two (readiness.ts)
      if (isNearCore) expect(at).toBeGreaterThan(timedAct('chimera').from);
      if (met.at(-1) !== region) met.push(region);
    }
    expect(met).toEqual(['home', 'stars', 'core', 'middle', 'stars', 'home']);
  });
});

describe('the glow of the galaxy', () => {
  const [WIDTH, HEIGHT] = [1920, 1080];
  // nothing is drawn: it is the size of its picture that a GPU pays for
  const drawer = drawerWith(() => {});
  const placedAt = (away: number): Placed => ({
    eye: new THREE.Vector3(away, 0, 0),
    frame: new THREE.Matrix3(),
    from: null,
    isWithin: false,
    words: 0,
    twinkles: 0,
    sky: 1,
    heart: 0,
    body: 0,
    window: { way: new THREE.Vector3(0, 0, 1), half: Math.PI },
  });

  it.each(['high', 'low'] as const)('costs less on every rung that a slow GPU goes down, at the %s tier', (tier) => {
    const galaxy = new Galaxy(renderer, tier === 'high', {});
    const camera = new THREE.PerspectiveCamera();
    // at home, and among the dust
    for (const away of [0, 4]) {
      const areas = LADDERS[tier].map(([glow, pixels]) => {
        galaxy.march(drawer, { camera, placed: placedAt(away), width: WIDTH * pixels, height: HEIGHT * pixels, time: 0, glow });
        return galaxy.target.width * galaxy.target.height;
      });
      areas.slice(1).forEach((area, i) => expect(area / areas[i], `rung ${i + 1}`).toBeLessThan(0.95));
    }
  });
});

describe('the gas before the black disc', () => {
  it('leaves the words alone, which are as large in a low window as in a high one', () => {
    const [laptop, low, lowest] = [900, 600, 480].map((height) => {
      const [path, flight] = [new CameraPath(), new LensFlight()];
      path.layout(1.6);
      flight.layout(1.6, path, 11.7, height);
      const { words } = flight.at(9.8, new THREE.PerspectiveCamera());
      return { words, clear: clearFrom(1.6, words) };
    });
    expect(laptop.clear).toBeGreaterThan(laptop.words);
    expect(low.clear).toBe(low.words);
    expect(low.words).toBeCloseTo(1.5 * laptop.words, 6);
    // some of it always passes before the rim, or that were a hole punched in it
    expect(lowest.clear).toBeLessThan(0.95);
  });
});

describe('the glow between the stars of the core', () => {
  /** the hole is black against it, and seen as such, once its disc is this many radii of it off, and it is about a dot here */
  const [DISC, DOT] = [280, 2000];

  it('is all there while the hole is less than a dot, and gone when that is a disc, or it were a grey card with a hole in it', () => {
    expect(glowFrom(3)).toBe(1);
    expect(glowFrom(DOT / RADII)).toBeGreaterThan(0.85);
    expect(glowFrom(DISC / RADII)).toBeLessThan(0.01);
    expect(glowFrom(9 / RADII)).toBe(0);
  });

  it('goes little by little, by shares of the way that is left', () => {
    const steps = Array.from({ length: 80 }, (_, i) => glowFrom(2 * 0.95 ** i));
    steps.slice(1).forEach((glow, i) => {
      expect(glow).toBeLessThanOrEqual(steps[i]);
      expect(steps[i] - glow).toBeLessThan(0.05);
    });
  });
});
