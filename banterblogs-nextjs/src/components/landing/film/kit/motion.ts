import { clamp01 } from './maths';

// How things move: easings, spans of the scroll, curves through keys, and a
// follower for the scroll itself.

const { PI, cos, exp } = Math;

export type Easing = (x: number) => number;

/** All go from 0 at 0 to 1 at 1. */
export const ease = {
  linear: (x: number) => x,
  in: (x: number) => x ** 3,
  out: (x: number) => 1 - (1 - x) ** 3,
  inOut: (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  sine: (x: number) => 0.5 - 0.5 * cos(PI * x),
  expo: (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)),
  /** runs a little past its end and comes back */
  back: (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2,
  /** arrives, and rings for a moment */
  settle: (x: number) => (x >= 1 ? 1 : 1 - cos(x * 9) * (1 - x) ** 3 * 2 ** (-3 * x)),
} satisfies Record<string, Easing>;

/** 0 up to `from`, 1 from `to` on, eased between them. */
export const span = (t: number, from: number, to: number, easing: Easing = ease.sine): number =>
  easing(clamp01((t - from) / (to - from)));

export type Key<Value> = readonly [at: number, value: Value];

/** Two keys closer than this are at the same place: the later one counts. */
const SAME_PLACE = 1e-6;

/** The slope through each key: a harmonic mean of its neighbours, and level where the curve turns, so it never overshoots. */
function slopes(at: readonly number[], values: readonly (readonly number[])[], channel: number): number[] {
  const out = new Array<number>(at.length).fill(0);
  for (let i = 1; i < at.length - 1; i++) {
    const before = at[i] - at[i - 1];
    const after = at[i + 1] - at[i];
    const a = (values[i][channel] - values[i - 1][channel]) / before;
    const b = (values[i + 1][channel] - values[i][channel]) / after;
    if (a * b <= 0) continue;
    out[i] =
      (3 * (at[i + 1] - at[i - 1])) / ((2 * after + at[i] - at[i - 1]) / a + (at[i + 1] - at[i] + 2 * before) / b);
  }
  return out;
}

/** A smooth curve through keys of several numbers. */
export function trackAll(keys: readonly Key<readonly number[]>[]): (t: number) => number[] {
  const used = keys.filter((key, i) => i === keys.length - 1 || keys[i + 1][0] - key[0] > SAME_PLACE);
  const at = used.map(([t]) => t);
  const values = used.map(([, value]) => value);
  const channels = values[0].map((_, channel) => slopes(at, values, channel));
  if (at.length === 1) return () => [...values[0]];
  return (t) => {
    let i = 0;
    while (i < at.length - 2 && t > at[i + 1]) i++;
    const length = at[i + 1] - at[i];
    const s = clamp01((t - at[i]) / length);
    const s2 = s * s;
    const s3 = s2 * s;
    return channels.map(
      (slope, c) =>
        (2 * s3 - 3 * s2 + 1) * values[i][c] +
        (s3 - 2 * s2 + s) * length * slope[i] +
        (-2 * s3 + 3 * s2) * values[i + 1][c] +
        (s3 - s2) * length * slope[i + 1],
    );
  };
}

/** A smooth curve through [t, value] keys. It holds the first value before them and the last one after. */
export function track(keys: readonly Key<number>[]): (t: number) => number {
  const curve = trackAll(keys.map(([t, value]) => [t, [value]]));
  return (t) => curve(t)[0];
}

/** Follows a moving target without overshooting, the same at any frame rate. */
export class Spring {
  velocity = 0;

  constructor(
    public value = 0,
    /** seconds it takes to catch up */
    private readonly seconds = 0.25,
  ) {}

  follow(target: number, dt: number): number {
    const rate = 2 / this.seconds;
    const decay = exp(-rate * dt);
    const away = this.value - target;
    const drive = (this.velocity + rate * away) * dt;
    this.velocity = (this.velocity - rate * drive) * decay;
    this.value = target + (away + drive) * decay;
    return this.value;
  }
}
