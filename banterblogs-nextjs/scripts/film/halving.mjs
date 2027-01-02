// Takes the pictures of a loop through halved.mjs on several threads, for it
// looks at every pixel of hundreds of them. Started as a thread, this file is
// one of those.
import { once } from 'node:events';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { halved } from './halved.mjs';
import { SQUARE, squaresIn } from './light.mjs';

/** x265 takes what is left, and it is the slower of the two. */
const THREADS = Math.max(1, Math.floor(availableParallelism() / 4));

/** What a place gets of three numbers a square: between the middles of the four squares about it, so that no edge shows. */
function smoothly(numbers, size) {
  const [across, down] = squaresIn(size);
  const within = (at, count) => Math.min(Math.max(at / SQUARE - 0.5, 0), count - 1);
  return (x, y, out) => {
    const [u, v] = [within(x, across), within(y, down)];
    const [left, top] = [Math.floor(u), Math.floor(v)];
    const [right, bottom] = [Math.min(left + 1, across - 1), Math.min(top + 1, down - 1)];
    for (let c = 0; c < 3; c++) {
      const along = (row) => numbers[3 * (row * across + left) + c] * (1 - u + left) + numbers[3 * (row * across + right) + c] * (u - left);
      out[c] = along(top) * (1 - v + top) + along(bottom) * (v - top);
    }
  };
}

if (!isMainThread) {
  parentPort.on('message', ({ picture, size, bits, times }) => {
    const planes = halved(picture, size, bits, smoothly(times, size));
    parentPort.postMessage(planes, [planes.buffer]);
  });
}

/**
 * Every picture as a video has it, in order.
 * @param {AsyncIterable<Uint8Array>} pictures
 * @param {(index: number) => Float32Array} timesIn how much more of each light the squares of a picture get
 */
export async function* halveAll(pictures, size, bits, timesIn) {
  const threads = Array.from({ length: THREADS }, () => new Worker(new URL(import.meta.url)));
  const coming = [];
  let index = 0;
  const halve = async (thread, picture, times) => {
    const answer = once(thread, 'message');
    thread.postMessage({ picture, size, bits, times });
    return (await answer)[0];
  };
  try {
    for await (const picture of pictures) {
      // each thread has one picture at a time, and they take turns: the one whose turn it is has given back its last
      if (coming.length === threads.length) yield await coming.shift();
      const planes = halve(threads[index % threads.length], picture, timesIn(index));
      // one that fails is reported when its turn comes
      planes.catch(() => {});
      coming.push(planes);
      index++;
    }
    for (const planes of coming) yield await planes;
  } finally {
    await Promise.all(threads.map((thread) => thread.terminate()));
  }
}
