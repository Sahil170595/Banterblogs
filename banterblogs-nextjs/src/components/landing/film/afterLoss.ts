// What the page does when the film stops for good (onContextLost). A driver
// update, a laptop that changes its graphics processor or too many tabs take the
// context away, and the browser usually gives it back within a second: then the
// film is built once more, on the same canvas, where the reader is.

/** ms the browser gets to give the context back */
export const RESTORE_LIMIT_MS = 4000;
/** ms within which a second loss says that a third would follow */
export const LOST_AGAIN_MS = 60_000;

/**
 * One for each canvas. Call it as the film stops, after disposing of it: resolves true when a new film may be made on
 * the canvas, false when the page has to do without one.
 */
export function createLossGate(canvas: HTMLCanvasElement): (signal?: AbortSignal) => Promise<boolean> {
  let lostAt = -Infinity;
  // without this the browser never gives the context back. The film does the same, but may be gone before the event comes
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  return (signal) => {
    const now = performance.now();
    const isAgain = now - lostAt < LOST_AGAIN_MS;
    lostAt = now;
    // a film that failed with its context in hand would fail again
    const isLost = canvas.getContext('webgl2')?.isContextLost() ?? false;
    if (isAgain || !isLost || signal?.aborted) return Promise.resolve(false);
    return new Promise((resolve) => {
      const settle = (isBack: boolean) => {
        clearTimeout(limit);
        canvas.removeEventListener('webglcontextrestored', onBack);
        signal?.removeEventListener('abort', onAbort);
        resolve(isBack);
      };
      const onBack = () => settle(true);
      const onAbort = () => settle(false);
      const limit = setTimeout(() => settle(false), RESTORE_LIMIT_MS);
      canvas.addEventListener('webglcontextrestored', onBack);
      signal?.addEventListener('abort', onAbort);
    });
  };
}
