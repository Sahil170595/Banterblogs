import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bendAt, EDGE, RADII, ROUND, seenNear, shadowFrom, standsAt } from '../galaxy/sagittarius';
import { LENSING } from '../galaxy/shaders/lensing';
import { marchFragment } from '../galaxy/shaders/march';
import { NEAR_STARS_VERTEX, STARS_VERTEX } from '../galaxy/shaders/stars';
import { SWARM_VERTEX } from '../galaxy/shaders/swarm';
import { bendOf, brightnessAt, imageOf, roundAt, shadowOf, sourceOf, starAt } from './lightPast';
import { ringFrom } from './ringFrom';
import { Glsl, type Cell, type Value } from './runGlsl';

const { degToRad, radToDeg } = THREE.MathUtils;

/** the places the film shows the hole from, and what is about them, in its radii */
const FARS = [4.25, 9.25, 12, 30, 100, 500];
/** degrees from right behind it */
const STARS = [1, 5, 20, 60];
/** Degrees: on a screen of 900 lines a pixel is about a twentieth of one. */
const CLOSE = 0.02;
/** farther than this from the way to the hole, in degrees, nothing is in the picture */
const IN_PICTURE = 72;
/** the share by which the light of a star may be wrong: nobody sees a tenth of that */
const FAINTLY = 0.01;

const within = (value: number, exact: number, most: number, what: string) =>
  expect(Math.abs(value - exact), `${what}: ${value} for ${exact}`).toBeLessThan(most);

describe('light past the hole in the middle of the galaxy', () => {
  it('is what the books say, when it is followed step by step', () => {
    expect(radToDeg(shadowOf(30))).toBeCloseTo(4.88, 2);
    expect(radToDeg(imageOf(0, 30))).toBeCloseTo(16.18, 2);
    // far out, 2 / b and a little
    expect(bendOf(500)).toBeCloseTo(2 / 500 + (15 * Math.PI) / 16 / 500 ** 2, 6);
  });

  it('is bent as much as it should be, from close by the edge to far off', () => {
    for (const b of [EDGE * 1.0001, EDGE * 1.01, 2.8, 3.2, 4, 6, 10, 30, 200]) {
      within(radToDeg(bendAt(b)), radToDeg(bendOf(b)), CLOSE, `at ${b}`);
    }
  });

  it('leaves a black disc of the right size, half of the sky and more from close by', () => {
    for (const far of [1.2, 1.4, ROUND, 2, ...FARS]) {
      within(radToDeg(shadowFrom(far)), radToDeg(shadowOf(far)), CLOSE, `from ${far}`);
    }
    expect(shadowFrom(ROUND)).toBeCloseTo(Math.PI / 2, 5);
  });

  it('makes a ring of what is right behind it, of the right size', () => {
    for (const far of FARS) within(radToDeg(ringFrom(far)), radToDeg(imageOf(0, far)), CLOSE, `from ${far}`);
  });
});

const number = (value: Value | undefined): number => (typeof value === 'number' ? value : NaN);

