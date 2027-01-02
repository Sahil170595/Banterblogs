import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOST_AGAIN_MS, RESTORE_LIMIT_MS, createLossGate } from '../afterLoss';

function lostCanvas(isLost = true): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getContext').mockReturnValue({ isContextLost: () => isLost } as WebGL2RenderingContext);
  return canvas;
}
const giveBack = (canvas: HTMLCanvasElement) => canvas.dispatchEvent(new Event('webglcontextrestored'));

describe('after the graphics context is lost', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => void vi.useRealTimers());

  it('builds the film again when the browser gives the context back', async () => {
    const canvas = lostCanvas();
    const mayRebuild = createLossGate(canvas)();
    giveBack(canvas);
    await expect(mayRebuild).resolves.toBe(true);
  });

  it('asks for the context back even if the film is gone before the browser says that it took it', () => {
    const canvas = lostCanvas();
    void createLossGate(canvas)();
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    giveBack(canvas);
  });

  it('does without it when the context does not come back in time', async () => {
    const mayRebuild = createLossGate(lostCanvas())();
    vi.advanceTimersByTime(RESTORE_LIMIT_MS);
    await expect(mayRebuild).resolves.toBe(false);
  });

  it('does without it when the context goes again soon, but not when it goes much later', async () => {
    const canvas = lostCanvas();
    const onLost = createLossGate(canvas);
    const first = onLost();
    giveBack(canvas);
    await expect(first).resolves.toBe(true);
    vi.advanceTimersByTime(LOST_AGAIN_MS - 1);
    await expect(onLost()).resolves.toBe(false);
    vi.advanceTimersByTime(LOST_AGAIN_MS + 1);
    const later = onLost();
    giveBack(canvas);
    await expect(later).resolves.toBe(true);
  });

  it('does not try again after a failure that was not a lost context', async () => {
    await expect(createLossGate(lostCanvas(false))()).resolves.toBe(false);
  });

  it('stops waiting when the page goes away', async () => {
    const page = new AbortController();
    const mayRebuild = createLossGate(lostCanvas())(page.signal);
    page.abort();
    await expect(mayRebuild).resolves.toBe(false);
  });
});
