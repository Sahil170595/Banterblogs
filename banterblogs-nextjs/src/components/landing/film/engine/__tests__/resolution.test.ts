import { describe, expect, it } from 'vitest';
import { LADDERS, Resolution, bestDensity, type FrameReport } from '../resolution';

const WARM = 12;
const QUIET = 0.5;

/** One adaptive film: feeds it frames that take so many ms each, and tells what it made of them. */
function run(tier: 'high' | 'low', { density }: { density?: number } = {}) {
  const resolution = new Resolution({ tier, density });
  resolution.fit(1);
  resolution.startJudging(0);
  let now = 1000;
  const feed = (ms: number, frames: number, over: Partial<FrameReport> = {}) => {
    let remade = 0;
    for (let i = 0; i < frames; i++) {
      now += ms;
      if (resolution.judge({ ms, now, u: QUIET, isMoving: true, ...over })) remade++;
    }
    return remade;
  };
  return { resolution, feed };
}
const glowOf = (tier: 'high' | 'low', rung: number) => LADDERS[tier][rung][0];

describe('the density a canvas gets', () => {
  it("is the device's own on a strong GPU, up to a limit", () => {
    expect(bestDensity(1, true, 1440, 900)).toBe(1);
    expect(bestDensity(3, true, 1440, 900)).toBe(1.5);
  });

  it('is limited by the pixels there would be on a small one', () => {
    expect(bestDensity(2, false, 390, 844)).toBe(1.5);
    expect(bestDensity(2, false, 1440, 900)).toBe(1);
    const large = bestDensity(2, false, 2560, 1440);
    expect(2560 * 1440 * large * large).toBeCloseTo(1.4e6, 0);
  });
});

