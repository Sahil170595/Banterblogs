import { TAU, lerp, rng } from './maths';

// The tiling noise every metal surface is weathered with. Made in a worker as
// raw pixels, the same on every device.

const { abs, cos, floor, max, min, sin, sqrt } = Math;

/** Pixels along each side of the noise maps. */
export const NOISE_SIZE = 512;
const SEED = 11;

/** [lattice size, weight] of each octave */
type Octaves = readonly (readonly [size: number, weight: number])[];
const CLOUDS: Octaves = [
  [4, 1],
  [8, 0.6],
  [16, 0.38],
  [32, 0.24],
  [64, 0.15],
  [128, 0.09],
];
const GRAIN: Octaves = [
  [64, 0.5],
  [128, 0.8],
  [256, 1],
];

const BLOTCHES = 90;
/** Side of the squares the blotch centres are sorted into, and how many squares away one can still matter. */
const BLOTCH_CELL = 64;
const BLOTCH_REACH = 2;
const BLOTCH_EDGE = 26;
const SCRATCHES = 260;
const SCRATCH_TAPER = 12;
/** How strongly the slopes of the clouds and of the grain are stored. */
const CLOUD_SLOPE = 900;
const GRAIN_SLOPE = 220;

const wrap = (i: number) => ((i % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE;

function smoothSample(lattice: Float32Array, size: number, x: number, y: number): number {
  const left = floor(x);
  const top = floor(y);
  const fx = x - left;
  const fy = y - top;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = left % size;
  const b = (left + 1) % size;
  const c = (top % size) * size;
  const d = ((top + 1) % size) * size;
  return lerp(lerp(lattice[c + a], lattice[c + b], u), lerp(lattice[d + a], lattice[d + b], u), v);
}

function fractal(octaves: Octaves, random: () => number): Float32Array {
  const heights = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  for (const [size, weight] of octaves) {
    const lattice = new Float32Array(size * size);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random();
    const k = size / NOISE_SIZE;
    for (let y = 0; y < NOISE_SIZE; y++) {
      for (let x = 0; x < NOISE_SIZE; x++)
        heights[y * NOISE_SIZE + x] += weight * smoothSample(lattice, size, x * k, y * k);
    }
  }
  let low = 1e9;
  let high = -1e9;
  for (const h of heights) {
    if (h < low) low = h;
    if (h > high) high = h;
  }
  for (let i = 0; i < heights.length; i++) heights[i] = (heights[i] - low) / (high - low);
  return heights;
}

/** Soft-edged cells: how much nearer the nearest centre is than the next one. */
function blotches(random: () => number): Float32Array {
  const squares = NOISE_SIZE / BLOTCH_CELL;
  const centres = new Map<number, [number, number][]>();
  const squareOf = (x: number, y: number) => y * squares + x;
  const points = Array.from({ length: BLOTCHES }, (): [number, number] => [
    random() * NOISE_SIZE,
    random() * NOISE_SIZE,
  ]);
  for (const point of points) {
    const square = squareOf(floor(point[0] / BLOTCH_CELL), floor(point[1] / BLOTCH_CELL));
    const list = centres.get(square) ?? [];
    centres.set(square, list);
    list.push(point);
  }
  const out = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      let nearest = 1e9;
      let next = 1e9;
      const column = floor(x / BLOTCH_CELL);
      const row = floor(y / BLOTCH_CELL);
      for (let j = -BLOTCH_REACH; j <= BLOTCH_REACH; j++) {
        for (let i = -BLOTCH_REACH; i <= BLOTCH_REACH; i++) {
          for (const p of centres.get(squareOf((column + i + squares) % squares, (row + j + squares) % squares)) ??
            []) {
            let dx = abs(p[0] - x);
            let dy = abs(p[1] - y);
            if (dx > NOISE_SIZE / 2) dx = NOISE_SIZE - dx;
            if (dy > NOISE_SIZE / 2) dy = NOISE_SIZE - dy;
            const d = dx * dx + dy * dy;
            if (d < nearest) {
              next = nearest;
              nearest = d;
            } else if (d < next) next = d;
          }
        }
      }
      out[y * NOISE_SIZE + x] = min(1, (sqrt(next) - sqrt(nearest)) / BLOTCH_EDGE);
    }
  }
  return out;
}

/** Long, slightly curved scratches that fade in and out at their ends. */
function scratches(random: ReturnType<typeof rng>): Float32Array {
  const out = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  for (let s = 0; s < SCRATCHES; s++) {
    let x = random() * NOISE_SIZE;
    let y = random() * NOISE_SIZE;
    let angle = random() * TAU;
    const length = random.range(20, 190);
    const depth = random.range(0.25, 1);
    const curve = random.range(-0.006, 0.006);
    for (let t = 0; t < length; t++) {
      x += cos(angle);
      y += sin(angle);
      angle += curve;
      const i = wrap(floor(y)) * NOISE_SIZE + wrap(floor(x));
      out[i] = max(out[i], depth * min(1, t / SCRATCH_TAPER, (length - t) / SCRATCH_TAPER));
    }
  }
  return out;
}

export interface NoiseMaps {
  /** r soft clouds, g fine grain, b scratches, a blotches */
  noise: Uint8Array;
  /** rg the slope of the clouds, ba the slope of the grain */
  slope: Uint8Array;
}

export function makeNoise(): NoiseMaps {
  const random = rng(SEED);
  const clouds = fractal(CLOUDS, random);
  const grain = fractal(GRAIN, random);
  const cells = blotches(random);
  const lines = scratches(random);
  const noise = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  const slope = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  const signed = (value: number) => 128 + max(-127, min(127, value));
  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      const i = y * NOISE_SIZE + x;
      const o = i * 4;
      const left = y * NOISE_SIZE + wrap(x - 1);
      const right = y * NOISE_SIZE + wrap(x + 1);
      const above = wrap(y - 1) * NOISE_SIZE + x;
      const below = wrap(y + 1) * NOISE_SIZE + x;
      noise[o] = clouds[i] * 255;
      noise[o + 1] = grain[i] * 255;
      noise[o + 2] = lines[i] * 255;
      noise[o + 3] = cells[i] * 255;
      slope[o] = signed((clouds[right] - clouds[left]) * CLOUD_SLOPE);
      slope[o + 1] = signed((clouds[below] - clouds[above]) * CLOUD_SLOPE);
      slope[o + 2] = signed((grain[right] - grain[left]) * GRAIN_SLOPE);
      slope[o + 3] = signed((grain[below] - grain[above]) * GRAIN_SLOPE);
    }
  }
  return { noise, slope };
}
