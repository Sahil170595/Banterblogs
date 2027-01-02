import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FPS, LOOPS, MOMENT, framesOf, picturesOf, roundOf } from '../../../../scripts/film/loops.mjs';
import { levelIn, mostInASecond, tooFast } from '../../../../scripts/film/rate.mjs';
import { ACTS } from '../acts';
import { clipsOf, stillsOf, type Orientation } from '../media';

// The clips themselves: the files, and what each loop is made of. Whether the
// first picture of a file looks like its still is checked where it can be, as
// the file is made (scripts/render-landing-clips.mjs).

const PUBLIC = path.join(process.cwd(), 'public');
const CLIP_FILE = /\.([0-9a-f]{8})\.mp4$/;
const clips = ACTS.flatMap(({ id }) => Object.entries(clipsOf(id) ?? {}).map(([orientation, clip]) => ({ id, orientation, clip })));

describe('the files', () => {
  /** The bytes of each picture, from the file's own index: the name of the list, its version, a size for all of them (0: each has its own), and how many. */
  const sizesIn = (file: Buffer) => {
    const list = file.indexOf('stsz', 0, 'latin1');
    return Array.from({ length: file.readUInt32BE(list + 12) }, (_, i) => file.readUInt32BE(list + 16 + 4 * i));
  };
  // the largest picture a phone's decoder takes that stops at 1080 by 1920
  const SMALL = { width: 1080, height: 1920 };

  // when one of these fails: node scripts/render-landing-clips.mjs. A file that is left over, of a run that was stopped or
  // a manifest that was set back, is deleted by hand: the script removes only what it replaces
  it('are there for every act on a phone, and none is left over', () => {
    expect(clips.filter(({ orientation }) => orientation === 'portrait').map(({ id }) => id)).toEqual(ACTS.map(({ id }) => id));
    const served = fs.readdirSync(path.join(PUBLIC, 'landing/film')).filter((name) => CLIP_FILE.test(name));
    expect(clips.flatMap(({ clip }) => clip.sources.map(({ src }) => path.posix.basename(src))).sort()).toEqual(served.sort());
  });

  it('are as many frames as their loop, at its pace', () => {
    for (const { id, orientation, clip } of clips) {
      expect([clip.frames, clip.fps], `${id} ${orientation}`).toEqual([framesOf(LOOPS[id]), FPS]);
    }
  });

  it('are as large as the still they cover, and one is small enough for every phone', () => {
    for (const { id, orientation, clip } of clips) {
      const still = stillsOf(id)[orientation as Orientation].avif.at(-1)!;
      // any smaller, and the picture softens as the clip comes in over its still
      expect([clip.width, clip.height], `${id} ${orientation}`).toEqual([still.width, still.height]);
      for (const { src, width, height } of clip.sources) expect(Math.abs((width * still.height) / still.width - height), src).toBeLessThanOrEqual(1);
      expect(clip.sources.map(({ width, height }) => width <= SMALL.width && height <= SMALL.height), `${id} ${orientation}`).toEqual([false, true]);
    }
  });

  it('are hashed, silent, no more than their level allows, and both H.264 where all of the picture moves', () => {
    for (const { id, orientation, clip } of clips) {
      expect(clip.sources.map(({ type }) => /^video\/mp4; codecs="(?:hvc1|avc1)\./.exec(type)?.[0]), `${id} ${orientation}`).toEqual([
        // at the hole HEVC lays a brown veil over the dark between the grains
        LOOPS[id].allMoves ? 'video/mp4; codecs="avc1.' : 'video/mp4; codecs="hvc1.',
        'video/mp4; codecs="avc1.',
      ]);
      for (const { src, bytes, type } of clip.sources) {
        const file = fs.readFileSync(path.join(PUBLIC, src));
        expect(file.length, src).toBe(bytes);
        const sizes = sizesIn(file);
        expect(sizes, src).toHaveLength(clip.frames);
        expect(tooFast(sizes, clip.fps, levelIn(type)), `${src} has a second of ${mostInASecond(sizes, clip.fps) / 1e6} Mbit/s`).toBe(false);
        expect(CLIP_FILE.exec(src)?.[1], src).toBe(createHash('sha256').update(file).digest('hex').slice(0, 8));
        // an index at the end of the file would have to arrive before the first frame
        const pictures = file.indexOf('mdat', 0, 'latin1');
        const index = file.subarray(0, pictures).toString('latin1');
        expect(index, src).toContain('moov');
        // a track says what it is in the index; among the pictures any four letters turn up by chance
        expect(index, src).toContain('vide');
        expect(index, src).not.toContain('soun');
      }
    }
  });
});

describe.each(ACTS)('the loop of $id', ({ id, rest }) => {
  const loop = LOOPS[id];
  const frames = Array.from({ length: framesOf(loop) }, (_, index) => picturesOf(loop, index));
  /** where the film is in a frame, and its ambient second: of two pictures, by their shares */
  const blend = (index: number, of: 'u' | 'time' | 'calls') => frames[index].reduce((sum, picture) => sum + picture[of] * picture.share, 0);

  it("starts on the still's own frame", () => {
    expect(stillsOf(id)).toBeDefined();
    expect(frames[0]).toEqual([{ u: rest, time: MOMENT, calls: 1, share: 1 }]);
  });

  it('is short, and closes: the frame after its last is its first', () => {
    const [SHORTEST, LONGEST] = [5, 8];
    expect(loop.seconds).toBeGreaterThanOrEqual(SHORTEST);
    expect(loop.seconds).toBeLessThanOrEqual(LONGEST);
    // one frame's step: in the film's position, and in ambient seconds
    const [STEP, TICK] = [0.004, 1.5 / FPS];
    expect(Math.abs(blend(frames.length - 1, 'u') - rest)).toBeLessThan(STEP);
    // the last picture of a loop that dissolves is almost all "just before the first"
    expect(Math.abs(blend(frames.length - 1, 'time') - MOMENT)).toBeLessThan(TICK);
  });

  // light on a line, sparks and dust would run back where the clock of the machines swings back
  it('dissolves as it closes, or has a clock that only goes forward for what goes one way', () => {
    if (frames.slice(-FPS / 2).every((pictures) => pictures.length === 2)) return expect(roundOf(loop, 1)).toBeUndefined();
    const at = (index: number) => roundOf(loop, index)!;
    expect(at(0)).toEqual({ time: MOMENT, over: 0, seconds: loop.seconds, calls: 1 });
    expect(at(frames.length).over).toBe(1);
    expect(at(frames.length).time - at(frames.length).seconds).toBeCloseTo(MOMENT, 9);
    frames.forEach((pictures, index) => index > 0 && expect(at(index).time).toBeGreaterThan(at(index - 1).time));
    for (const pictures of frames.slice(-FPS)) expect(pictures).toHaveLength(1);
  });

  it('has the calls out before one run of it becomes the next, and back as it closes', () => {
    frames.forEach((pictures, index) => {
      const [first, second] = pictures;
      if (second && roundOf(loop, index)) expect(first.calls).toBe(0);
    });
    expect(blend(0, 'calls')).toBe(1);
    expect(blend(frames.length - 1, 'calls')).toBeCloseTo(1, 9);
  });

  it('is one picture, or two that add up to one', () => {
    for (const pictures of frames) {
      expect(pictures.length).toBeLessThanOrEqual(2);
      expect(pictures.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1, 9);
    }
  });
});