describe('the shader of the sky past the hole', () => {
  const lens = new Glsl(LENSING);

  it('has every star where its light is seen, and its second image, as bright as they are', () => {
    for (const far of FARS) {
      for (const star of STARS.flatMap((angle) => [angle, -angle])) {
        const [stands, what] = [degToRad(star), `a star at ${star} from ${far}`];
        const image = imageOf(stands, far);
        const exact = radToDeg(image);
        if (exact > IN_PICTURE) continue;
        const gain: Cell = {};
        within(radToDeg(number(lens.call('seenAt', stands, far, 1, gain))), exact, CLOSE, what);
        const light = brightnessAt(image, far);
        within(number(gain.value ?? NaN) / light, 1, FAINTLY, `the light of ${what}`);
      }
    }
  });

  it('knows where the light of every pixel comes from, as the formulas of sagittarius.ts do', () => {
    for (const far of FARS) {
      for (const share of [1.002, 1.05, 1.3, 2, 5]) {
        const seen = shadowFrom(far) * share;
        const exact = sourceOf(seen, far);
        if (radToDeg(seen) > IN_PICTURE || exact === null) continue;
        within(radToDeg(number(lens.call('standsAt', seen, far, 1))), radToDeg(exact), CLOSE, `at ${share} from ${far}`);
        within(radToDeg(standsAt(seen, far)), radToDeg(exact), CLOSE, `at ${share} from ${far}`);
      }
    }
  });

  it('has a star that is not much farther off than the hole where it is seen', () => {
    // how much less it is bent is told by a rule of thumb
    const NEARLY = 0.5;
    for (const far of FARS) {
      for (const off of [24, 60, 200, 2200]) {
        for (const beside of [1.1, 1.4, 2]) {
          const seen = ringFrom(far) * beside;
          const star = starAt(seen, far, off);
          if (radToDeg(seen) > IN_PICTURE || !star || star.stands < 0) continue;
          const share = 1 - (far * star.along) / star.away ** 2;
          if (share <= 0) continue;
          within(radToDeg(number(lens.call('seenAt', star.stands, far, share, {}))), radToDeg(seen), NEARLY, `${off} behind, from ${far}`);
        }
      }
    }
  });
});

describe('a single star', () => {
  /** degrees; what two ways of rounding may differ by */
  const SAME = 0.003;
  const axis = new THREE.Vector3(0.3, -0.8, 0.52).normalize();
  const across = new THREE.Vector3(1, 0, 0).cross(axis).normalize();
  const PIXEL = 1e-3;
  const [throughWindow, pastHole] = (['stars', 'middle'] as const).map((region) => new Glsl(marchFragment({ leaves: 5, isCrisp: true, region })));
  const stars = new Glsl(STARS_VERTEX);
  const toRay = (angle: number, round: number) =>
    axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across.clone().applyAxisAngle(axis, round), Math.sin(angle));

  /** Where the star seen in this direction stands, by the sky behind it. null: the hole is before it */
  function skyAt(sky: Glsl, ray: THREE.Vector3): THREE.Vector3 | null {
    sky.set({ d: ray.toArray(), pixel: PIXEL, open_: 1 });
    sky.call('bend');
    const d = sky.get('d');
    if (sky.get('open_') !== 1 || typeof d !== 'object') return null;
    return new THREE.Vector3(...d);
  }
  function starFor(stands: THREE.Vector3, isSecond: boolean): THREE.Vector3 | null {
    const gain: Cell = {};
    const q = stars.call('seenPast', stands.toArray(), axis.toArray(), 1, isSecond, gain);
    return typeof q !== 'object' || !(Number(gain.value) > 0) ? null : new THREE.Vector3(...q);
  }
  /** Both are told the same, and every image of a star is held against the sky. */
  function compare(sky: Glsl, uniforms: Record<string, Value>, least: number, most: number): number {
    sky.set(uniforms);
    stars.set(uniforms);
    let count = 0;
    for (let i = 0; i < 60; i++) {
      const ray = toRay(least + (most - least) * ((i + 0.5) / 60), i * 2.4);
      const stands = skyAt(sky, ray);
      if (!stands) continue;
      // of the two images, the one on the side of the star is the first
      const isSecond = stands.clone().addScaledVector(axis, -stands.dot(axis)).dot(ray) < 0;
      const seen = starFor(stands, isSecond);
      if (!seen) continue;
      count++;
      within(radToDeg(seen.angleTo(ray)), 0, SAME, `at ${radToDeg(ray.angleTo(axis)).toFixed(1)} degrees`);
    }
    return count;
  }

  it('lies on the sky where that is bent round the hole', () => {
    for (const far of FARS) {
      const hole = [...axis.toArray(), far];
      const count = compare(pastHole, { uHole: hole, uWindow: [0, 0, 1, Math.PI] }, shadowFrom(far) * 1.02, 1.1);
      expect(count, `from ${far}`).toBeGreaterThan(40);
    }
  });

  it('lies on the sky that is seen through the window on the way out', () => {
    for (const half of [0.3, 1, 2]) {
      const count = compare(throughWindow, { uHole: [0, 0, 0, 0], uWindow: [...axis.toArray(), half] }, 0.02, Math.min(half * 0.95, 1.1));
      expect(count, `half of it ${half}`).toBeGreaterThan(25);
    }
  });

  it('is not seen from as near as light can go round the hole: ahead all is black', () => {
    for (const far of [1.2, 1.35, ROUND]) {
      pastHole.set({ uHole: [...axis.toArray(), far], uWindow: [0, 0, 1, Math.PI] });
      for (let angle = 0.05; angle < 1.4; angle += 0.15) expect(skyAt(pastHole, toRay(angle, angle * 9)), `from ${far}`).toBeNull();
    }
  });
});

