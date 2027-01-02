// What the stills and the clips have in common: the window each orientation is
// drawn in, the moment, where the files go, and what they are called. A clip
// fades in over its still, so the two may not differ in any of it.
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser, openFilm } from './browser.mjs';
import { farthestApart } from './light.mjs';
import { MOMENT } from './loops.mjs';
import { serveFilm } from './server.mjs';
import { WINDOWS } from './windows.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MANIFEST = path.join(ROOT, 'src/components/landing/media.manifest.json');
/** next.config.ts lets browsers keep whatever is in it for good, so every name has its content's hash */
const PUBLIC_FOLDER = '/landing/film';
const FOLDER = path.join(ROOT, 'public', PUBLIC_FOLDER);
const HASH_LENGTH = 8;
const RGBA = 4;
/**
 * Two pictures are held against each other at a sixth of a clip's size: the files have lost the film's grain, and what jumps
 * is a shape or a colour. Each frame of the film is up to 0.02 % this many levels of 255 apart from its own still, and one
 * five frames later at least 0.13 %.
 */
const HELD_AT = { portrait: [156, 315], landscape: [288, 169] };
const APART = 12;
/** the share of its values by which a picture may be apart and still be of the same frame */
export const SAME_FRAME = 0.001;

/**
 * How far a clip's first picture may be from its still once it is encoded. It is softer where a lot moves. Less than a level
 * of brightness is not seen.
 */
const MOST_SOFTENED = 0.01;
const MOST_BRIGHTNESS = 1;
/** levels, in one square of light.mjs: 2.7 in the gas about the hole, which moves all over. A part that stands elsewhere is 10 and more */
const MOST_IN_ONE_PLACE = 5;

export const ORIENTATIONS = /** @type {const} */ (['portrait', 'landscape']);

/** Hands `render` a way to open the film, and closes everything after it. A laptop's integrated GPU: GPU=integrated. */
export async function withFilm(render) {
  const server = await serveFilm();
  const browser = await launchBrowser({ discrete: process.env.GPU !== 'integrated' });
  const open = (orientation) => {
    const { width, height, density } = WINDOWS[orientation];
    return openFilm(browser, { url: server.url, width, height, dpr: density, tier: 'high', time: MOMENT });
  };
  try {
    await render(open);
  } finally {
    await browser.close();
    await server.close();
  }
}

/** A frame of the film at the size of a file. */
export const drawnTogether = ({ width, height, data }, wide, high) =>
  sharp(data, { raw: { width, height, channels: RGBA } }).removeAlpha().resize(wide, high, { fit: 'fill', kernel: 'lanczos3' });

export const readManifest = () => JSON.parse(readFileSync(MANIFEST, 'utf8'));
export const writeManifest = (manifest) => writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

/** Writes a file under a name that is its content's own, and returns the address it is served at. */
export function writeHashed(name, extension, bytes) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH);
  const file = `${name}.${hash}.${extension}`;
  writeFileSync(path.join(FOLDER, file), bytes);
  return `${PUBLIC_FOLDER}/${file}`;
}

/** Where the file is that is served at this address. */
export const fileAt = (src) => path.join(ROOT, 'public', src);

/** The address of a still's largest file. */
export const largestOf = ({ avif }) => avif[avif.length - 1].src;

/** How two pictures of an orientation differ: the share of values that are far apart, and the mean brightness in levels. */
export async function difference(orientation, picture, other) {
  const [width, height] = HELD_AT[orientation];
  const [one, two] = await Promise.all([picture, other].map((image) => image.resize(width, height, { fit: 'fill' }).removeAlpha().raw().toBuffer()));
  let apart = 0;
  let brightness = 0;
  for (let i = 0; i < two.length; i++) {
    brightness += one[i] - two[i];
    if (Math.abs(one[i] - two[i]) > APART) apart++;
  }
  return { apart: apart / two.length, brightness: brightness / two.length };
}

/**
 * How a picture (RGB) differs from the still it covers: on the whole, and where that is most.
 * @param {Buffer} file the still's largest
 */
export async function fromStill(orientation, picture, { width, height }, file) {
  const [whole, covered] = await Promise.all([
    difference(orientation, sharp(picture, { raw: { width, height, channels: 3 } }), sharp(file)),
    sharp(file).resize(width, height, { fit: 'fill' }).removeAlpha().raw().toBuffer(),
  ]);
  return { ...whole, farthest: farthestApart(picture, covered, { width, height }) };
}

/** Whether a picture can come in over its still without a jump. */
export const covers = ({ apart, brightness, farthest }, softened = MOST_SOFTENED) =>
  apart <= softened && Math.abs(brightness) <= MOST_BRIGHTNESS && farthest <= MOST_IN_ONE_PLACE;

/** Every address in it, of stills and of clips. */
export const addressesIn = (value) =>
  Object.entries(value).flatMap(([key, one]) => (key === 'src' ? [one] : one && typeof one === 'object' ? addressesIn(one) : []));

/** Which of these addresses are not listed in it. */
export function missingFrom(acts, addresses) {
  const listed = new Set(addressesIn(acts));
  return addresses.filter((src) => !listed.has(src));
}

/**
 * Removes the files that were just replaced: of these addresses, those the manifest lists no more. Others it does not list
 * may be another run's, which writes all of its files before it lists them.
 * @param {string[]} replaced what it listed until now; called at once, for nothing knows of them once a run is stopped
 */
export function sweep(replaced) {
  for (const src of missingFrom(readManifest().acts, replaced)) rmSync(fileAt(src), { force: true });
}
