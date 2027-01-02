// Where the bytes of a loop go: its ends finer than the rest, and no second of
// it more than a decoder has to take.

/** pictures: what moves no faster than in these is as slow as at rest, and the fast ones after them hide that they are coarser */
const SLOW = { first: 4, last: 6 };
/** pictures: over so many it gets finer before the last ones */
const SHARPENS_IN = 8;
/** How much coarser the pictures are over which it gets finer. */
const LESS_FINE = 3;

/**
 * A loop in which only parts move comes to rest on its first picture. Encoded as the rest of it, the two are off the
 * drawing each in its own way, and the whole sky changes its grain in one step where the loop begins again. So both are as
 * near to the drawing as makes no difference: the last ones while they still move, for a picture at rest would be seen to
 * sharpen. And the slow pictures after the first, or they hold and then jump.
 * For both encoders a zone is its first picture, its last and its quantiser.
 * @param {number} frames
 * @param {readonly number[]} rests how many of them it stands still at its start and at its end, as restsOf() in steps.mjs tells
 * @param {{ one: 0 | 1, finest: number }} encoder the number of its first picture: x264 counts from zero, and x265 from one.
 * And the quantiser of both ends: at 15, two pictures of the same thing differ by half a level in the mean, and at 20 to 23 by one and a half
 */
export function finerAt(frames, [before, after], { one, finest }) {
  const fine = frames - after - SLOW.last;
  const zones = [
    [0, before + SLOW.first, finest],
    [fine - SHARPENS_IN, fine - 1, finest + LESS_FINE],
    [fine, frames - 1, finest],
  ];
  return `zones=${zones.map(([from, to, quantiser]) => `${from + one},${to + one},q=${quantiser}`).join('/')}`;
}

/**
 * Bits a second that a decoder has to take at the level a file says it is of: HEVC in its Main tier, and H.264 High.
 * @type {Readonly<Record<string, number>>}
 */
export const MOST_AT_LEVEL = { L120: 12e6, L123: 20e6, L150: 25e6, L153: 40e6, '640028': 25e6, '640029': 62.5e6, '640032': 168.75e6 };

/** The level in the type of a file, as it is called above. */
export const levelIn = (type) => /\.(L\d+)\.90"$|avc1\.(\w+)"$/.exec(type)?.slice(1).find(Boolean) ?? type;

/** The bits of a loop's heaviest second. It plays round and round, so that may be the one in which it begins again. */
export function mostInASecond(sizes, fps) {
  let second = sizes.slice(0, fps).reduce((sum, size) => sum + size, 0);
  let most = second;
  sizes.forEach((size, i) => {
    second += sizes[(i + fps) % sizes.length] - size;
    most = Math.max(most, second);
  });
  return 8 * most;
}

/** Whether a loop with pictures of these sizes (bytes) has a second that a decoder of this level may not keep up with. */
export function tooFast(sizes, fps, level) {
  const allowed = MOST_AT_LEVEL[level];
  if (!allowed) throw new Error(`what a decoder takes at ${level} is not listed in rate.mjs`);
  return mostInASecond(sizes, fps) > allowed;
}
