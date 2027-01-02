import { describe, expect, it } from 'vitest';
import type { FilmTier } from '../../types';
import { Resolution } from '../resolution';
import { run as runLoop } from './runLoop';

// The ladder of resolution on screens that are not of 60 a second, with a reader who scrolls, a frame that comes late and
// another program that takes the GPU for a while. resolution.test.ts has its rules one by one.

/**
 * A GPU of `full` ms at the top rung on a screen of `rate`, as restOn() in resolution.test.ts has it, and with motion: speed in
 * u a second. Safari tells the time of a frame in whole ms.
 */
function film({ tier = 'high', inWholeMs = false }: { tier?: FilmTier; inWholeMs?: boolean } = {}) {
  const told = (time: number) => (inWholeMs ? Math.floor(time) : time);
  const resolution = new Resolution({ tier });
  resolution.fit(1);
  resolution.startJudging(0);
  let [now, done, u] = [1000, 0, 6];
  return {
    resolution,
    play(rate: number, full: number, seconds: number, speed = 0) {
      const turn = 1000 / rate;
      const end = now + 1000 * seconds;
      while (now < end) {
        done = Math.max(done, now) + full * resolution.density ** 2 * (0.6 + 0.4 * resolution.glow ** 2);
        const next = now + turn * Math.max(1, Math.ceil((done - now) / turn - 1 - 1e-9));
        u += (speed * (next - now)) / 1000;
        resolution.judge({ ms: told(next) - told(now), now: told(next), u, isMoving: speed > 0 });
        now = next;
      }
      return [resolution.glow, resolution.density];
    },
    late(rate: number) {
      const ms = 2000 / rate;
      now += ms;
      resolution.judge({ ms, now, u, isMoving: false });
    },
  };
}

describe.each([48, 50])('a GPU of 5 ms on a screen of %i a second', (rate) => {
  it('has the best picture after a scroll from one act to the next, if the reader scrolls as the judging starts', () => {
    const { play } = film();
    play(rate, 5, 2, 1);
    expect(play(rate, 5, 60)).toEqual([1, 1]);
  });
  it('keeps it at rest when one frame misses its turn', () => {
    const { play, late } = film();
    expect(play(rate, 5, 10)).toEqual([1, 1]);
    late(rate);
    expect(play(rate, 5, 60)).toEqual([1, 1]);
  });
  it('gets it back after another program had the GPU for five seconds', () => {
    const { play } = film();
    play(rate, 5, 10);
    play(rate, 60, 5);
    expect(play(rate, 5, 300)).toEqual([1, 1]);
  });
});

it.each([47.952, 48, 50, 60])('gets it back in Safari on a screen of %f a second', (rate) => {
  const { play } = film({ tier: 'low', inWholeMs: true });
  play(rate, 5, 10);
  play(rate, 60, 5);
  expect(play(rate, 5, 300)).toEqual([1, 1]);
});

it('keeps its pixels on a screen of 60 however often two frames in a row miss their turn', () => {
  const { resolution, play, late } = film();
  play(60, 5, 10);
  for (let i = 0; i < 5; i++) {
    late(60);
    late(60);
    for (let tenths = 0; tenths < 200; tenths++) {
      play(60, 5, 0.1);
      expect(resolution.density, `${tenths / 10} s after pair ${i + 1}`).toBe(1);
    }
    expect(resolution.glow).toBe(1);
  }
});

describe.each([120, 144])('the whole loop on a screen of %i a second', (rate) => {
  it('sharpens again while the reader stays, after another program had the GPU for five seconds', () => {
    const resolution = new Resolution({ tier: 'high' });
    const { frames } = runLoop({ resolution });
    resolution.startJudging(0);
    frames(10 * rate, 1000 / rate);
    expect(resolution.glow).toBe(1);
    frames(5 * 25, 40);
    expect(resolution.glow).toBeLessThan(1);
    frames(300 * rate, 1000 / rate);
    expect([resolution.glow, resolution.density]).toEqual([1, 1]);
  });
});

it('goes back and forth ever less on a screen of 60 where one rung has just no time', () => {
  for (const full of [21, 24]) {
    const { resolution, play } = film();
    const stepsIn = (minutes: number) => {
      let steps = 0;
      for (let i = 0; i < minutes * 600; i++) {
        const before = resolution.glow;
        play(60, full, 0.1);
        if (resolution.glow !== before) steps++;
      }
      return steps;
    };
    const first = stepsIn(10);
    stepsIn(30);
    expect(stepsIn(10), `a GPU of ${full} ms, ${first} steps in the first ten minutes`).toBeLessThan(first / 2);
  }
});
