// What each act does in its short loop, and which pictures of the film that
// takes. Pure data and arithmetic: ../render-landing-clips.mjs draws them.
//
// A loop starts and ends on the act's own rest, which is its still. Between
// them the position moves away and back, or runs through a stretch once and
// dissolves back to its beginning. The sky behind the archive and whoever
// walks there stand still all through it: what had moved on would be seen twice
// while it dissolves.
import { ACTS } from '../../src/components/landing/acts.ts';

export const FPS = 30;
/** Seconds into the film's ambient motion at which every still is taken, and every loop starts: each act is busy by then. */
export const MOMENT = 12;
/** Seconds in which a loop's end becomes its beginning. Shorter shows as a cut, longer as two pictures. */
const CLOSES_IN = 1;
/** Seconds in which the calls go out before one run becomes the next: half of a beam over none is a band of grey smoke. */
const CALLS_OUT_IN = 0.6;

/**
 * @typedef {readonly [second: number, u: number]} Stop where the film stands at that second; it eases from one to the next
 * @typedef {object} Loop
 * @property {number} seconds
 * @property {readonly (readonly Stop[])[]} runs one after the other; where two overlap, the first dissolves into the second
 * @property {boolean} [swings] Ambient time goes forward and back, and nothing has to dissolve: for machines that would
 *   be seen twice. What only ever goes one way has a clock of its own (roundOf). The others let it flow, and the last
 *   second dissolves into what came before the first.
 * @property {boolean} [even] at an even pace, not eased
 * @property {boolean} [allMoves] Nothing moves but the stars and the hot gas, by their own clock, and nothing has to
 *   dissolve. But they are hundreds of thousands, all over the picture (encode.mjs).
 */

/** @type {Readonly<Record<import('../../src/components/landing/acts.ts').ActId, Loop>>} */
export const LOOPS = {
  // a few stars glint, and the gateway comes a little nearer
  open: { seconds: 8, runs: [[[0, 0], [3.5, 0.05], [7, 0]]] },
  // the iris opens on the barrel, and shuts
  banterpacks: { seconds: 8, runs: [[[0, 1.4], [0.3, 1.4], [3.4, 1.497], [4, 1.497], [7, 1.4]]] },
  // the armour closes over the pins, and parts; a swell of their heat takes 6.98 s
  banterhearts: { seconds: 7, runs: [[[0, 2.6], [3, 2.44], [6, 2.6]]] },
  // the tunnels between the modules let go, and lock again
  'chimera-multi-agent': { seconds: 7, swings: true, runs: [[[0, 3.72], [0.3, 3.72], [3.4, 3.55], [6.7, 3.72]]] },
  // the wheel goes by outside the window
  'jarvis-console': { seconds: 8, runs: [[[0, 4.7], [3.5, 4.365], [7, 4.7]]] },
  // the probe drops back in its tunnel, comes up again, and its ring lights; it bobs twice, each time in 3.70 s
  chimeraforge: { seconds: 7.4, runs: [[[0, 5.52], [2.5, 5.49], [6.4, 5.52]]] },
  // the dishes fold, and open to their channels
  echo: { seconds: 8, swings: true, runs: [[[0, 6.65], [3.8, 6.28], [7.8, 6.65]]] },
  // the phone shuts, and comes apart
  chimeradroid: { seconds: 8, runs: [[[0, 7.56], [0.3, 7.56], [3.2, 7.32], [3.9, 7.32], [7, 7.56]]] },
  // the craft sets down, lifts off, and hangs in the air
  'project-wyvern': { seconds: 8, swings: true, runs: [[[0, 8.52], [2.2, 8.43], [5, 8.6], [7.8, 8.52]]] },
  // the gas and the bright stars go round the hole
  chimera: { seconds: 7, allMoves: true, runs: [[[0, 9.8], [6, 9.8]]] },
  // the sentence once more, call by call, and then all of it: from where the camera has come to rest
  gateway: { seconds: 8, even: true, swings: true, runs: [[[0, 11.1], [1.7, 11.1]], [[1, 10.66], [6.6, 11.1], [8, 11.1]]] },
  // the last of the floor comes up, and lies down flat again. Little moves between 13.26 and the end
  'this-site': { seconds: 8, runs: [[[0, 13.6], [0.9, 13.26], [3.6, 13.115], [6.3, 13.26], [7, 13.6]]] },
};

const smooth = (x) => x * x * (3 - 2 * x);

/** Where a run has the film at this second. It stands still before its first stop and after its last. */
function positionAt(run, second, even) {
  const next = run.findIndex(([at]) => at > second);
  if (next === 0) return run[0][1];
  if (next === -1) return run[run.length - 1][1];
  const [[from, u], [to, v]] = [run[next - 1], run[next]];
  const share = (second - from) / (to - from);
  return u + (v - u) * (even ? share : smooth(share));
}

export const framesOf = ({ seconds }) => Math.round(seconds * FPS);

/**
 * The clock of the stars, the gas and all that only ever goes one way, in frame `index` of a loop that does not dissolve.
 * It runs on, and each of them goes back to where it began at its own moment (film/engine/galaxy/orbits.ts), or comes by a
 * whole number of times (film/engine/onward.ts). In the other loops theirs is the picture's.
 * @param {Loop} loop
 */
export const roundOf = ({ seconds, swings = false, allMoves = false }, index, calls = 1) =>
  swings || allMoves ? { time: MOMENT + index / FPS, over: index / framesOf({ seconds }), seconds, calls } : undefined;

/**
 * The pictures frame `index` of a loop is made of, and the share each has in it: one, or two while one dissolves into the
 * other. calls: how much light the calls have in it.
 * @param {Loop} loop
 * @returns {{ u: number, time: number, share: number, calls: number }[]}
 */
export function picturesOf({ seconds, runs, swings = false, even = false, allMoves = false }, index) {
  const second = index / FPS;
  const swung = swings ? (seconds / Math.PI) * Math.sin((Math.PI * second) / seconds) ** 2 : second;
  const time = MOMENT + (allMoves ? 0 : swung);
  const on = runs.filter((run) => run[0][0] <= second);
  const run = on[on.length - 1];
  const left = runs[on.length] ? Math.min(Math.max((runs[on.length][0][0] - second) / CALLS_OUT_IN, 0), 1) : 1;
  const here = { u: positionAt(run, second, even), time, calls: smooth(left) };
  const before = on[on.length - 2];
  if (before) {
    const [from] = run[0];
    const [until] = before[before.length - 1];
    if (second < until) {
      const share = smooth((second - from) / (until - from));
      return [{ u: positionAt(before, second, even), time, calls: 0, share: 1 - share }, { ...here, share }].filter((one) => one.share > 0);
    }
  }
  const closing = swings || allMoves ? 0 : (second - (seconds - CLOSES_IN)) / CLOSES_IN;
  if (closing <= 0) return [{ ...here, share: 1 }];
  const share = smooth(closing);
  return [
    { ...here, share: 1 - share },
    { u: positionAt(runs[0], 0, even), time: time - seconds, calls: 1, share },
  ];
}

for (const { id, rest } of ACTS) {
  const [[[, start]]] = LOOPS[id].runs;
  if (start !== rest) throw new Error(`the loop of ${id} starts at ${start}, its still is taken at ${rest}`);
}
