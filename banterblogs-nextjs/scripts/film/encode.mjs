// Turns the pictures of a loop into its two files with ffmpeg: one as large as
// the still, and a smaller H.264 for a phone that cannot decode that. Each is as
// good as it has to be for the stars to stay as sharp and as gold as in the
// still, and as large as that makes it. The large one is HEVC, but H.264 where
// all of the picture moves: there HEVC lays a brown veil over the dark between
// the grains, and turns gold ones grey. Not AV1: it needs twice the bytes there
// before its colours stop breaking into blocks.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { halveAll } from './halving.mjs';
import { lightsIn } from './light.mjs';
import { FPS } from './loops.mjs';
import { finerAt, levelIn, mostInASecond, tooFast } from './rate.mjs';
import { heldIn, restsOf } from './steps.mjs';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = path.join(path.dirname(FFMPEG), path.basename(FFMPEG).replace('ffmpeg', 'ffprobe'));

// swscale's quick conversion rounds down
const TO_SCREEN_COLOURS = 'scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp';
const TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

/**
 * x265 takes the level from the picture's size, and that one is for 25 Mbit/s: a file with more has to say so, and this one
 * allows 40. Said when it is done: told of the level x265 keeps to its rate, and makes the first picture too coarse.
 */
const SAID_LEVEL = ['-bsf:v', 'hevc_metadata=level=5.1'];

/**
 * Where a loop is fine at first and coarser from then on, x265 finds that the dark sky is good enough as it was and leaves it
 * out: dim stars stand still, double or go out while the sky moves on. So it looks at every block to the end.
 */
const NO_SHORTCUTS = ':rskip=0:no-early-skip=1';

const H264 = ['-c:v', 'libx264', '-preset', 'veryslow', '-profile:v', 'high'];
// colours finer than the light, or the dark between gold grains is mottled
const H264_COLOURS = 'aq-mode=3:chroma-qp-offset=-8';
const h264Type = ({ level }) => `video/mp4; codecs="avc1.6400${level.toString(16)}"`;

/**
 * Where every grain moves, all pictures are as fine as one another (ipratio, qcomp). With coarser ones between, the gas pulses
 * six times a second, and with a finer first one it is less red each time the loop begins again.
 * And the encoder keeps less of what only looks sharp, which is where the dark turns brown (psy-rd).
 */
const ALL_MOVES = 'bframes=0:scenecut=0:ipratio=1:qcomp=1:no-mbtree=1:psy-rd=0.5,0';

/**
 * Best first: the order the page offers them in.
 * `quality` is for how much of the picture moves, as in encodeAll below: a format is made for the loops it has one for.
 * `ends` is what finerAt() in rate.mjs is told for its encoder: the number of a first picture, and the quantiser of both
 * ends of a loop in which only parts move.
 * @type {{ name: string, width?: number, bits: 8 | 10, quality: { parts?: number, all?: number }, ends?: { one: 0 | 1, finest: number }, args: (moves: 'parts' | 'all', ends?: string) => string[], codec: (stream: { level: number }) => string }[]}
 */