describe('a star that is near the hole, or goes round it', () => {
  /** from the middle of the black disc, as shares of that, at which its light passes the hole */
  const SHARES = [1.004, 1.03, 1.15, 1.5, 2.2, 4];

  it('is seen where light goes that is followed step by step: behind the hole, beside it, and on its other side', () => {
    let seconds = 0;
    for (const far of [2.5, 4.25, 9.25, 30, 85]) {
      for (const off of [3.4, 6, 12, 40, 400]) {
        for (const share of SHARES) {
          const seen = Math.asin(Math.min(Math.sin(shadowFrom(far)) * share, 1));
          const star = starAt(seen, far, off);
          if (radToDeg(seen) > IN_PICTURE || !star) continue;
          const stands = Math.atan2(star.away * Math.sin(star.stands), star.along - far);
          if (stands < 0) seconds++;
          // close by the edge the light may have gone once more round
          const [once, twice] = [stands, stands - 2 * Math.PI].map((angle) => radToDeg(seenNear(angle, off, far).seen));
          const isTwice = share < 1.1 && Math.abs(twice - radToDeg(seen)) < Math.abs(once - radToDeg(seen));
          within(isTwice ? twice : once, radToDeg(seen), 2 * CLOSE, `${off} off, at ${share} from ${far}`);
        }
      }
    }
    expect(seconds).toBeGreaterThan(20);
  });

  it('is seen before the hole where the same light is seen the other way round', () => {
    // inside the disc it is a rule of thumb: the formulas were made for light that passes the hole
    const NEARLY = 1.2;
    for (const [off, far] of [[3.4, 9.25], [6, 9.25], [12, 85]]) {
      for (const leaves of [100, 130, 160, 172].map(degToRad)) {
        // from the star outwards, to where the lens is
        const lens = starAt(leaves, off, far);
        if (!lens) continue;
        const stands = Math.PI - Math.atan2(lens.away * Math.sin(lens.stands), off - lens.along);
        const seen = Math.asin((Math.sin(leaves) * off * Math.sqrt(1 - 1 / far)) / Math.sqrt(1 - 1 / off) / far);
        const image = seenNear(stands, off, far);
        const isPassing = Math.sin(seen) > Math.sin(shadowFrom(far));
        within(radToDeg(image.seen), radToDeg(seen), isPassing ? 2 * CLOSE : NEARLY, `${off} off, from ${far}`);
        within(radToDeg(image.leaves), 180 - radToDeg(leaves), isPassing ? 0.2 : 3 * NEARLY, `its light, ${off} off`);
      }
    }
  });

  it('is as bright as one that is far behind, where it is far behind, and as if there were no hole, where that is far away', () => {
    for (const star of [5, 20, 60, -5, -20].map(degToRad)) {
      const exact = brightnessAt(imageOf(star, 30), 30);
      within(seenNear(star, 1e5, 30).gain / exact, 1, 0.03, `at ${radToDeg(star)}`);
    }
    for (const stands of [1, 1.8, 2.6]) within(seenNear(stands, 3000, 4000).gain, 1, 0.01, `at ${stands}`);
  });
});

