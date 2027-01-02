import { describe, expect, it } from 'vitest';
import { halved } from '../../../../scripts/film/halved.mjs';
import { SQUARE, dissolve, farthestApart, lightOf, lightsIn } from '../../../../scripts/film/light.mjs';
import { heldIn } from '../../../../scripts/film/steps.mjs';

// What is done to the pictures of a loop before they are encoded
// (scripts/film/light.mjs, halved.mjs): how its end becomes its beginning, how
// gold stays gold in a video, and how what it loses all the same is told.

const SIZE = { width: 64, height: 48 };
const PIXELS = SIZE.width * SIZE.height;
const plain = (...rgb: number[]) => Buffer.from(Array.from({ length: PIXELS }, () => rgb).flat());
const [BLACK, WHITE] = [plain(0, 0, 0), plain(255, 255, 255)];
const GOLD = [230, 170, 90];

describe('a dissolve', () => {
  it('is the one at its start and the other at its end', () => {
    expect(dissolve(BLACK, WHITE, 0)).toEqual(BLACK);
    expect(dissolve(BLACK, WHITE, 1)).toEqual(WHITE);
  });

  it('adds up light: half of white over black is brighter than the number in the middle', () => {
    expect(dissolve(BLACK, WHITE, 0.5)[0]).toBe(188);
  });
});

/** the light a picture of a video gives off on a screen: red, green and blue, as the mean of its pixels */
function shown(planes: Uint8Array, { width, height }: { width: number; height: number }, bits: 8 | 10) {
  const numbers = bits === 8 ? planes : new Uint16Array(planes.buffer);
  const pixels = width * height;
  const scale = 2 ** (bits - 8);
  const sums = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const block = (y >> 1) * (width / 2) + (x >> 1);
      const light = (numbers[y * width + x] / scale - 16) / 219;
      const [blue, red] = [pixels, pixels * 1.25].map((from) => (numbers[from + block] / scale - 128) / 224);
      [light + 1.5748 * red, light - 0.1873 * blue - 0.4681 * red, light + 1.8556 * blue].forEach((share, channel) => {
        sums[channel] += lightOf(Math.min(Math.max(share, 0), 1)) / pixels;
      });
    }
  }
  return sums;
}

describe('a picture for a video, which keeps one colour for four pixels', () => {
  const size = { width: 64, height: 32 };
  const pixels = size.width * size.height;
  /** single gold stars on a dark sky: each has three dark pixels beside it */
  const stars = Buffer.from(Array.from({ length: pixels }, (_, i) => (i % 2 === 0 && Math.floor(i / size.width) % 2 === 0 ? GOLD : [4, 6, 10])).flat());
  const light = (picture: Uint8Array) => [0, 1, 2].map((c) => picture.reduce((sum, level, i) => (i % 3 === c ? sum + lightOf(level / 255) : sum), 0) / (picture.length / 3));

  it.each([8, 10] as const)('leaves single stars their gold, in %i bits', (bits) => {
    const planes = halved(stars, size, bits);
    expect(planes).toHaveLength((pixels * 1.5 * bits) / (bits === 8 ? 8 : 5));
    const [had, has] = [light(stars), shown(planes, size, bits)];
    has.forEach((one, channel) => expect(one / had[channel], `channel ${channel}`).toBeCloseTo(1, 1));
    // the mean of the four colours would leave them grey: with less than half of what is between red and blue
    expect((has[0] - has[2]) / (had[0] - had[2])).toBeGreaterThan(0.97);
  });

  it('gives a place as much more of each light as it is told to', () => {
    const has = shown(halved(stars, size, 10, (_x, _y, times) => times.set([1.15, 1, 0.9])), size, 10);
    const had = light(stars);
    [1.15, 1, 0.9].forEach((times, channel) => expect(has[channel] / had[channel], `channel ${channel}`).toBeCloseTo(times, 1));
  });

  it('has grey and black as they were', () => {
    for (const level of [0, 90, 255]) {
      const planes = halved(Buffer.alloc(pixels * 3, level), size, 8);
      expect(new Set(planes.subarray(0, pixels))).toEqual(new Set([Math.round(16 + (219 * level) / 255)]));
      expect(new Set(planes.subarray(pixels))).toEqual(new Set([128]));
    }
  });
});

describe('the light in a picture', () => {
  it('is told square by square, row by row, a narrow last one by its own pixels', () => {
    const size = { width: SQUARE + 2, height: SQUARE };
    const picture = Buffer.alloc(size.width * size.height * 3);
    for (let y = 0; y < size.height; y++) picture.set([255, 0, 0, 255, 0, 0], 3 * (y * size.width + SQUARE));
    expect([...lightsIn(picture, size)]).toEqual([0, 0, 0, 1, 0, 0]);
  });
});

describe('pictures that are shown twice', () => {
  it('are found where the file stands still and the loop does not', () => {
    // as the clips were once made: every third was the one before it
    expect(heldIn([9, 9, 9, 9, 9, 9], [9, 0.1, 17, 9, 0.1, 17])).toEqual([1, 4]);
  });

  it('are none where the loop itself rests, nor where a file is only softer', () => {
    expect(heldIn([9, 0.1, 0, 0.2, 9], [6, 0, 0, 0, 5])).toEqual([]);
  });
});

describe('a picture that covers another', () => {
  const size = { width: 4 * SQUARE, height: 2 * SQUARE };
  const grey = (level: number) => Buffer.alloc(size.width * size.height * 3, level);

  it('is told from it by the one place where it differs, which the mean of the whole would hide', () => {
    const moved = grey(40);
    for (let y = SQUARE; y < 2 * SQUARE; y++) for (let x = SQUARE; x < 2 * SQUARE; x++) moved.fill(64, 3 * (y * size.width + x), 3 * (y * size.width + x + 1));
    expect(farthestApart(moved, grey(40), size)).toBeCloseTo(24, 4);
    expect(farthestApart(grey(40), grey(40), size)).toBe(0);
  });

  it('may be softer: light that only moves within a square is no difference', () => {
    const grain = grey(40);
    grain.fill(168, 0, 3);
    const soft = grey(40);
    soft.fill(104, 0, 6);
    expect(farthestApart(grain, soft, size)).toBeCloseTo(0, 4);
  });
});
