// Arithmetic on the pictures of a loop, in light and not in the numbers that
// stand for it: how two of them become one, and how much light is where.
// Pictures are RGB, eight bits each, rows from the top.

const LEVELS = 256;
/** sRGB: the light of a share of 0 to 1, and back */
export const lightOf = (share) => (share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4);
export const shareOf = (light) => (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055);
export const LIGHT_OF_LEVEL = Float32Array.from({ length: LEVELS }, (_, level) => lightOf(level / (LEVELS - 1)));
const mix = (one, other, share) => Math.round((LEVELS - 1) * shareOf(LIGHT_OF_LEVEL[one] * (1 - share) + LIGHT_OF_LEVEL[other] * share));

/** `share` of one picture over the rest of another, as light adds up: mixed as they are, the picture would dim halfway. */
export function dissolve(from, to, share) {
  const mixed = Buffer.alloc(from.length);
  for (let i = 0; i < mixed.length; i++) mixed[i] = mix(from[i], to[i], share);
  return mixed;
}

/** pixels: the side of the squares in which light is told. An eye takes the single grains in one together. */
export const SQUARE = 32;

/** How many squares a picture has, across and down. */
export const squaresIn = ({ width, height }) => [Math.ceil(width / SQUARE), Math.ceil(height / SQUARE)];

/**
 * How far apart the light of two pictures is, in levels, where they differ most. By squares: one grain that is a little
 * softer is nothing, and a part of a machine that stands elsewhere is lost in the mean of the whole.
 */
export function farthestApart(one, other, { width, height }) {
  const [across, down] = squaresIn({ width, height });
  const apart = new Float32Array(across * down);
  const values = new Float32Array(across * down);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / SQUARE) * across;
    for (let x = 0; x < width; x++) {
      const i = 3 * (y * width + x);
      const square = row + Math.floor(x / SQUARE);
      values[square] += 3;
      for (let channel = 0; channel < 3; channel++) apart[square] += one[i + channel] - other[i + channel];
    }
  }
  return Math.max(...apart.map((sum, square) => Math.abs(sum) / values[square]));
}

/** How much red, green and blue light is in each square of a picture, row by row: three numbers a square. */
export function lightsIn(picture, { width, height }) {
  const [across, down] = squaresIn({ width, height });
  const lights = new Float32Array(3 * across * down);
  const pixels = new Float32Array(across * down);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / SQUARE) * across;
    for (let x = 0; x < width; x++) {
      const square = row + Math.floor(x / SQUARE);
      pixels[square]++;
      for (let c = 0; c < 3; c++) lights[3 * square + c] += LIGHT_OF_LEVEL[picture[3 * (y * width + x) + c]];
    }
  }
  return lights.map((light, i) => light / pixels[Math.floor(i / 3)]);
}