describe('the crowd of stars about the hole', () => {
  const sky = new Glsl(marchFragment({ leaves: 5, isCrisp: true, region: 'middle' }));
  const PIXEL = 1e-3;
  /** seen at this many radii of the black disc: where its light has come from, in degrees, how much of it there is, and how close its stars stand */
  const crowdAt = (far: number, radii: number) => {
    const seen = shadowFrom(far) * radii;
    // the core lies along x
    sky.set({ uHole: [1, 0, 0, far], d: [Math.cos(seen), Math.sin(seen), 0], pixel: PIXEL / far, drawn: 0, ringSlope: 1 });
    const left = number(sky.call('pastHole', [1, 0, 0], far / RADII));
    const [x, y] = sky.get('d') as readonly number[];
    return { left, seen: radToDeg(seen), stands: radToDeg(Math.atan2(y, x)), close: number(sky.get('ringSlope')) };
  };

  it('is cut off sharply at the edge of the black disc: in there is nothing, and no star before it', () => {
    for (const far of [9, 46, 160, 2000]) {
      expect(crowdAt(far, 0.995).left, `from ${far}`).toBe(0);
      expect(crowdAt(far, 1.005).left, `from ${far}`).toBe(1);
    }
  });

  it('is bent about the hole, and ever finer towards its edge', () => {
    for (const far of [20, 46, 160, 2000]) {
      const [edge, near, off, away] = [1.05, 1.4, 4, 40].map((radii) => crowdAt(far, radii));
      expect(edge.close, `from ${far}`).toBeGreaterThan(2 * near.close);
      expect(near.close, `from ${far}`).toBeGreaterThan(off.close);
      expect(off.stands, `from ${far}`).toBeLessThan(off.seen);
      // turned over by the edge: those are its second images
      expect(edge.stands, `from ${far}`).toBeLessThan(0);
      // far beside it all is as it was
      if (far > 100) expect(away.stands / away.seen, `from ${far}`).toBeGreaterThan(0.9);
    }
  });

  it('has no single star before the black disc either: one that is nearer than the hole is not seen there', () => {
    const [stars, far] = [new Glsl(NEAR_STARS_VERTEX), 30];
    stars.set({ uHole: [1, 0, 0, far] });
    const gainOf = (q: readonly number[]) => {
      const gain: Cell = {};
      stars.call('seenAmong', q, [-far, 0, 0], false, gain);
      return number(gain.value);
    };
    expect(gainOf([far / 2, 0.3, 0])).toBe(0);
    expect(gainOf([far / 2, 6, 0])).toBeGreaterThan(0.9);
    // and behind it none is hidden: it is seen beside the disc
    expect(gainOf([2 * far, 3, 0])).toBeGreaterThan(0.9);
  });
});

