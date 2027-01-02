import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FilmTier } from '../../types';
import { Galaxy, type Placed } from '../galaxy/galaxy';
import { OVERLAP, SINGLES } from '../galaxy/shaders/apart';
import { marchFragment, type Region } from '../galaxy/shaders/march';
import { CROWD_VERTEX, NEAR_STARS_VERTEX, STARS_VERTEX } from '../galaxy/shaders/stars';
import { SWARM_VERTEX } from '../galaxy/shaders/swarm';
import { SKY_APART, UNFOLD_FRAGMENT } from '../galaxy/shaders/unfolded';
import { pairTarget } from '../hole/passes';
import { RESOLVE_FRAGMENT } from '../hole/shaders/resolve';
import { LADDERS } from '../resolution';
import { Glsl } from './runGlsl';

// On a small GPU, and on any that falls behind, the light of the galaxy is worked out for fewer pixels than the picture
// has. Its stars must not grow with those: they are handed on one by one, and the picture draws them.

type Size = readonly [width: number, height: number];
const WINDOW: Size = [1440, 900];
/** from the smallest stars, as wide as a pixel, to the widest */
const WINDOWS: readonly Size[] = [WINDOW, [1920, 1080], [2160, 1350], [3840, 2160], [1560, 3152]];
const TIERS: readonly FilmTier[] = ['high', 'low'];
type Drawer = Parameters<Galaxy['warm']>[1];
/** Notes what it is asked to draw. */
function createDrawer() {
  const drawn: object[] = [];
  const draw = (pass: object) => void drawn.push(pass);
  const drawer = { draw, drawSlice: draw, compile: async () => {}, run: (work: () => void) => work() };
  return { drawn, drawer: drawer as unknown as Drawer };
}
const createGalaxy = (tier: FilmTier) => {
  const renderer = { getContext: () => ({ flush: () => {} }), setRenderTarget: () => {}, compileAsync: async () => {}, render: () => {} };
  return new Galaxy(renderer as unknown as THREE.WebGLRenderer, tier === 'high', {});
};
/** The sky as each tier hands it on, once it is worked out this finely and seen from so far from home. */
function skyOf(tier: FilmTier, glow: number, away: number, { galaxy, drawer, size: [width, height] } = { galaxy: createGalaxy(tier), drawer: createDrawer().drawer, size: WINDOW }, near: Partial<Placed> = {}) {
  const placed: Placed = {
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
    ...near,
  };
  const camera = new THREE.PerspectiveCamera();
  galaxy.march(drawer, { camera, placed, width, height, time: 0, glow });
  return { galaxy, across: width / galaxy.target.width, down: height / galaxy.target.height };
}
/** at home, and among the dust */
const PLACES = [0, 4];

