import { describe, expect, it } from 'vitest';
import { Spring, ease, span, track, trackAll } from '../kit';

describe('the spring that follows the scroll', () => {
  const settle = (frame: number, seconds: number) => {
    const spring = new Spring(0, 0.34);
    for (let t = 0; t < seconds - 1e-9; t += frame) spring.follow(1, frame);
    return spring;
  };

  it('arrives without running past its target', () => {
    const spring = new Spring(0, 0.34);
    let before = 0;
    for (let i = 0; i < 300; i++) {
      spring.follow(1, 1 / 60);
      expect(spring.value).toBeGreaterThanOrEqual(before);
      expect(spring.value).toBeLessThanOrEqual(1);
      before = spring.value;
    }
    expect(spring.value).toBeCloseTo(1, 6);
    expect(spring.velocity).toBeCloseTo(0, 6);
  });

  it('is in the same place at any frame rate', () => {
    expect(settle(1 / 30, 0.5).value).toBeCloseTo(settle(1 / 120, 0.5).value, 9);
  });
});

describe('a track', () => {
  const values = track([
    [0, 1],
    [1, 3],
    [2, 3],
    [4, -1],
  ]);

  it('goes through its keys, and holds the first and the last beyond them', () => {
    expect([0, 1, 2, 4].map(values)).toEqual([1, 3, 3, -1]);
    expect(values(-5)).toBe(1);
    expect(values(9)).toBe(-1);
  });

  it('never leaves the range of the keys it is between', () => {
    for (let t = 1; t <= 2; t += 0.05) expect(values(t)).toBeCloseTo(3, 12);
    for (let t = 0; t <= 1; t += 0.05) {
      expect(values(t)).toBeGreaterThanOrEqual(1);
      expect(values(t)).toBeLessThanOrEqual(3);
    }
  });

  it('counts the later of two keys at the same place', () => {
    const both = trackAll([
      [0, [0, 0]],
      [1, [1, 1]],
      [1, [2, 5]],
      [2, [3, 6]],
    ]);
    expect(both(1)).toEqual([2, 5]);
  });
});

it('a span is 0 before it, 1 after it, and halfway in its middle', () => {
  expect([0, 1, 3, 9].map((t) => span(t, 1, 3))).toEqual([0, 0, 1, 1]);
  expect(span(2, 1, 3)).toBeCloseTo(0.5, 12);
  for (const curve of Object.values(ease)) {
    expect(curve(0)).toBeCloseTo(0, 9);
    expect(curve(1)).toBeCloseTo(1, 9);
  }
});