describe('the ladder', () => {
  it('stays where it is while frames are in time', () => {
    const { resolution, feed } = run('high');
    feed(16.7, 300);
    expect(resolution.glow).toBe(1);
    expect(resolution.density).toBe(1);
  });

  it('makes the glow coarser first, which remakes nothing else', () => {
    const { resolution, feed } = run('high');
    expect(feed(22, WARM)).toBe(0);
    expect(resolution.glow).toBe(glowOf('high', 1));
    expect(resolution.density).toBe(1);
    expect(resolution.isFull).toBe(true);
  });

  it('takes two steps at once when frames are far too late', () => {
    const { resolution, feed } = run('high');
    feed(40, WARM);
    expect(resolution.glow).toBe(glowOf('high', 2));
  });

  it('gives up pixels only at rest, or in real need', () => {
    const moving = run('high');
    for (let i = 0; i < 10; i++) moving.feed(25, 60);
    expect(moving.resolution.density).toBe(1);
    const resting = run('high');
    let remade = 0;
    for (let i = 0; i < 10; i++) remade += resting.feed(25, 60, { isMoving: false });
    expect(remade).toBeGreaterThan(0);
    expect(resting.resolution.density).toBeLessThan(1);
    expect(resting.resolution.isFull).toBe(false);
  });

  it('does not hold a moving picture for a step that would gain less than the hold costs', () => {
    const feedMoving = (ms: number) => {
      const { feed } = run('low');
      let remade = 0;
      for (let i = 0; i < 10; i++) remade += feed(ms, 60);
      return remade;
    };
    // the roll call on an integrated GPU, and a GPU that is really too slow for it
    expect(feedMoving(37)).toBe(0);
    expect(feedMoving(45)).toBeGreaterThan(0);
  });

  it('sharpens again once the picture rests and there is time for it', () => {
    const { resolution, feed } = run('high');
    feed(22, WARM);
    expect(resolution.glow).toBeLessThan(1);
    feed(8, 30);
    expect(resolution.glow).toBeLessThan(1);
    feed(8, 200, { isMoving: false });
    expect(resolution.glow).toBe(1);
  });

  /** ms to a frame on a screen of 60 a second, and on one of 59.94 */
  const SCREENS = [1000 / 60, 1000 / 59.94];
  const secondsOf = (ms: number, seconds: number) => Math.round((1000 * seconds) / ms);

  it('comes back on a screen of 60 a second, which never shows how much time is left', () => {
    for (const ms of SCREENS) {
      for (const pairs of [1, 2, 4, 8]) {
        const { resolution, feed } = run('high');
        feed(ms, WARM);
        for (let i = 0; i < pairs; i++) {
          // two that miss their turn, soon after each other
          for (const between of [3, 50]) {
            feed(2 * ms, 1);
            feed(ms, between);
          }
        }
        expect(resolution.glow).toBeLessThan(1);
        feed(ms, secondsOf(ms, 10), { isMoving: false });
        expect(resolution.glow, `${pairs} pairs`).toBe(1);
      }
    }
  });

  it('comes back there from the last rung as well', () => {
    for (const ms of SCREENS) {
      const { resolution, feed } = run('high');
      feed(250, WARM * LADDERS.high.length, { isMoving: false });
      expect(resolution.density).toBeLessThan(1);
      feed(ms, secondsOf(ms, 10), { isMoving: false });
      expect([resolution.glow, resolution.density]).toEqual([1, 1]);
    }
  });

  /** A GPU that needs so many ms for the top rung, two fifths of them for the glow, on a screen with so many ms to a frame, at rest. */
  function restOn({ resolution, feed }: ReturnType<typeof run>, full: number, seconds: number, u: number, turn = SCREENS[0]) {
    let [now, done, steps] = [0, 0, 0];
    while (now < 1000 * seconds) {
      const { glow, density } = resolution;
      done = Math.max(done, now) + full * density ** 2 * (0.6 + 0.4 * glow ** 2);
      // a picture is shown at the next turn of the screen, and one may wait for it
      const next = Math.max(now + turn, Math.ceil(done / turn - 1) * turn);
      feed(next - now, 1, { isMoving: false, u });
      now = next;
      if (resolution.glow !== glow || resolution.density !== density) steps++;
    }
    return steps;
  }

  it('does not go back and forth where there is no time for more: a step up that made frames late is not tried again there', () => {
    for (const full of [18, 20, 22, 26, 30]) {
      const film = run('high');
      expect(restOn(film, full, 20, 6), `a GPU of ${full} ms`).toBeGreaterThan(0);
      const { glow, density } = film.resolution;
      expect(restOn(film, full, 30, 6), `a GPU of ${full} ms`).toBe(0);
      // and no more than once a minute after that
      expect(restOn(film, full, 180, 6), `a GPU of ${full} ms`).toBeLessThanOrEqual(3 * 4);
      expect([film.resolution.glow, film.resolution.density]).toEqual([glow, density]);
      // elsewhere there may be time for it
      restOn(film, 10, 20, 8);
      expect([film.resolution.glow, film.resolution.density]).toEqual([1, 1]);
      restOn(film, full, 20, 6);
      expect([film.resolution.glow, film.resolution.density]).toEqual([glow, density]);
    }
  });

  // a laptop on its battery, and a monitor set to 50
  it.each([48, 50])('keeps the best picture of a fast GPU on a screen of %i a second, which is no slower for it', (rate) => {
    const turn = 1000 / rate;
    for (const isMoving of [true, false]) {
      const { resolution, feed } = run('high');
      feed(turn, secondsOf(turn, 4), { isMoving });
      feed(turn, secondsOf(turn, 2), { isMoving: false });
      expect([resolution.glow, resolution.density]).toEqual([1, 1]);
      expect(feed(turn, secondsOf(turn, 120), { isMoving })).toBe(0);
      expect([resolution.glow, resolution.density]).toEqual([1, 1]);
    }
  });

  it('still gives up what a slow GPU has no time for after the screen has gone from 48 a second to 60', () => {
    const film = run('high');
    restOn(film, 5, 20, 6, 1000 / 48);
    expect(film.resolution.glow).toBe(1);
    restOn(film, 5, 2, 6);
    restOn(film, 24, 5, 6);
    expect(film.resolution.glow).toBeLessThan(1);
  });

  it('tries ever less often what took too long', () => {
    const film = run('high');
    restOn(film, 26, 20, 6);
    const [first, later] = [restOn(film, 26, 300, 6), restOn(film, 26, 900, 6)];
    expect(first).toBeGreaterThan(0);
    expect(later / 3).toBeLessThan(first / 2);
  });

  it('sharpens again at the same place after another program had the GPU for a while', () => {
    const film = run('high');
    for (const seconds of [0.5, 2, 20]) {
      restOn(film, 22, seconds, 6);
      expect(film.resolution.glow).toBeLessThan(1);
      restOn(film, 8, 75, 6);
      expect([film.resolution.glow, film.resolution.density], `after ${seconds} s`).toEqual([1, 1]);
    }
  });

  it('forgets what there was no time for when the window gets another size', () => {
    const film = run('high');
    restOn(film, 20, 20, 6);
    expect(film.resolution.glow).toBeLessThan(1);
    film.resolution.fit(1);
    restOn(film, 10, 10, 6);
    expect(film.resolution.glow).toBe(1);
  });

  it('says nothing about frames before it is told that they count', () => {
    const { resolution } = run('high');
    resolution.startJudging(1e6);
    for (let i = 0; i < 50; i++) resolution.judge({ ms: 40, now: 2000 + i, u: 0, isMoving: true });
    expect(resolution.glow).toBe(1);
  });

  /** ms: a screen of 60 a second, and something that holds it up */
  const ON_TIME = 16.7;
  const GAP = 500;
  it.each([
    ['high', 1],
    ['high', 2],
    ['low', 1],
    ['low', 2],
  ] as const)('costs a fast GPU nothing of its picture for a gap: tier %s, %d long frames in a row', (tier, gaps) => {
    for (const isMoving of [true, false]) {
      const { resolution, feed } = run(tier);
      // right at the start as well, where every frame weighs most
      for (let i = 0; i < 20; i++) {
        feed(GAP, gaps, { isMoving });
        feed(ON_TIME, WARM, { isMoving });
      }
      expect(resolution.glow).toBe(1);
      expect(resolution.density).toBe(1);
    }
  });

  it.each([
    ['high', 250],
    ['high', 450],
    ['low', 250],
    ['low', 450],
  ] as const)('goes all the way down where every frame is that long: tier %s, %d ms', (tier, ms) => {
    for (const isMoving of [true, false]) {
      const { resolution, feed } = run(tier);
      feed(ms, WARM * LADDERS[tier].length, { isMoving });
      const [glow, pixels] = LADDERS[tier][LADDERS[tier].length - 1];
      expect(resolution.glow).toBe(glow);
      expect(resolution.density).toBeCloseTo(pixels, 6);
    }
  });

  it('is off when the density is given', () => {
    const { resolution, feed } = run('low', { density: 2 });
    resolution.fit(1, 0.5);
    expect(feed(60, 200)).toBe(0);
    expect(resolution.density).toBe(2);
    expect(resolution.glow).toBe(1);
    expect(resolution.glowAt(20)).toBe(1);
  });

  it('shares out what the page allows, so that no step down brings more pixels', () => {
    const { resolution, feed } = run('high');
    resolution.fit(1.5, 1);
    const seen = [resolution.density];
    for (let i = 0; i < 10; i++) {
      feed(25, 60, { isMoving: false });
      seen.push(resolution.density);
    }
    expect(seen).toEqual([...seen].sort((a, b) => b - a));
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)).toBeLessThan(1);
    resolution.fit(1.5, 0.5);
    expect(resolution.density).toBe(0.5);
  });

  it('never uses more than the page allows, nor less than can be looked at', () => {
    const { resolution } = run('high');
    resolution.fit(1.5, 1.2);
    expect(resolution.density).toBe(1.2);
    resolution.fit(0.1);
    expect(resolution.density).toBe(0.6);
  });
});

describe('a hard fling', () => {
  it('makes the glow as coarse as it gets, until it is well over', () => {
    const { resolution } = run('high');
    const coarsest = Math.min(...LADDERS.high.map(([glow]) => glow));
    const heard = [5, 7, 4, 2].map((speed) => [resolution.glowAt(speed), resolution.isFlung]);
    expect(heard).toEqual([
      [1, false],
      [coarsest, true],
      [coarsest, true],
      [1, false],
    ]);
  });
});
