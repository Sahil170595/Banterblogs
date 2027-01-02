import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Glsl, type Value } from '../../engine/__tests__/runGlsl';
import { NOISE_SIZE, makeNoise } from '../../kit/noise';
import { metalFragmentShader } from '../metalShader';

// Brushed metal is told from wood by its lines: wood has streaks of every
// width. Here the shader's own function is walked across them and along them, a
// pixel at a time, at the distances the film's copper is seen from.

/** units of surface to a pixel of a 1440x900 window at 1.5: the blocks Chimeraforge is cut from, its ring, the forge's barrel */
const SEEN_AT = [0.0003, 0.0011, 0.0027] as const;
/** pixels: evened out over so many across, fine lines are gone and wide ones are not; and so far along, a line still runs */
const WIDE = 12;
/** pixels walked, and how many places it is done from */
const WALK = 256;
const WALKS = 12;
/** places across a pixel that it is the mean of: lines finer than it come out fainter, and not as wider ones */
const IN_PIXEL = [-0.375, -0.125, 0.125, 0.375] as const;
/** the function asks the noise four times; the channel it may ask for is any */
const READS = 4;

/** The brush alone: the whole of three's shader, with all its branches in it, is not one that can be read through. */
const brushIn = (shader: string) => (shader.match(/^float (?:kLines|kBrushed)\([^]*?\n\}/gm) ?? []).join('\n');
/** Keeps where the noise is asked for, and answers with what it has been given for that. */
const ASKED = Array.from({ length: READS }, (_, i) => i);
const NOISE_STUB = `
float asked;
${ASKED.map((i) => `vec2 at${i}; vec4 is${i};`).join('\n')}
vec4 texture2D( float map, vec2 p ) {
  asked += 1.0;
  ${ASKED.slice(0, -1).map((i) => `if ( asked == ${i + 1}.0 ) { at${i} = p; return is${i}; }`).join('\n  ')}
  at${READS - 1} = p;
  return is${READS - 1};
}`;

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const product = (a: readonly number[], b: readonly number[]) => mean(a.map((value, i) => value * b[i]));

describe('brushed metal', () => {
  let brushed: (x: number, y: number, pixel: number) => number;

  beforeAll(() => {
    const { slope } = makeNoise();
    const texel = (x: number, y: number): number[] => {
      const at = (((y % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE) * NOISE_SIZE + (((x % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE);
      return [0, 1, 2, 3].map((channel) => slope[at * 4 + channel] / 255);
    };
    const read = (at: Value): number[] => {
      const [x, y] = (at as readonly number[]).map((part) => part * NOISE_SIZE - 0.5);
      const [left, top] = [Math.floor(x), Math.floor(y)];
      const [right, down] = [x - left, y - top];
      const [a, b, c, d] = [texel(left, top), texel(left + 1, top), texel(left, top + 1), texel(left + 1, top + 1)];
      return a.map((_, i) => (a[i] * (1 - right) + b[i] * right) * (1 - down) + (c[i] * (1 - right) + d[i] * right) * down);
    };
    const nothing = Object.fromEntries(ASKED.flatMap((i) => [[`at${i}`, [0, 0]], [`is${i}`, [0, 0, 0, 0]]]));
    const shader = new Glsl(`uniform float kSlope;\nin vec4 vKit;\n${brushIn(metalFragmentShader(THREE.ShaderLib.standard.fragmentShader))}${NOISE_STUB}`, {
      kSlope: 0,
      vKit: [1, 0, 0, 0.37],
      ...nothing,
    });
    brushed = (x, y, pixel) => {
      shader.set({ asked: 0 });
      shader.call('kBrushed', [x, y], pixel);
      shader.set({ asked: 0, ...Object.fromEntries(ASKED.map((i) => [`is${i}`, read(shader.get(`at${i}`))])) });
      return shader.call('kBrushed', [x, y], pixel) as number;
    };
  });

  /** rows of what is there every pixel, from one place after another */
  const walks = (pixel: number, step: readonly [x: number, y: number]) =>
    Array.from({ length: WALKS }, (_, from) =>
      Array.from({ length: WALK }, (_, i) =>
        mean(IN_PIXEL.map((off) => brushed(from * 0.731 + i * pixel * step[0], from * 0.377 + (i * step[1] + off) * pixel, pixel))),
      ),
    );

  it.each(SEEN_AT)('has fine lines and no wide streaks at %f of a unit to a pixel', (pixel) => {
    const rows = walks(pixel, [0, 1]);
    const all = mean(rows.map((row) => product(row, row)));
    // what is left once everything finer than that is evened out
    const wide = mean(
      rows.map((row) => {
        const even = row.slice(0, -WIDE).map((_, i) => mean(row.slice(i, i + WIDE)));
        return product(even, even);
      }),
    );
    expect(Math.sqrt(all)).toBeGreaterThan(0.05);
    expect(Math.sqrt(wide / all)).toBeLessThan(0.12);
  });

  it.each(SEEN_AT)('has lines, and not specks, at %f of a unit to a pixel', (pixel) => {
    const rows = walks(pixel, [1, 0]);
    const all = mean(rows.map((row) => product(row, row)));
    const farOn = mean(rows.map((row) => product(row.slice(0, -WIDE), row.slice(WIDE))));
    expect(farOn / all).toBeGreaterThan(0.3);
  });
});
