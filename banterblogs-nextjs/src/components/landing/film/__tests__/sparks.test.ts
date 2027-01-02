import { describe, expect, it } from 'vitest';
import { FPS } from '../../../../../scripts/film/loops.mjs';
import { Glsl } from '../engine/__tests__/runGlsl';
import { TAU } from '../kit';
import { DRAWN_OUT, PACE, WAKE_VERTEX, WIDEST } from '../machines/chimeraforge/probeLight';
import { DUST_REACH, PAD_RADIUS } from '../machines/projectWyvern/common';
import { DUST_VERTEX, SHUTTER, grainsOf } from '../machines/projectWyvern/dust';

// What is as fine as sand: the grains that the rotors blow off the deck, and the
// sparks behind the probe. Seen from anywhere they have to stay that.

const STEPS = 40;

describe('the grit that the rotors blow off the deck', () => {
  const COUNT = 4000;
  /** the highest that any of it hops: half as high as the railing */
  const LOW = 0.09;
  /** where the dashes that run round the rim begin */
  const DASHES = PAD_RADIUS - 0.32;
  const { path, own } = grainsOf(COUNT, DUST_REACH);
  const grains = Array.from({ length: COUNT }, (_, i) => ({
    path: Array.from(path.subarray(i * 4, i * 4 + 4)),
    own: Array.from(own.subarray(i * 4, i * 4 + 4)),
  }));
  // the word that three.js puts in its place
  const shader = new Glsl(DUST_VERTEX.replaceAll('attribute', 'in'));
  const placeOf = (grain: (typeof grains)[number], p: number) => {
    shader.set(grain);
    return shader.call('placeAt', p) as readonly number[];
  };

  it('runs outward over the deck, low, and is gone before the rim', () => {
    for (const grain of grains.slice(0, 60)) {
      let before = 0;
      for (let step = 0; step <= STEPS; step++) {
        const [out, high] = placeOf(grain, step / STEPS);
        expect(out).toBeGreaterThanOrEqual(before);
        expect(high).toBeGreaterThan(0);
        expect(high).toBeLessThan(LOW);
        before = out;
      }
      expect(before).toBeLessThan(DASHES);
    }
  });

  it('lies all round the craft, and not in a patch on one side', () => {
    const SECTORS = 16;
    const held = new Array<number>(SECTORS).fill(0);
    for (const grain of grains) held[Math.floor((grain.path[1] / TAU) * SECTORS)]++;
    const fair = COUNT / SECTORS;
    for (const many of held) expect(Math.abs(many - fair)).toBeLessThan(0.25 * fair);
  });

  it('thins out on its way', () => {
    // each grain at the moment it starts from: as many as there are at any other
    const outs = grains.map((grain) => placeOf(grain, grain.path[0])[0]);
    const thick = (from: number, to: number) => outs.filter((out) => out >= from && out < to).length / (to * to - from * from);
    expect(thick(2.6, DUST_REACH)).toBeLessThan(0.5 * thick(1.7, 2));
  });

  it('is unequal: most of it covers little next to the largest grains', () => {
    const covers = grains.map(({ own: [, size] }) => size * size).sort((a, b) => a - b);
    expect(covers[COUNT / 2]).toBeLessThan(0.15 * covers[COUNT - 1]);
  });

  it('streams: in a loop of 30 pictures a second each grain is drawn over all of the way it has run since the last', () => {
    expect(SHUTTER).toBeGreaterThan(1 / FPS);
  });
});

describe('the trail of the probe', () => {
  it('streams: in a loop of 30 pictures a second each spark is drawn over all of the way it has run since the last', () => {
    expect(DRAWN_OUT).toBeGreaterThan(1 / FPS);
    // and it stays a spark, not a second line
    expect(DRAWN_OUT * PACE.fast).toBeLessThan(0.1);
  });

  it('is a line of the same few pixels, however near the lens comes', () => {
    /** half a pixel, at a distance of 1 */
    const kPixel = 0.0005;
    const shader = new Glsl(WAKE_VERTEX, { kPixel });
    for (const away of [0.2, 0.7, 1.5, 4, 12]) {
      const thinnest = kPixel * away;
      for (const wide of [0, 0.0014, 0.0045]) {
        const half = shader.call('halfAt', wide, away);
        expect(half).toBeGreaterThanOrEqual(thinnest * 0.999);
        expect(half).toBeLessThanOrEqual(WIDEST * thinnest * 1.001);
      }
    }
  });
});
