import { describe, expect, it } from 'vitest';
import { FORMATS } from '../../../../scripts/film/encode.mjs';
import { finerAt, mostInASecond, tooFast } from '../../../../scripts/film/rate.mjs';
import { restsOf } from '../../../../scripts/film/steps.mjs';

// Where the bytes of a loop go (scripts/film/rate.mjs): both of its ends finer
// than the rest, so that nothing shows where it begins again, and no second of
// it more than a phone's decoder has to take.

const [FPS, FRAMES] = [30, 240];

describe('how long a loop stands still', () => {
  const steps = (before: number, after: number) => Array.from({ length: FRAMES }, (_, i) => (i < before || i >= FRAMES - after ? 0.01 : 2));

  it('is told at its start and at its end', () => {
    expect(restsOf(steps(10, 20), FPS)).toEqual([10, 21]);
    expect(restsOf(steps(0, 0), FPS)).toEqual([0, 1]);
  });

  it('is never more than a second and a half, and that where nothing in it moves', () => {
    expect(restsOf(steps(90, 90), FPS)).toEqual([45, 45]);
    expect(restsOf(Array(FRAMES).fill(0.01), FPS)[1]).toBe(45);
  });
});

describe('the finer ends of a loop', () => {
  const zones = (told: string) => told.replace('zones=', '').split('/').map((zone) => zone.split(/,q=|,/).map(Number));

  it.each([
    [0, 1],
    [10, 21],
    [45, 45],
  ])('follow one another from its first picture to its last, at rest for %i and %i', (before, after) => {
    const [start, sharpening, end] = zones(finerAt(FRAMES, [before, after], { one: 0, finest: 15 }));
    expect(start[0]).toBe(0);
    expect(start[1]).toBeGreaterThan(before);
    expect(sharpening[0]).toBeGreaterThan(start[1]);
    expect(end[0]).toBe(sharpening[1] + 1);
    expect(end[1]).toBe(FRAMES - 1);
    // at rest a picture would be seen to sharpen
    expect(end[0]).toBeLessThan(FRAMES - after);
    expect([start[2], end[2]]).toEqual([15, 15]);
    expect(sharpening[2]).toBeGreaterThan(15);
  });

  // given 0, x265 leaves the last picture coarse, and nothing fails
  it('are asked for in the count of each encoder: x265 begins at one', () => {
    const asked = FORMATS.flatMap(({ args, ends }) => (ends ? [{ isX265: args('parts', '').includes('libx265'), one: ends.one }] : []));
    expect(asked).toEqual([{ isX265: true, one: 1 }, { isX265: false, one: 0 }]);
  });

  it('are counted from one for the encoder that does', () => {
    const [from, to] = ([0, 1] as const).map((one) => zones(finerAt(FRAMES, [10, 21], { one, finest: 16 })));
    expect(to).toEqual(from.map(([first, last, finer]) => [first + 1, last + 1, finer]));
  });
});

describe('the most a loop takes in a second', () => {
  const MEGABIT = 1e6 / 8;

  it('is that of its heaviest second, also across the place where it begins again', () => {
    const sizes = Array.from({ length: FRAMES }, (_, i) => (i < 15 || i >= FRAMES - 15 ? MEGABIT : 0));
    expect(mostInASecond(sizes, FPS)).toBeCloseTo(30e6);
    expect(mostInASecond(Array(FRAMES).fill(MEGABIT / FPS), FPS)).toBeCloseTo(1e6);
  });

  it('is more than a decoder has to take, or not', () => {
    const at = (megabits: number) => Array(FRAMES).fill((megabits * MEGABIT) / FPS);
    expect(tooFast(at(39), FPS, 'L153')).toBe(false);
    expect(tooFast(at(41), FPS, 'L153')).toBe(true);
    expect(tooFast(at(41), FPS, '640029')).toBe(false);
    expect([tooFast(at(63), FPS, '640029'), tooFast(at(63), FPS, '640032'), tooFast(at(169), FPS, '640032')]).toEqual([true, false, true]);
    expect(() => tooFast(at(1), FPS, 'L999')).toThrow('L999');
  });
});