export const FORMATS = [
  {
    name: 'hevc',
    // eight show as steps in the dark sky
    bits: 10,
    quality: { parts: 20 },
    // at 15 the heaviest loops have more in a second than their level allows
    ends: { one: 1, finest: 16 },
    // Colours finer than the light, or the dark between gold grains is mottled.
    // Without sao, which rubs out single stars. From rd=5 on the colours count as it decides what a block may leave out:
    // below, dim gold goes grey three pictures after the key frame. Apple plays it only as hvc1
    args: (_, ends) => [
      ...['-c:v', 'libx265', '-preset', 'medium', '-tag:v', 'hvc1', '-x265-params'],
      `log-level=error:rd=5:aq-mode=3:cbqpoffs=-7:crqpoffs=-7:no-sao=1:deblock=-2,-2${NO_SHORTCUTS}:${ends}`,
      ...SAID_LEVEL,
    ],
    codec: ({ level }) => `video/mp4; codecs="hvc1.2.4.L${level}.90"`,
  },
  {
    name: 'large',
    bits: 8,
    quality: { all: 30 },
    args: () => [...H264, '-level:v', '5', '-x264-params', `${H264_COLOURS}:${ALL_MOVES}`],
    codec: h264Type,
  },
  {
    name: 'small',
    // no phone has to decode more than 1920 lines at H.264's level 4.1
    width: 936,
    bits: 8,
    quality: { parts: 21, all: 29 },
    ends: { one: 0, finest: 15 },
    args: (moves, ends) => [
      ...H264,
      ...['-level:v', '4.1', '-x264-params'],
      `${H264_COLOURS}:${moves === 'all' ? ALL_MOVES : `deblock=-2,-2:bframes=2:b-adapt=0:${ends}`}`,
    ],
    codec: h264Type,
  },
];

const refused = (error) =>
  error.code === 'ENOENT' ? new Error(`"${error.path}" was not found. Put ffmpeg on the PATH, or its full path in FFMPEG`) : error;

