import { describe, expect, it } from 'vitest';
import { Glsl } from '../engine/__tests__/runGlsl';
import { COME_BY, clockOf, comeBy } from '../engine/onward';

// What only ever goes one way (engine/onward.ts): on the page it goes by the
// film's time, and in a phone's loop it has come by a whole number of times.

describe('what only ever goes one way', () => {
  const EVERY = [0.48, 1.3529, 2.1647, 2.9];
  const [START, SECONDS, FRAMES] = [12, 8, 240];
  const inLoop = (index: number) => clockOf(START, { time: START + (index * SECONDS) / FRAMES, over: index / FRAMES, seconds: SECONDS });

  it('goes by the time of the film on the page', () => {
    for (const every of EVERY) expect(comeBy(every, clockOf(40.2))).toBeCloseTo(40.2 / every, 9);
  });

  it('starts a loop where the still has it, never goes back, and ends where it started', () => {
    for (const every of EVERY) {
      const at = (index: number) => comeBy(every, inLoop(index));
      expect(at(0)).toBeCloseTo(START / every, 9);
      for (let index = 1; index <= FRAMES; index++) expect(at(index)).toBeGreaterThan(at(index - 1));
      const passed = at(FRAMES) - at(0);
      expect(passed).toBeCloseTo(Math.round(passed), 9);
      // not so much faster or slower that one would see it
      expect(Math.abs(passed / (SECONDS / every) - 1)).toBeLessThan(0.1);
    }
  });

  it('is the same in a shader', () => {
    for (const clock of [clockOf(40.2), inLoop(0), inLoop(100), inLoop(239)]) {
      const shader = new Glsl(COME_BY, { kClock: [...clock] });
      for (const every of EVERY) expect(shader.call('comeBy', 1 / every)).toBeCloseTo(comeBy(every, clock), 3);
    }
  });
});
