// Small numbers shared by the modelling code, the rigs and the engine.

export type Vec2 = readonly [x: number, y: number];
export type Vec3 = readonly [x: number, y: number, z: number];

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A seeded random number generator: 0 up to 1, the same run of numbers for the same seed on every device. */
export interface Rng {
  (): number;
  range(low: number, high: number): number;
  pick<T>(items: readonly T[]): T;
}

export function rng(seed = 1): Rng {
  let state = seed >>> 0 || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, {
    range: (low: number, high: number) => low + (high - low) * next(),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)],
  });
}