describe('a star in the glow', () => {
  it.each(TIERS)('is as wide as a pixel of the picture on every rung, however coarse the glow is: tier %s', (tier) => {
    for (const [glow] of LADDERS[tier]) {
      for (const away of PLACES) {
        const { galaxy, across, down } = skyOf(tier, glow, away);
        const widths = galaxy.sky.uWidths.value as THREE.Vector2;
        // pixels of the picture to the width of a star
        expect(across / widths.x, `glow ${glow}`).toBeCloseTo(1);
        expect(down / widths.y, `glow ${glow}`).toBeCloseTo(1);
      }
    }
  });

  it('has a glow about it as fine as the picture on a strong GPU, and a coarser one on a small one', () => {
    for (const away of PLACES) {
      expect(skyOf('high', 1, away).across).toBe(1);
      expect(skyOf('low', 1, away).across).toBeGreaterThan(1.5);
    }
  });

  it.each(TIERS)('is one of those that there are, as long as the glow is as fine as it gets: tier %s', (tier) => {
    for (const away of PLACES) {
      const { across } = skyOf(tier, 1, away);
      const finest = new Glsl(`uniform float uRough;${SINGLES}`, { uRough: across });
      expect(Number(finest.call('perStar')) * across).toBeCloseTo(1, 2);
    }
  });

  it.each(TIERS)('is drawn whole and round: nothing one could see is left out where the picture stops reading, tier %s', (tier) => {
    const UNSEEN = 1 / 50;
    const shader = new Glsl(`uniform float uRough;${OVERLAP}${SINGLES}`);
    const falls = Number(new Glsl(SKY_APART).get('FALLS'));
    for (const size of WINDOWS) {
      for (const [glow] of LADDERS[tier]) {
        for (const away of PLACES) {
          const { galaxy } = skyOf(tier, glow, away, { galaxy: createGalaxy(tier), drawer: createDrawer().drawer, size });
          const { uReach, uWidths } = galaxy.sky;
          const { x, y } = uWidths.value as THREE.Vector2;
          // the nearest that a star can be which is not read: in the next pixel of the light, or over the edge of that
          for (const over of [0, 0.05, 0.1, 0.15]) {
            const far = (Number(uReach.value) - over) * Math.min(x, y);
            const left = Number(shader.call('shareOf', [0.5 + over, 0])) * Math.exp(-falls * far * far);
            expect(left, `${size.join(' x ')}, glow ${glow}`).toBeLessThan(UNSEEN);
          }
        }
      }
    }
  });

  it('has all its light and no more where it goes from one pixel of the light to the next', () => {
    const shader = new Glsl(`uniform float uRough;${OVERLAP}${SINGLES}`);
    const NEXT = [-1, 0, 1];
    for (let x = -0.5; x <= 0.5; x += 0.05) {
      for (let y = -0.5; y <= 0.5; y += 0.05) {
        const shares = NEXT.flatMap((i) => NEXT.map((j) => Number(shader.call('shareOf', [x - i, y - j]))));
        expect(shares.reduce((sum, share) => sum + share), `at ${x}, ${y}`).toBeCloseTo(1, 5);
      }
    }
  });

  it('is never missed for being in a cell smaller than the pixel that looks for it', () => {
    for (const rough of [1.5, 2.2, 3, 4.5]) {
      const coarse = new Glsl(`uniform float uRough;${SINGLES}`, { uRough: rough });
      const [least, share] = [Number(coarse.get('LEAST_CELL')), Number(coarse.call('perStar'))];
      expect(least * share).toBeGreaterThanOrEqual(0.999);
    }
  });

  it('comes out of its four bytes where it stood, as bright and of its colour', () => {
    const sky = new Glsl(SKY_APART);
    const [POWERS, DIMMEST, BLUE, SPANS] = ['POWERS', 'DIMMEST', 'BLUE', 'SPANS'].map((name) => Number(sky.get(name)));
    // in its pixel, and over the edge of it as far as that has a share
    const places = [[-0.31, 0.44], [0.69, -0.66]];
    // as pale and as red as the stars are, and those behind dust
    const tints = [[1, 0.9, 0.74], [1, 0.87, 0.66], [1, 0.63, 0.34], [1, 0.5, 0.2]];
    for (const tint of tints) {
      for (const light of [0.01, 0.2, 1, 9, 40]) {
        for (const at of places) {
          const star = sky.call('starIn', tint.map((part) => part * light), at) as readonly number[];
          const [bright, green, x, y] = star.map((part) => Math.round(part * 255) / 255);
          expect(2 ** (bright * POWERS + DIMMEST) / light).toBeCloseTo(1, 1);
          expect(Math.abs(BLUE * green * green - tint[2])).toBeLessThan(0.06);
          expect(green).toBeCloseTo(tint[1], 2);
          expect((x - 0.5) * SPANS).toBeCloseTo(at[0], 2);
          expect((y - 0.5) * SPANS).toBeCloseTo(at[1], 2);
        }
      }
    }
    expect(sky.call('starIn', [0, 0, 0], [0, 0])).toEqual([0, 0, 0, 0]);
  });

  describe('is not waited for', () => {
    afterEach(() => void vi.useRealTimers());

    it('wherever the lens is: all that draws the sky there has drawn before', async () => {
      vi.useFakeTimers();
      const galaxy = createGalaxy('low');
      const { drawer, drawn } = createDrawer();
      const send = vi.fn((work: () => unknown) => work());
      const sendLater = vi.fn(send.getMockImplementation());
      const queue = { send, sendLater, draw: async (work: () => unknown) => work() } as unknown as Parameters<Galaxy['warm']>[0];
      const before = new Set<object>();
      const isReadyAt = (...at: [away: number, near?: Partial<Placed>]) => {
        for (const pass of drawn.splice(0)) before.add(pass);
        skyOf('low', 1, at[0], { galaxy, drawer, size: WINDOW }, at[1]);
        // the way through the galaxy, and what it found laid out
        expect(drawn).toHaveLength(2);
        return drawn.splice(0).every((pass) => before.has(pass));
      };
      const [HOME, STARS, CORE, MIDDLE] = [[0], [4], [4, { body: 1 }], [7.9, { isWithin: true }]] as const;
      await galaxy.warm(queue, drawer, pairTarget());
      expect([isReadyAt(...HOME), isReadyAt(...STARS)]).toEqual([true, false]);
      await galaxy.warmAway(queue, drawer);
      expect([isReadyAt(...STARS), isReadyAt(...CORE), isReadyAt(...MIDDLE)]).toEqual([true, false, false]);
      // nobody waits for those of the core yet: sent like the others, they would hold up the first machine
      expect(sendLater).not.toHaveBeenCalled();
      send.mockClear();
      const drawnWhenAsked: number[] = [];
      const warm = galaxy.warmCore(queue, drawer, async () => void drawnWhenAsked.push(drawn.length));
      await vi.advanceTimersByTimeAsync(0);
      // the driver is not done with them when it says so
      expect(drawn).toHaveLength(0);
      await vi.runAllTimersAsync();
      await warm;
      expect([send.mock.calls.length, sendLater.mock.calls.length]).toEqual([0, 2]);
      // three.js asks about a program at its first draw, and waits for the GPU, unless it was asked before that
      expect(drawnWhenAsked).toHaveLength(2);
      expect(drawnWhenAsked.every((draws, i) => draws <= i)).toBe(true);
      expect([isReadyAt(...CORE), isReadyAt(...MIDDLE)]).toEqual([true, true]);
    });
  });
});

