// Looks for light that is no number in what the film draws, and fails if there
// is any. One such pixel, blurred, is a cyan disc across the picture.
//   node scripts/film/checkLight.mjs [from] [to] [step] [WIDTHxHEIGHT ...]
// Without arguments it goes through the whole film on a laptop and a tablet.
// Such a pixel may show in one frame out of two hundred, so a clean run of the
// whole film says little about one machine: go through that in steps of 0.002.
import { FILM_LENGTH } from '../../src/components/landing/acts.ts';
import { launchBrowser, openFilm } from './browser.mjs';
import { serveFilm } from './server.mjs';

const { env, argv, exit } = process;
const DEFAULTS = { from: 0, to: FILM_LENGTH, step: 0.02, sizes: ['1440x900', '820x1180'] };
/** Moments of ambient time to look at each position: a value that breaks down does so at some of them only. */
const MOMENTS = [3, 4.37, 5.74, 7.11];
/** A half float is infinite or no number when all of these bits are set. */
const EXPONENT = 0x7c00;
const SHOWN = 20;

const numberAt = (index, fallback) => {
  const value = argv[index] === undefined ? fallback : Number(argv[index]);
  if (!Number.isFinite(value)) throw new Error(`"${argv[index]}" is not a number`);
  return value;
};
const from = numberAt(2, DEFAULTS.from);
const to = numberAt(3, DEFAULTS.to);
const step = numberAt(4, DEFAULTS.step);
if (step <= 0) throw new Error('the step has to be more than 0');
const sizes = argv.length > 5 ? argv.slice(5) : DEFAULTS.sizes;

const server = await serveFilm();
const browser = await launchBrowser({ discrete: env.GPU !== 'integrated' });
let broken = 0;
try {
  for (const size of sizes) {
    const [width, height] = size.split('x').map(Number);
    const page = await openFilm(browser, { url: server.url, width, height });
    const positions = Array.from({ length: Math.floor((to - from) / step + 1e-6) + 1 }, (_, i) => from + i * step);
    const found = await page.evaluate(
      ([positions, moments, exponent]) => {
        const { debug } = window.film;
        window.film.pause();
        const frames = [];
        for (const u of positions) {
          for (const time of moments) {
            debug.probe(u, time);
            const target = debug.solid();
            const light = new Uint16Array(target.width * target.height * 4);
            debug.renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, light);
            let values = 0;
            for (const half of light) if ((half & exponent) === exponent) values += 1;
            if (values > 0) frames.push({ u, time, values });
          }
        }
        debug.renderer.setRenderTarget(null);
        return frames;
      },
      [positions, MOMENTS, EXPONENT],
    );
    broken += found.length;
    console.log(`${size}: ${positions.length * MOMENTS.length} frames, ${found.length} with light that is no number`);
    for (const { u, time, values } of found.slice(0, SHOWN)) {
      console.log(`  u ${u.toFixed(3)} t ${time}: ${values} values`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
exit(broken > 0 ? 1 : 0);
