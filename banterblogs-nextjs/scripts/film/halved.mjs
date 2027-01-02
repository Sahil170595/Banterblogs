// From a picture on a screen to one in a video, which keeps one colour for four
// pixels. As the mean of the four, a gold star that is narrower than two of them
// gives most of its colour to the dark beside it, where nothing shows it, and
// comes out grey. So each colour here is the one with which the four together
// give off as much red, green and blue light as they did.
import { LIGHT_OF_LEVEL, lightOf, shareOf } from './light.mjs';

/** BT.709: how much red and blue count in the light of a pixel, and what a colour's two numbers add to each channel */
const [RED, BLUE] = [0.2126, 0.0722];
const GREEN = 1 - RED - BLUE;
const CR = { red: 2 * (1 - RED), green: (-2 * (1 - RED) * RED) / GREEN };
const CB = { blue: 2 * (1 - BLUE), green: (-2 * (1 - BLUE) * BLUE) / GREEN };
/** limited range, in eight bits: black, and how far it is to white and to the strongest colour */
const VIDEO = { black: 16, white: 219, grey: 128, colour: 224 };

// both ways between light and the numbers that stand for it, in steps finer than ten bits
const SHARES = 4096;
const LIGHTS = 16384;
const LIGHT = Float32Array.from({ length: SHARES + 1 }, (_, i) => lightOf(i / SHARES));
const SHARE = Float32Array.from({ length: LIGHTS + 1 }, (_, i) => shareOf(i / LIGHTS));
// a pixel gives no more than this, however much it is to have
const FULL = LIGHT[SHARES - 1];
const light = (share) => LIGHT[share <= 0 ? 0 : share >= 1 ? SHARES : (share * SHARES + 0.5) | 0];
const share = (one) => SHARE[one <= 0 ? 0 : one >= 1 ? LIGHTS : (one * LIGHTS + 0.5) | 0];

/** Halvings of the range of a colour, to less than one step of ten bits. */
const HALVINGS = 11;
/** The colour with which four shares give off so much light: more of it is always more light. */
function colourFor(y, wanted, adds) {
  let [low, high, at] = [-0.5, 0.5, 0];
  for (let i = 0; i < HALVINGS; i++) {
    const more = adds * at;
    if (light(y[0] + more) + light(y[1] + more) + light(y[2] + more) + light(y[3] + more) > wanted) high = at;
    else low = at;
    at = (low + high) / 2;
  }
  return at;
}

/** The colour depends on how bright each pixel is, and that on the colour: after so many turns neither changes any more. */
const TURNS = 5;
/** How much of what the dark pixels give off too much is taken from the brightest in each turn: with all of it the turns swing to and fro. */
const TAKEN_BACK = 0.5;
/** levels: four pixels that are no further apart have their mean's colour. Most of a picture is dark sky and flat metal */
const ALIKE = 3;

/**
 * @param {Uint8Array} picture RGB, eight bits; both sides are even
 * @param {{ width: number, height: number }} size
 * @param {8 | 10} bits
 * @param {(x: number, y: number, times: Float32Array) => void} [timesAt] how much more of each light a place gets
 * @returns {Uint8Array} its light, then its two colours: what ffmpeg calls yuv420p and yuv420p10le
 */
export function halved(picture, { width, height }, bits, timesAt) {
  const [across, down] = [width / 2, height / 2];
  const Plane = bits === 8 ? Uint8Array : Uint16Array;
  const planes = new Plane(width * height + 2 * across * down);
  const blues = width * height;
  const reds = blues + across * down;
  const scale = 2 ** (bits - 8);
  const times = new Float32Array(3).fill(1);
  const y = new Float32Array(4);
  const bright = new Float32Array(4);
  const at = new Int32Array(4);
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      at[0] = 2 * (row * width + column);
      at[1] = at[0] + 1;
      at[2] = at[0] + width;
      at[3] = at[2] + 1;
      timesAt?.(2 * column + 1, 2 * row + 1, times);
      let [red, green, blue, apart] = [0, 0, 0, 0];
      const first = 3 * at[0];
      for (let i = 0; i < 4; i++) {
        const p = 3 * at[i];
        const r = Math.min(times[0] * LIGHT_OF_LEVEL[picture[p]], FULL);
        const g = Math.min(times[1] * LIGHT_OF_LEVEL[picture[p + 1]], FULL);
        const b = Math.min(times[2] * LIGHT_OF_LEVEL[picture[p + 2]], FULL);
        red += r;
        green += g;
        blue += b;
        bright[i] = RED * r + GREEN * g + BLUE * b;
        y[i] = RED * share(r) + GREEN * share(g) + BLUE * share(b);
        for (let c = 0; c < 3; c++) apart = Math.max(apart, Math.abs(picture[p + c] - picture[first + c]));
      }
      let [cr, cb] = [0, 0];
      if (apart <= ALIKE) {
        const grey = RED * share(red / 4) + GREEN * share(green / 4) + BLUE * share(blue / 4);
        cr = (share(red / 4) - grey) / CR.red;
        cb = (share(blue / 4) - grey) / CB.blue;
      } else {
        const brightest = bright.indexOf(Math.max(...bright));
        let owed = 0;
        for (let turn = 0; turn < TURNS; turn++) {
          cr = colourFor(y, red, CR.red);
          cb = colourFor(y, blue, CB.blue);
          // in that colour, as bright as it was. A dark pixel cannot give back what the colour adds to it: the brightest does
          let over = 0;
          for (let i = 0; i < 4; i++) {
            const now = RED * light(y[i] + CR.red * cr) + GREEN * light(y[i] + CR.green * cr + CB.green * cb) + BLUE * light(y[i] + CB.blue * cb);
            over += now - bright[i];
            y[i] = Math.min(Math.max(y[i] + share(i === brightest ? bright[i] - owed : bright[i]) - share(now), 0), 1);
          }
          owed += TAKEN_BACK * over;
        }
      }
      const one = row * across + column;
      planes[blues + one] = Math.round(scale * (VIDEO.grey + VIDEO.colour * cb));
      planes[reds + one] = Math.round(scale * (VIDEO.grey + VIDEO.colour * cr));
      for (let i = 0; i < 4; i++) planes[at[i]] = Math.round(scale * (VIDEO.black + VIDEO.white * y[i]));
    }
  }
  return new Uint8Array(planes.buffer);
}
