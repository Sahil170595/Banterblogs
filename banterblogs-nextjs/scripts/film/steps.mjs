// How far apart the neighbouring pictures of a loop are, and whether a file of
// it stands still where the loop moves: a picture that is shown twice is seen
// as a stutter, and nothing else about the file tells.

/** mean levels of 255 between two pictures: less is a loop at rest, whose small changes an encoder may leave out */
const MOVES = 0.3;
/** a file's step is smaller than the loop's own where detail is lost; one of less than this share of it is a repeat */
const REPEATS = 0.25;

/**
 * The pictures that a file shows twice.
 * @param {readonly number[]} drawn the steps from one picture to the next, as they were drawn
 * @param {readonly number[]} encoded the same in the file
 * @returns {number[]}
 */
export const heldIn = (drawn, encoded) => drawn.flatMap((step, index) => (step > MOVES && encoded[index] < step * REPEATS ? [index] : []));

/** seconds: nothing at the ends of a loop is made finer for longer than this */
const MOST_AT_REST = 1.5;

/**
 * How many pictures a loop stands still before it moves, and after it has.
 * @param {readonly number[]} drawn
 * @param {number} fps
 */
export function restsOf(drawn, fps) {
  const moves = drawn.map((step) => step > MOVES);
  const rests = [moves.indexOf(true), drawn.length - moves.lastIndexOf(true)];
  return rests.map((pictures) => Math.min(Math.max(pictures, 0), MOST_AT_REST * fps));
}
