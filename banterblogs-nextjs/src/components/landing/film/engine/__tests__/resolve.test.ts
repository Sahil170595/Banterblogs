import { describe, expect, it } from 'vitest';
import { COMPOSITE_FRAGMENT } from '../hole/shaders/lens';
import { RESOLVE_FRAGMENT } from '../hole/shaders/resolve';
import { Glsl, type Cell, type Value } from './runGlsl';

// Where the picture is put together: the edges of solid things, and the blur of the shutter.

const NOTHING = 'const float NOTHING = 1e9;';
/** a plate up to 0, a gap, and the next plate from there on, in pixels */
const gapOf = (width: number) =>
  new Glsl(`${NOTHING}${RESOLVE_FRAGMENT} float solidAt(vec2 uv) { return uv.x < 0. || uv.x > ${width.toFixed(2)} ? 9. : NOTHING; }`);

describe('light behind an outline', () => {
  it('is not taken from across a thin gap, where the next plate begins', () => {
    const [at, step] = [[1.5, 0], [1, 0]];
    expect(gapOf(2).call('goesOn', at, step)).toBe(false);
    expect(gapOf(3).call('goesOn', at, step)).toBe(false);
    expect(gapOf(40).call('goesOn', at, step)).toBe(true);
  });
});

describe('the fringe of the lens', () => {
  // the same letters for the parts of a colour and of a place, which are all that runGlsl.ts knows
  const lens = new Glsl(COMPOSITE_FRAGMENT.replace(/\.([rgba])\b/g, (_, part: string) => `.${'xyzw'['rgba'.indexOf(part)]}`));
  const METAL = [0.02, 0.02, 0.02];
  const lit = (covered: number) => [9, 8, 7, covered];

  it('takes red and blue from beside a pixel of a solid thing', () => {
    expect(lens.call('fringed', METAL, lit(1), [0, 0, 0.5, 1])).toEqual([9, METAL[1], 0.5].map(Math.fround));
  });

  it('takes no light of a star from an outline that it shines past: that would be a violet dot on the metal', () => {
    for (const covered of [0, 0.25, 0.5, 0.75]) {
      for (const sides of [[lit(covered), lit(1)], [lit(1), lit(covered)]]) {
        expect(lens.call('fringed', METAL, ...sides)).toEqual(METAL.map(Math.fround));
      }
    }
  });
});

describe('the blur of the shutter', () => {
  const PIXELS = [2880, 1800];
  const CENTRE = [0.5, 0.25];
  const lens = new Glsl(COMPOSITE_FRAGMENT);
  const blurredFor = (px: number) => lens.call('blurredBy', [px / PIXELS[0], 0], PIXELS) as number;

  it('sets in over the first pixels of its length, and not at once', () => {
    expect(blurredFor(0)).toBe(0);
    expect(blurredFor(2)).toBe(1);
    for (let px = 0; px < 3; px += 0.1) {
      const more = blurredFor(px + 0.1) - blurredFor(px);
      expect(more, `at ${px} px`).toBeGreaterThanOrEqual(0);
      expect(more, `at ${px} px`).toBeLessThan(0.1);
    }
  });

  it('runs to its centre, begins with nothing, and is never longer than it is asked for', () => {
    const at = [0.9, 0.25];
    const longAt = (rush: number): readonly number[] => {
      lens.set({ uRush: [...CENTRE, rush, 14] });
      return lens.call('rushAt', at) as readonly number[];
    };
    for (const rush of [0, 0.0002, 0.0005, 0.0006, 0.002, 0.028]) {
      const [across, down] = longAt(rush);
      expect(across).toBeLessThanOrEqual(0.4 * rush + 1e-9);
      expect(across).toBeGreaterThanOrEqual(0);
      expect(down).toBe(0);
    }
    expect(longAt(0.0005)[0]).toBe(0);
    expect(longAt(0.00051)[0] * PIXELS[0]).toBeLessThan(0.02);
    expect(longAt(0.028)[0]).toBeGreaterThan(0.4 * 0.027);
  });
});

describe('a pixel that a solid thing covers in part', () => {
  const tapsOf = (light: number, covered: number) => {
    const shader = new Glsl(RESOLVE_FRAGMENT);
    const [sum, weight, share]: Cell[] = [{ value: [0, 0, 0, 0] }, { value: 0 }, { value: 0 }];
    for (let i = 0; i < 4; i++) shader.call('addTap', i < covered ? [light, light, light, 1] : [0, 0, 0, 0], sum, weight, share);
    const all = sum.value as readonly number[];
    return { share: share.value as Value, light: all[0] / all[3] };
  };

  it('is covered as much, however bright that thing is', () => {
    for (const light of [0.1, 1, 8]) {
      for (const covered of [1, 2, 3, 4]) {
        const pixel = tapsOf(light, covered);
        expect(pixel.share, `${covered} of 4 at ${light}`).toBeCloseTo(covered / 4);
        expect(pixel.light).toBeCloseTo(light, 4);
      }
    }
  });
});
