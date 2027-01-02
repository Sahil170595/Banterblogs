// Renders the landing's stills from the film itself: each act at its rest, in
// both orientations, encoded into public/landing/film and listed in
// media.manifest.json. They are what a phone, reduced motion and the first
// second of every visit show, so they are rendered again after any change to
// what an act looks like. Takes a GPU, ffmpeg (on the PATH, or its path in
// FFMPEG) for the acts that have clips, and about five minutes.
//
// A clip starts on its still's own frame, so where the picture changed the clip
// goes, until render-landing-clips.mjs has made the new one.
//
// Imports TypeScript, so it needs Node 22.18 or later.
//
// usage (from banterblogs-nextjs/):
//   node scripts/render-landing-stills.mjs                  every act
//   node scripts/render-landing-stills.mjs gateway          only these; the others keep what they have
import { ACTS } from '../src/components/landing/acts.ts';
import { readFrame } from './film/browser.mjs';
import { firstOf } from './film/encode.mjs';
import { MOMENT } from './film/loops.mjs';
import { ORIENTATIONS, addressesIn, covers, drawnTogether, fileAt, fromStill, readManifest, sweep, withFilm, writeHashed, writeManifest } from './film/media.mjs';

/** The largest suits a phone with three pixels to a CSS pixel, and a laptop with two. */
const WIDTHS = { portrait: [540, 780, 1170], landscape: [960, 1440, 2160] };
/** At 50 the clouds of the Milky Way come out smudged, without their faint stars, and it shows on the densest screen. */
const FORMATS = {
  // full colour resolution: the ember lines are one pixel wide
  avif: { quality: 70, effort: 6, chromaSubsampling: '4:4:4' },
  webp: { quality: 86, effort: 6, smartSubsample: true },
};

/** One rendered frame as a still: what is in the file for each width and format, best format first. */
async function encode(orientation, frame) {
  const still = {};
  for (const [format, options] of Object.entries(FORMATS)) {
    still[format] = [];
    for (const width of WIDTHS[orientation]) {
      const height = Math.round((width * frame.height) / frame.width);
      const bytes = await drawnTogether(frame, width, height)[format](options).toBuffer();
      still[format].push({ width, height, bytes });
    }
  }
  return still;
}

/** Whether a clip, whole as it is listed, still comes in over this still without a jump. */
async function stillCovers(orientation, { sources }, { avif }) {
  for (const { src, width, height } of sources) {
    if (!covers(await fromStill(orientation, await firstOf(fileAt(src), { width, height }), { width, height }, avif[avif.length - 1].bytes))) return false;
  }
  return true;
}

const asked = process.argv.slice(2);
for (const id of asked) if (!ACTS.some((act) => act.id === id)) throw new Error(`there is no act "${id}": ${ACTS.map((act) => act.id).join(', ')}`);
const drawn = asked.length > 0 ? ACTS.filter(({ id }) => asked.includes(id)) : ACTS;
/** @type {Record<string, Record<string, Awaited<ReturnType<typeof encode>>>>} */
const stills = Object.fromEntries(drawn.map(({ id }) => [id, {}]));
/** the first file of each clip that fits the new still */
const fitting = new Set();
await withFilm(async (open) => {
  for (const orientation of ORIENTATIONS) {
    const page = await open(orientation);
    for (const { id, rest } of drawn) {
      const still = await encode(orientation, await readFrame(page, rest, MOMENT));
      stills[id][orientation] = still;
      const clip = readManifest().acts[id]?.clip?.[orientation];
      if (clip && (await stillCovers(orientation, clip, still))) fitting.add(clip.sources[0].src);
      const sizes = Object.entries(still).map(([format, files]) => `${format} ${files.map(({ bytes }) => Math.round(bytes.length / 1000)).join('/')} KB`);
      console.log(`${orientation} ${id} at ${rest}: ${sizes.join(', ')}`);
    }
    await page.close();
  }
});

const written = Object.fromEntries(
  Object.entries(stills).map(([id, both]) => [
    id,
    Object.fromEntries(
      Object.entries(both).map(([orientation, still]) => [
        orientation,
        Object.fromEntries(
          Object.entries(still).map(([format, files]) => [
            format,
            files.map(({ width, height, bytes }) => ({ src: writeHashed(`${id}-${orientation}-${width}w`, format, bytes), width, height, bytes: bytes.length })),
          ]),
        ),
      ]),
    ),
  ]),
);
// Listed in one go once all of them are there, in the manifest as it is now: another run may have added to it meanwhile.
const manifest = { ...readManifest(), provisional: false };
const before = manifest.acts;
const lost = new Set();
manifest.acts = Object.fromEntries(
  ACTS.map(({ id, rest }) => {
    if (!written[id]) return [id, before[id]];
    const clips = Object.entries(before[id]?.clip ?? {}).filter(([, { sources }]) => fitting.has(sources[0].src) || void lost.add(id));
    return [id, { rest, stills: written[id], clip: clips.length > 0 ? Object.fromEntries(clips) : null }];
  }),
);
writeManifest(manifest);
sweep(addressesIn(before));
if (lost.size > 0) console.warn(`These stills changed, so their clips are gone: node scripts/render-landing-clips.mjs ${[...lost].join(' ')}`);
