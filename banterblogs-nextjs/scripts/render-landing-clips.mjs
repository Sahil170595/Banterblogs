// Renders the landing's clips from the film itself: a short loop for each act,
// which plays over the act's still on touch devices. film/loops.mjs says what
// each of them does. Every frame is drawn at its exact place in the film and
// second of its motion, so nothing is recorded in real time. The first is the
// still's own frame: the clip fades in over it without a jump.
//
// Run render-landing-stills.mjs first. Takes a GPU, ffmpeg with libx265 and
// libx264 (on the PATH, or its path in FFMPEG), and about an hour for all.
//
// Imports TypeScript, so it needs Node 22.18 or later.
//
// usage (from banterblogs-nextjs/):
//   node scripts/render-landing-clips.mjs                  every act
//   node scripts/render-landing-clips.mjs echo gateway     only these; the others keep what they have
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { readFrame } from './film/browser.mjs';
import { checkEncoders, encodeAll, keep } from './film/encode.mjs';
import { dissolve } from './film/light.mjs';
import { FPS, LOOPS, MOMENT, framesOf, picturesOf, roundOf } from './film/loops.mjs';
import { SAME_FRAME, addressesIn, covers, drawnTogether, fileAt, fromStill, largestOf, readManifest, sweep, withFilm, writeHashed, writeManifest } from './film/media.mjs';

/** Of each orientation that has clips: the size of its largest still, or the picture would soften as the clip comes in over it. */
const SIZES = { portrait: { width: 1170, height: 2364 } };
/** Frames on their way from the page at once: one is drawn while the last ones are still being sent. */
const AHEAD = 3;
/** x265 keeps some eight threads busy with a picture of this size. */
const ENCODERS = Math.max(1, Math.floor(availableParallelism() / 8));

async function drawFrame(page, loop, index, size) {
  const pictures = await Promise.all(
    picturesOf(loop, index).map(async ({ u, time, calls, share }) => ({
      share,
      data: await drawnTogether(await readFrame(page, u, time, MOMENT, roundOf(loop, index, calls)), size.width, size.height).raw().toBuffer(),
    })),
  );
  const [from, to] = pictures;
  return to ? dissolve(from.data, to.data, to.share) : from.data;
}

/** The frames of a loop in order, a few of them on their way at a time. */
async function* framesFor(page, loop, size) {
  const coming = [];
  for (let index = 0; index < framesOf(loop); index++) {
    const frame = drawFrame(page, loop, index, size);
    // one that fails is reported when its turn comes, and does not end the run before the folder is cleared
    frame.catch(() => {});
    coming.push(frame);
    if (coming.length > AHEAD) yield coming.shift();
  }
  yield* coming;
}

/** Read anew each time: another run may have drawn it again. */
const stillOf = (id, orientation) => largestOf(readManifest().acts[id].stills[orientation]);

const asked = process.argv.slice(2);
for (const id of asked) if (!(id in LOOPS)) throw new Error(`there is no act "${id}": ${Object.keys(LOOPS).join(', ')}`);
const ids = asked.length > 0 ? asked : Object.keys(LOOPS);

/** Makes the files of a loop that has been drawn, holds them against its still, and lists them. */
async function finish(id, orientation, kept) {
  const size = SIZES[orientation];
  const frames = framesOf(LOOPS[id]);
  const files = [];
  const encoded = await encodeAll(kept, size, frames, LOOPS[id].allMoves ? 'all' : 'parts');
  const still = stillOf(id, orientation);
  for (const { name, type, bytes, light, peak, first, width, height } of encoded) {
    const from = await fromStill(orientation, first, { width, height }, readFileSync(fileAt(still)));
    const made = `${(bytes.length / 1e6).toFixed(1)} MB, at most ${(peak / 1e6).toFixed(1)} Mbit/s, its light ${(light * 100).toFixed(1)} % off`;
    console.log(`${orientation} ${id} ${name}: ${made}; from its still ${(from.apart * 100).toFixed(3)} % apart, brightness ${from.brightness.toFixed(2)}, in one place ${from.farthest.toFixed(1)}`);
    if (!covers(from)) {
      throw new Error(`${orientation} ${id} ${name} does not look like its still once it is encoded, and would jump as it covers it`);
    }
    files.push({ name, type, width, height, bytes });
  }
  // all of it in one go, in the manifest as it is now: another run may have added to it
  if (stillOf(id, orientation) !== still) throw new Error(`the still of ${orientation} ${id} was drawn again meanwhile`);
  const sources = files.map(({ name, type, width, height, bytes }) => ({
    src: writeHashed(`${id}-${orientation}-${name}-${width}x${height}`, 'mp4', bytes), type, width, height, bytes: bytes.length,
  }));
  const manifest = readManifest();
  const act = manifest.acts[id];
  const replaced = addressesIn(act.clip?.[orientation] ?? {});
  act.clip = { ...act.clip, [orientation]: { ...size, fps: FPS, frames, sources } };
  // after each one: a run that is stopped keeps what it has made
  writeManifest(manifest);
  sweep(replaced);
}

await checkEncoders();
const folder = mkdtempSync(path.join(tmpdir(), 'landing-clips-'));
/** @type {Set<Promise<void>>} */
const encoding = new Set();
/** one clip that fails does not take the others with it */
const failures = [];
try {
  await withFilm(async (open) => {
    for (const [orientation, size] of Object.entries(SIZES)) {
      const page = await open(orientation);
      for (const id of ids) {
        // a loop without loss is up to 1 GB, so no more of them wait than are being encoded
        while (encoding.size >= ENCODERS) await Promise.race(encoding);
        const first = await drawFrame(page, LOOPS[id], 0, size);
        if (!covers(await fromStill(orientation, first, size, readFileSync(fileAt(stillOf(id, orientation)))), SAME_FRAME)) {
          failures.push(new Error(`${orientation} ${id} is another picture than its still: node scripts/render-landing-stills.mjs ${id}`));
          continue;
        }
        const kept = path.join(folder, `${id}-${orientation}.mkv`);
        await keep(kept, size, framesFor(page, LOOPS[id], size));
        console.log(`${orientation} ${id}: ${framesOf(LOOPS[id])} frames drawn`);
        const job = finish(id, orientation, kept)
          .catch((error) => failures.push(error))
          .then(() => {
            encoding.delete(job);
            rmSync(kept, { force: true });
          });
        encoding.add(job);
      }
      await page.close();
    }
  });
} catch (error) {
  // told at once: the clips that are being encoded are finished first
  console.error(error);
  failures.unshift(error);
}
await Promise.all(encoding);
// ffmpeg may still be letting go of a file
rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
if (failures.length > 0) throw new AggregateError(failures, failures.map(({ message }) => message).join('\n'));