/** Runs a program to its end. Returns what it wrote; `feed` gets its input. */
export async function run(program, args, feed) {
  const child = spawn(program, args, { stdio: [feed ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  const written = [];
  const said = [];
  child.stdout.on('data', (part) => written.push(part));
  child.stderr.on('data', (part) => said.push(part));
  const ended = new Promise((resolve, reject) => {
    child.on('error', (error) => reject(refused(error)));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${program} ended with ${code}: ${Buffer.concat(said)}`))));
  });
  if (feed) {
    // a program that ends early closes its input: `ended` has the reason
    child.stdin.on('error', () => child.stdin.destroy());
    const fed = feed(child.stdin);
    try {
      await Promise.race([fed, ended]);
    } catch (error) {
      // without its input it ends, and lets go of its file; so does whoever made that
      child.stdin.destroy();
      await Promise.allSettled([fed, ended]);
      await ended;
      throw error;
    }
    child.stdin.end();
  }
  await ended;
  return Buffer.concat(written);
}

/** Fails now, and not after ten minutes of drawing. */
export async function checkEncoders() {
  const known = String(await run(FFMPEG, ['-hide_banner', '-encoders']));
  for (const name of ['libx265', 'libx264']) if (!known.includes(name)) throw new Error(`${FFMPEG} was built without ${name}`);
  await run(FFPROBE, ['-version']);
}

/** How ffmpeg is told of pictures without a file around them. */
const rawPictures = ({ width, height }, pixels) => ['-f', 'rawvideo', '-pix_fmt', pixels, '-s', `${width}x${height}`, '-r', String(FPS)];

/** Keeps the pictures (RGB, eight bits) without loss, so that each format is made from the same ones. */
export const keep = (file, { width, height }, pictures) =>
  run(
    FFMPEG,
    ['-y', '-v', 'error', ...rawPictures({ width, height }, 'rgb24'), '-i', '-', '-c:v', 'libx264rgb', '-qp', '0', '-preset', 'ultrafast', file],
    async (input) => {
      for await (const picture of pictures) {
        // ffmpeg has ended: no more of them have to be drawn
        if (input.destroyed) return;
        if (!input.write(picture)) await Promise.race([once(input, 'drain'), once(input, 'close')]);
      }
    },
  );

const even = (length) => 2 * Math.round(length / 2);

/** The pictures of a kept loop, RGB, one after another. */
async function* keptPictures(kept, { width, height }, frames) {
  // by its number, not by the time in the file, which is in whole milliseconds: every third picture would come twice
  const args = ['-v', 'error', '-r', String(FPS), '-i', kept, '-vf', `scale=${width}:${height}:flags=lanczos,format=rgb24`, '-frames:v', String(frames), '-f', 'rawvideo', '-'];
  const child = spawn(FFMPEG, args, { stdio: ['ignore', 'pipe', 'inherit'] });
  const ended = once(child, 'close');
  const length = width * height * 3;
  let picture = Buffer.alloc(length);
  let filled = 0;
  let count = 0;
  try {
    for await (const part of child.stdout) {
      for (let taken = 0; taken < part.length; ) {
        const more = part.copy(picture, filled, taken);
        taken += more;
        filled += more;
        if (filled < length) continue;
        yield picture;
        count++;
        picture = Buffer.alloc(length);
        filled = 0;
      }
    }
  } finally {
    // whoever needs no more of them is rid of the file as well
    child.kill();
    await ended;
  }
  if (count !== frames) throw new Error(`${kept} has ${count} pictures, not ${frames}`);
}

/** One file. timesIn: how much more light of each colour the squares of a picture get. */
async function encode(kept, file, { args, quality, ends, moves, rests, bits }, size, frames, timesIn) {
  const input = [...rawPictures(size, bits === 8 ? 'yuv420p' : 'yuv420p10le'), ...TAGS, '-i', '-'];
  const output = [...args(moves, ends && finerAt(frames, rests, ends)), '-crf', String(quality[moves]), '-g', String(frames), ...TAGS, '-an', '-movflags', '+faststart', '-fflags', '+bitexact', file];
  await run(FFMPEG, ['-y', '-v', 'error', ...input, ...output], async (into) => {
    for await (const picture of halveAll(keptPictures(kept, size, frames), size, bits, timesIn)) {
      if (into.destroyed) return;
      if (!into.write(picture)) await Promise.race([once(into, 'drain'), once(into, 'close')]);
    }
  });
}

/** Pictures of a file as a screen shows them, RGB, or those of a loop that is kept. */
async function picturesIn(file, at, { width, height }, isKept = false) {
  const colours = isKept ? `scale=${width}:${height}:flags=lanczos` : TO_SCREEN_COLOURS;
  const filters = `select=${at.map((index) => `eq(n\\,${index})`).join('+')},${colours},format=rgb24`;
  const all = await run(FFMPEG, ['-v', 'error', '-i', file, '-vf', filters, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']);
  const length = width * height * 3;
  if (all.length !== length * at.length) throw new Error(`${file} has ${all.length / length} of the pictures ${at.join(', ')}`);
  return at.map((_, i) => all.subarray(i * length, (i + 1) * length));
}

/** The picture a clip starts on, as a screen shows it. */
export const firstOf = async (file, size) => (await picturesIn(file, [0], size))[0];

/** What a row of numbers is between two of them, which stand for the pictures `at`. */
function between(at, rows, index) {
  const next = at.findIndex((one) => one >= index);
  if (next <= 0) return rows[next === 0 ? 0 : rows.length - 1];
  const share = (index - at[next - 1]) / (at[next] - at[next - 1]);
  return rows[next].map((value, i) => rows[next - 1][i] * (1 - share) + value * share);
}

/** The pictures whose light is looked at: the key frame keeps more of it than those after it, and from there on it changes slowly. */
const LOOKED_AT = [0, 1, 2, 4, 8, 15];
const AND_EVERY = FPS;
const lookedAt = (frames) => [...LOOKED_AT, ...Array.from({ length: Math.floor((frames - 1) / AND_EVERY) }, (_, i) => (i + 1) * AND_EVERY), frames - 1];

/** A square with less light than this is the dark sky, and how much of it is lost says nothing. */
const DARK = 0.001;
/** How much less and more light a square may get than it has: what is further off is a few grains that went elsewhere. */
const [LEAST, MOST] = [0.5, 2.2];
/** How often a loop is encoded to see what it loses. Where little moves that is next to nothing. */
const TRIES = { parts: 1, all: 2 };

/**
 * An encoder that runs out of bits blurs the colours of the grains into each other and into the dark: the gas loses red,
 * and blue is where none was. So each part of each picture gets as much more or less of each light as it is going to lose
 * or win. `missed` is how far a file's light is from the drawn one on the whole, as a share of that.
 */
async function timesFor(kept, format, size, frames) {
  const at = [...new Set(lookedAt(frames))];
  const lightsOf = async (file, isKept) => (await picturesIn(file, at, size, isKept)).map((picture) => lightsIn(picture, size));
  const drawn = await lightsOf(kept, true);
  let times = drawn.map((lights) => lights.map(() => 1));
  const timesIn = (index) => between(at, times, index);
  for (let i = 0; i < TRIES[format.moves]; i++) {
    const file = `${kept}.${format.name}.try.mp4`;
    await encode(kept, file, format, size, frames, timesIn);
    const left = await lightsOf(file);
    times = times.map((row, n) =>
      row.map((time, j) => (drawn[n][j] < DARK ? 1 : Math.min(Math.max((time * drawn[n][j]) / Math.max(left[n][j], DARK / 2), LEAST), MOST))),
    );
  }
  const sumsOf = (rows) => [0, 1, 2].map((c) => rows.reduce((sum, row) => sum + row.reduce((all, one, j) => (j % 3 === c ? all + one : all), 0), 0));
  const missed = async (file) => {
    const left = sumsOf(await lightsOf(file));
    return Math.max(...sumsOf(drawn).map((had, c) => Math.abs(left[c] / had - 1)));
  };
  return { timesIn, missed };
}

/** How far the red, green or blue of a file may be off on the whole: more is another gold. */
const MOST_MISSED = 0.03;

/** wide enough to see a picture move, and small enough to go through a loop in a second */
const STEPS_AT = 'scale=390:-2:flags=area,format=yuv420p';
/** How far each picture of a loop is from the one before it, in mean levels of light. */
async function stepsIn(file) {
  const filters = `${STEPS_AT},tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`;
  const said = String(await run(FFMPEG, ['-v', 'error', '-i', file, '-vf', filters, '-f', 'null', '-']));
  return [...said.matchAll(/YAVG=([\d.]+)/g)].map(([, step]) => Number(step));
}

/**
 * Every format of a kept loop, in the page's order, with its type for a <source> and its first picture.
 * @param {'parts' | 'all'} moves how much does: a picture that is all moving grains takes far more, and hides far more
 */
export async function encodeAll(kept, { width, height }, frames, moves) {
  const files = [];
  const drawn = await stepsIn(kept);
  for (const { codec, ...one } of FORMATS.filter(({ quality }) => moves in quality)) {
    const format = { ...one, moves, rests: restsOf(drawn, FPS) };
    const { name } = format;
    const size = format.width ? { width: format.width, height: even((format.width * height) / width) } : { width, height };
    const file = `${kept}.${name}.mp4`;
    const { timesIn, missed } = await timesFor(kept, format, size, frames);
    // one key frame: it only ever plays from its start
    await encode(kept, file, format, size, frames, timesIn);
    const light = await missed(file);
    if (light > MOST_MISSED) throw new Error(`${file} has other colours than the film: its light is ${(light * 100).toFixed(1)} % off`);
    const held = heldIn(drawn, await stepsIn(file));
    if (held.length > 0) throw new Error(`${file} shows pictures twice, and the loop stutters: ${held.join(', ')}`);
    const { packets, streams } = JSON.parse(String(await run(FFPROBE, ['-v', 'error', '-show_streams', '-show_packets', '-of', 'json', file])));
    const type = codec(streams[0]);
    const sizes = packets.map((packet) => Number(packet.size));
    const peak = mostInASecond(sizes, FPS);
    if (tooFast(sizes, FPS, levelIn(type))) throw new Error(`${file} has a second of ${(peak / 1e6).toFixed(1)} Mbit/s, more than ${type} allows`);
    files.push({ name, ...size, type, peak, bytes: readFileSync(file), light, first: await firstOf(file, size) });
  }
  return files;
}
