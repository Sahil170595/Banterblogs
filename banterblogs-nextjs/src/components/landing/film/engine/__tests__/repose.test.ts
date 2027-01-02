import { describe, expect, it, vi } from 'vitest';
import type { Loop, LoopOptions } from '../loop';
import { Resolution } from '../resolution';
import { run } from './runLoop';

// A picture that stands is not drawn as often as the screen could show it.

describe('at rest, on a screen of 240 frames a second', () => {
  const FAST = 1000 / 240;
  const second = (film: ReturnType<typeof run>) => film.frames(240, FAST);
  const rested = (over: Partial<LoopOptions> = {}) => {
    const film = run(over);
    film.frames(3 * 240, FAST);
    return film;
  };

  it('is drawn sixty times a second, and ambient time goes on as before', () => {
    const film = rested();
    const before = film.drawn.at(-1)?.time ?? 0;
    expect(second(film)).toBeCloseTo(60, -1);
    expect((film.drawn.at(-1)?.time ?? 0) - before).toBeCloseTo(1, 1);
  });

  it('is drawn in every frame of a slower screen', () => {
    for (const rate of [60, 75]) {
      const film = run();
      film.frames(3 * rate, 1000 / rate);
      expect(film.frames(rate, 1000 / rate)).toBe(rate);
    }
  });

  it.each<[string, (loop: Loop) => void]>([
    ['the reader scrolls', (loop) => loop.setTarget(1)],
    ['the page jumps', (loop) => loop.jump(3)],
    ['the pointer moves', (loop) => void (loop.pointer.x += 0.1)],
    ['a machine is pointed at', (loop) => loop.light('echo')],
    ['the window changes', (loop) => loop.resize(1200, 800)],
  ])('draws the very next frame when %s', (_, act) => {
    const film = rested();
    // right after a frame, where the next one would be left out
    while (film.frames(1, FAST) === 0);
    act(film.loop);
    expect(film.frames(1, FAST)).toBe(1);
  });

  it('draws every frame until the picture has arrived', () => {
    const film = rested();
    film.loop.setTarget(2);
    expect(film.frames(240, FAST)).toBe(240);
    // slow enough to count as standing, and still a scroll
    let to = 2;
    let count = 0;
    for (let i = 0; i < 3 * 240; i++) {
      film.loop.setTarget((to += 0.1 / 240));
      count += film.frames(1, FAST);
    }
    expect(count).toBe(3 * 240);
  });

  it('draws every frame while the loading waits for one', () => {
    const film = rested();
    film.pace.isAwaited = true;
    expect(second(film)).toBe(240);
  });

  it('does not take the gaps it leaves for late frames', () => {
    const resolution = new Resolution({ tier: 'high' });
    resolution.startJudging(0);
    const film = rested({ resolution });
    const judge = vi.spyOn(resolution, 'judge');
    second(film);
    expect(judge).not.toHaveBeenCalled();
    // a GPU that is slower than that is still heard
    film.frames(10, 25);
    expect(judge).toHaveBeenCalled();
    expect(judge.mock.calls.at(-1)?.[0].ms).toBeCloseTo(25, 6);
  });
});
