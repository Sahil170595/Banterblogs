import type { Job } from './jobs';
import { runJob } from './modelling';

// The worker's shell round runJob(): a job comes in, its result goes out.

/** Width of one character, and the height of a line, as a canvas that draws nothing measures them. */
const CHARACTER = 8;

/**
 * Art that a machine draws on a canvas is not needed here, where the machine is only stood up for its occlusion. A real
 * canvas, even a software one, first asks the GPU process for a channel; that queues behind the shader compiler, and
 * the page then stands still until this worker has ended. So a canvas here takes every call and draws nothing.
 */
function deafContext(this: OffscreenCanvas, kind: string): object | null {
  if (kind !== '2d') return null;
  const pixels = (width: number, height: number) => ({
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  });
  const answers: Record<PropertyKey, unknown> = {
    canvas: this,
    getImageData: (_x: number, _y: number, width: number, height: number) => pixels(width, height),
    createImageData: pixels,
    measureText: (text: string) => ({
      width: String(text).length * CHARACTER,
      actualBoundingBoxAscent: CHARACTER,
      actualBoundingBoxDescent: 2,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: String(text).length * CHARACTER,
    }),
  };
  /** what a call gives back: a gradient or a pattern, for all it matters */
  const nothing = { addColorStop() {}, setTransform() {} };
  return new Proxy(answers, { get: (known, key) => (key in known ? known[key] : () => nothing) });
}

if (typeof OffscreenCanvas !== 'undefined') {
  Object.defineProperty(OffscreenCanvas.prototype, 'getContext', { value: deafContext });
}

addEventListener('message', ({ data: job }: MessageEvent<Job>) => {
  try {
    const { result, transfer } = runJob(job);
    postMessage(result, { transfer });
  } catch (error) {
    // the page logs it, with the name of what is missing
    const text = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
    postMessage({ id: job.id, error: text });
  }
});