describe('the shaders of the sky', () => {
  const written: Record<string, string> = {
    'the stars': STARS_VERTEX,
    'the near stars': NEAR_STARS_VERTEX,
    'the crowd': CROWD_VERTEX,
    'the gas': SWARM_VERTEX,
    'light and stars laid out': UNFOLD_FRAGMENT,
    'the picture': RESOLVE_FRAGMENT,
    ...Object.fromEntries((['home', 'stars', 'core', 'middle'] satisfies Region[]).map((region) => [`the way through the galaxy, ${region}`, marchFragment({ leaves: 3, isCrisp: false, region })])),
  };
  const FUNCTION = /\b(?:void|bool|u?int|float|[iu]?vec[234]|mat[234]|[A-Z][a-z]+) (\w+)\([^()]*\) \{/g;
  const UNIFORM = /\buniform (?:highp )?\w+ ([^;]+);/g;

  // a driver refuses what a test without one cannot see, and there are more of them than anybody opens after a change
  it.each(Object.entries(written))('tell of everything before they use it: %s', (_, source) => {
    const text = source.replace(/\/\/[^\n]*/g, '');
    const functions = [...text.matchAll(FUNCTION)].map(({ 0: head, 1: name, index }) => ({ name: `${name}(`, from: index + head.indexOf(name) }));
    const uniforms = [...text.matchAll(UNIFORM)].flatMap(({ 0: line, 1: names, index }) =>
      names.split(/,\s*/).map((name) => ({ name: name.replace(/\[.*/, ''), from: index + line.search(new RegExp(`\\b${name.replace(/\[.*/, '')}\\b`)) })),
    );
    expect(functions.length + uniforms.length).toBeGreaterThan(1);
    const told = new Map<string, number>();
    // one name may have several functions
    for (const { name, from } of [...functions, ...uniforms]) told.set(name, Math.min(from, told.get(name) ?? Infinity));
    for (const [name, from] of told) {
      const first = text.search(new RegExp(`\\b${name.replace('(', '\\(')}`));
      expect(first, `${name} is used before it is there`).toBe(from);
    }
  });
});
