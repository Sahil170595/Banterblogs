import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wakeGpu } from '../wake';

// Whether there is a GPU, asked where the wait for it holds nobody up.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the worker', () => {
  /** What it posts in a browser that opens these contexts: with a caveat refused, and with any allowed. */
  async function answerOf(contexts: { strict: string | null; any?: string | null; lacks?: string } | null) {
    const post = vi.fn();
    vi.stubGlobal('postMessage', post);
    vi.stubGlobal('close', vi.fn());
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    if (contexts) {
      class Canvas {
        getContext(_: string, { failIfMajorPerformanceCaveat = false }) {
          const renderer = failIfMajorPerformanceCaveat ? contexts?.strict : contexts?.any;
          return renderer == null ? null : { getExtension: (name: string) => (name === contexts?.lacks ? null : {}), getParameter: () => renderer };
        }
      }
      vi.stubGlobal('OffscreenCanvas', Canvas);
    }
    vi.resetModules();
    await import('../wake.worker');
    expect(post).toHaveBeenCalledTimes(1);
    return post.mock.calls[0][0];
  }

  it('says that the GPU is awake', async () => {
    await expect(answerOf({ strict: 'ANGLE (NVIDIA GeForce)' })).resolves.toBe('ready');
    // a browser that keeps the name to itself
    await expect(answerOf({ strict: '' })).resolves.toBe('ready');
  });

  it('knows a CPU by the caveat, or by its name', async () => {
    await expect(answerOf({ strict: null, any: 'llvmpipe' })).resolves.toBe('unfit');
    await expect(answerOf({ strict: 'ANGLE (Google, SwiftShader driver)' })).resolves.toBe('unfit');
  });

  it('refuses a browser that would compile on the page, and hold it for half a minute', async () => {
    await expect(answerOf({ strict: 'ANGLE (NVIDIA GeForce)', lacks: 'KHR_parallel_shader_compile' })).resolves.toBe('unfit');
  });

  it('leaves the question to the page where it has no WebGL', async () => {
    await expect(answerOf({ strict: null, any: null })).resolves.toBe('unknown');
    await expect(answerOf(null)).resolves.toBe('unknown');
  });
});

describe('asking it', () => {
  let made: FakeWorker[];
  class FakeWorker {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    terminate = vi.fn();
    constructor() {
      made.push(this);
    }
  }
  beforeEach(() => {
    made = [];
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
  });

  it('passes its answer on, and lets it go', async () => {
    const asked = wakeGpu(new AbortController().signal);
    made[0].onmessage?.({ data: 'unfit' });
    await expect(asked).resolves.toBe('unfit');
    expect(made[0].terminate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['it never answers', () => void vi.runOnlyPendingTimers()],
    ['it does not start', () => made[0].onerror?.({ message: 'blocked' })],
  ])('gives the question back to the page when %s', async (_, happen) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const asked = wakeGpu(new AbortController().signal);
    happen();
    await expect(asked).resolves.toBe('unknown');
    expect(made[0].terminate).toHaveBeenCalledTimes(1);
  });

  it('stops asking for a page that has gone, and asks nothing for one that went before', async () => {
    const page = new AbortController();
    const asked = wakeGpu(page.signal);
    page.abort();
    await expect(asked).resolves.toBe('unknown');
    expect(made[0].terminate).toHaveBeenCalledTimes(1);
    await expect(wakeGpu(page.signal)).resolves.toBe('unknown');
    expect(made).toHaveLength(1);
  });
});
