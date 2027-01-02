/** ms to wait for the GPU to wake before going ahead without it */
const WAKE_LIMIT = 3000;

/** `unfit`: WebGL is there, but the film would hold the page (isFit in gpu.ts). `unknown`: ask on the page, no worker could say. */
export type GpuAnswer = 'ready' | 'unfit' | 'unknown';

/**
 * Wakes the GPU and says whether there is one that the film may have (wake.worker.ts). Call it before createFilm: the first context of a page
 * waits for the GPU to wake, and asked for on the page it would hold the page for as long.
 */
export function wakeGpu(signal: AbortSignal): Promise<GpuAnswer> {
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    const end = (answer: GpuAnswer) => {
      clearTimeout(limit);
      signal.removeEventListener('abort', giveUp);
      worker?.terminate();
      resolve(answer);
    };
    const giveUp = () => end('unknown');
    const limit = setTimeout(giveUp, WAKE_LIMIT);
    /** Without it the page itself waits for the GPU to wake; nothing else is lost. */
    const goWithout = (error: unknown) => {
      console.warn('[landing film] no worker to wake the GPU with', error);
      giveUp();
    };
    signal.addEventListener('abort', giveUp);
    if (signal.aborted) {
      giveUp();
      return;
    }
    try {
      worker = new Worker(new URL('./wake.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<GpuAnswer>) => end(data);
      worker.onerror = ({ message }) => goWithout(message);
    } catch (error) {
      goWithout(error);
    }
  });
}
