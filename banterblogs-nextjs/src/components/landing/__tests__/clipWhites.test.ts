import { describe, expect, it } from 'vitest';
import { halved } from '../../../../scripts/film/halved.mjs';

// The colours of a loop where a channel is full (scripts/film/halved.mjs): four pixels share one colour there, and the
// light that encoding takes is added before. Neither may turn the brightest stars pink. clipLight.test.ts has the rest.

type Colour = [number, number, number];
const WHITE: Colour = [255, 255, 255];
/** four pixels through a video and back, each with the one colour the four have there */
function shown(four: Colour[], gain = 1): Colour[] {
  const planes = halved(Uint8Array.from(four.flat()), { width: 2, height: 2 }, 8, (_x: number, _y: number, times: Float32Array) => times.fill(gain));
  const [cb, cr] = [(planes[4] - 128) / 224, (planes[5] - 128) / 224];
  const level = (share: number) => Math.round(255 * Math.min(Math.max(share, 0), 1));
  return [0, 1, 2, 3].map((i) => {
    const y = (planes[i] - 16) / 219;
    return [level(y + 1.5748 * cr), level(y - 0.1873 * cb - 0.4681 * cr), level(y + 1.8556 * cb)];
  });
}

describe('colours at the top of the range', () => {
  it.each([1.02, 1.05, 1.1])('a white star stays white when it gets %f times its light', (gain) => {
    for (const [r, g, b] of shown([WHITE, WHITE, WHITE, [240, 240, 240]], gain)) expect(Math.max(Math.abs(r - g), Math.abs(b - g))).toBeLessThan(6);
  });

  it('a warm star whose red is full keeps its green', () => {
    const four: Colour[] = [[255, 250, 240], [255, 246, 230], [255, 250, 240], [255, 240, 220]];
    shown(four).forEach(([, g], i) => expect(Math.abs(g - four[i][1])).toBeLessThan(10));
  });
});