describe('the hot gas about the hole', () => {
  const swarm = new Glsl(SWARM_VERTEX);
  /** radii of the hole: how far off its grains are, and the brightest of them */
  const OFF = [2.2, 3, 4.5, 8];
  const BRIGHT = 3;
  const seenOf = (round: number, off: number, far: number) => {
    const [seen, gain]: Cell[] = [{}, {}];
    const leaves = number(swarm.call('leavesAt', round, off, far, seen, gain));
    return { leaves, seen: number(seen.value), gain: number(gain.value) };
  };

  it('is seen where its light arrives, behind the hole and before it, and once more by the light that went round', () => {
    /** degrees: the formulas are fits, and the best of them are for light that gets away from the hole */
    const NEARLY = 0.15;
    const counts = { before: 0, behind: 0, again: 0 };
    for (const far of FARS) {
      for (const off of OFF) {
        for (const share of [0.3, 0.7, 0.95, 1.01, 1.05, 1.2, 1.5, 2]) {
          for (const isBefore of [true, false]) {
            const seen = shadowFrom(far) * share;
            const round = off < far || !isBefore ? roundAt(seen, far, off, isBefore) : null;
            if (round === null || round > 2 * Math.PI || radToDeg(seen) > IN_PICTURE / 2) continue;
            counts[isBefore ? 'before' : round > Math.PI ? 'again' : 'behind']++;
            within(radToDeg(seenOf(round, off, far).seen), radToDeg(seen), NEARLY, `${off} off, ${round.toFixed(2)} round, from ${far}`);
          }
        }
      }
    }
    for (const [where, count] of Object.entries(counts)) expect(count, where).toBeGreaterThan(8);
  });

  it('is as bright as it is large in the picture: far from the hole, by the square of the distance', () => {
    const [far, off, round] = [500, 200, 1];
    const away2 = far ** 2 + off ** 2 - 2 * far * off * Math.cos(round);
    within(seenOf(round, off, far).gain * away2, 1, 0.03, 'its light');
  });

  it('is several times brighter and whiter where it comes towards the lens than where it goes away', () => {
    const [comes, goes] = [0.6, -0.6].map((towards) => {
      const shift = number(swarm.call('shiftAt', BRIGHT, towards));
      const [red, , blue] = swarm.call('tintAt', BRIGHT, shift) as readonly number[];
      return { light: number(swarm.call('lightAt', BRIGHT, shift)), warm: red / blue };
    });
    expect(comes.light).toBeGreaterThan(5 * goes.light);
    expect(comes.warm).toBeLessThan(goes.warm / 2);
  });

  it('gets brighter where it comes closer by brighter grains and not by ever more of them, which would run into one stroke', () => {
    const together = [10, 100, 400, 1600].map((light) => light * number(swarm.call('stays', light)));
    for (let i = 1; i < together.length; i++) expect(together[i]).toBeGreaterThan(together[i - 1]);
    // sixteen times the light of each, and still not three times as much of the picture lit
    expect(together[3] / together[1]).toBeLessThan(3);
  });

  it('leaves no stain on the black disc where it goes away from the lens before that', () => {
    const [before, beside] = [0.8, 1.2];
    const [goes, across] = [-0.8, 0].map((towards) => number(swarm.call('shiftAt', BRIGHT, towards)));
    expect(swarm.call('cleared', before, goes)).toBe(0);
    expect(swarm.call('cleared', beside, goes)).toBe(1);
    expect(number(swarm.call('cleared', before, across))).toBeGreaterThan(0.3);
  });

  it('is whiter the nearer it is to the hole: hotter', () => {
    const white = [2.2, 3, 4.5, 8].map((off) => {
      const [red, , blue] = swarm.call('tintAt', off, 1) as readonly number[];
      return blue / red;
    });
    expect(white).toEqual([...white].sort((a, b) => b - a));
    expect(white[0]).toBeGreaterThan(0.55);
    expect(white.at(-1)).toBeLessThan(0.25);
  });

  it('goes round with the clock, as the gas of the real one does', () => {
    // the pole of an orbit is on the side of the lens; x is to the right there and y upwards
    const [toLens, right] = [[0, 0, 1], [1, 0, 0]];
    for (const turn of [0, 0.2, 0.6]) {
      const runs: Cell = {};
      const [x, y] = swarm.call('onOrbit', turn, right, toLens, runs) as readonly number[];
      const [toX, toY] = runs.value as readonly number[];
      expect(x * toY - y * toX).toBeCloseTo(-1, 5);
      const [nextX, nextY] = swarm.call('onOrbit', turn + 0.01, right, toLens, {}) as readonly number[];
      expect((nextX - x) * toX + (nextY - y) * toY).toBeGreaterThan(0.05);
    }
  });

  it('goes round the faster, the nearer it is', () => {
    const [near, far] = [2.5, 6].map((off) => number(swarm.call('roundTakes', off)));
    // as planets do
    expect(far / near).toBeCloseTo((6 / 2.5) ** 1.5, 3);
  });
});
