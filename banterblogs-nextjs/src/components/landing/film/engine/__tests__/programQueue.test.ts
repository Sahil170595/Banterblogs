import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmGone } from '../pace';
import { ProgramQueue } from '../programQueue';

/** A GPU that is done with what it was sent when the test says so. */
function slowGpu() {
  let isDone = false;
  const known = {
    SIGNALED: 1,
    fenceSync: () => {
      isDone = false;
      return {};
    },
    isContextLost: () => false,
    getSyncParameter: () => (isDone ? 1 : 0),
    getParameter: () => null,
  };
  const nothing = () => undefined;
  const gl = new Proxy(known, {
    get: (target, name) => (name in target ? target[name as keyof typeof target] : nothing),
  }) as unknown as WebGL2RenderingContext;
  const finish = async () => {
    isDone = true;
    await vi.advanceTimersByTimeAsync(10);
  };
  return { gl, finish };
}

describe('the queue of programs', () => {
  /** what the page's clock says: it moves only while the page works */
  let clock = 0;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const MANY = 99;
  const pace = { wanted: () => true, askPrograms: () => undefined, between: async <T>(work: () => T) => work() };
  /** work that takes so many ms of the page */
  const takes = (ms: number, sent: string[], name: string) => () => {
    sent.push(name);
    clock += ms;
    return Promise.resolve(name);
  };
  const turn = () => vi.advanceTimersByTimeAsync(0);

  it('gives the page a turn between two handfuls', async () => {
    const queue = new ProgramQueue(slowGpu().gl, MANY, pace);
    const sent: string[] = [];
    const all = ['a', 'b', 'c', 'd'].map((name) => queue.send(takes(4, sent, name)));
    const page = () => {
      sent.push('page');
      if (sent.length < 6) setTimeout(page, 0);
    };
    setTimeout(page, 0);
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toEqual(['a', 'b', 'page', 'c', 'd', 'page']);
    await expect(Promise.all(all)).resolves.toEqual(['a', 'b', 'c', 'd']);
  });

  it('draws when there is nothing to send, one at a time, and sends nothing until the GPU has drawn', async () => {
    const { gl, finish } = slowGpu();
    const queue = new ProgramQueue(gl, MANY, pace);
    const sent: string[] = [];
    const all: Promise<unknown>[] = [
      queue.draw(takes(0, sent, 'draw')),
      queue.draw(takes(0, sent, 'other')),
      queue.send(takes(0, sent, 'a')),
    ];
    await vi.advanceTimersByTimeAsync(50);
    expect(sent).toEqual(['a', 'draw']);
    all.push(queue.send(takes(0, sent, 'b')));
    await vi.advanceTimersByTimeAsync(500);
    expect(sent).toEqual(['a', 'draw']);
    await finish();
    expect(sent).toEqual(['a', 'draw', 'b', 'other']);
    await finish();
    await Promise.all(all);
  });

  /** A driver that is done with a program when the test says so. */
  function slowDriver() {
    const sent: string[] = [];
    const done = new Map<string, () => void>();
    const compiles = (name: string) => () => {
      sent.push(name);
      return new Promise<void>((resolve) => void done.set(name, resolve));
    };
    const has = async (...names: string[]) => {
      for (const name of names) done.get(name)?.();
      await vi.advanceTimersByTimeAsync(10);
      return sent.splice(0);
    };
    return { sent, done, compiles, has };
  }

  it('gives the driver no more than it may have at once', async () => {
    const { gl, finish } = slowGpu();
    const queue = new ProgramQueue(gl, 2, pace);
    const { sent, done, compiles } = slowDriver();
    const all: Promise<unknown>[] = ['a', 'b', 'c', 'd'].map((name) => queue.send(compiles(name)));
    await turn();
    await vi.advanceTimersByTimeAsync(500);
    expect(sent).toEqual(['a', 'b']);
    // a draw is no program
    all.push(queue.draw(takes(0, sent, 'draw')));
    await turn();
    expect(sent).toEqual(['a', 'b', 'draw']);
    await finish();
    done.get('b')?.();
    await turn();
    expect(sent).toEqual(['a', 'b', 'draw', 'c']);
    done.get('a')?.();
    await turn();
    done.get('c')?.();
    done.get('d')?.();
    await Promise.all(all);
  });

  it('sends what is not needed yet when nothing else is left to send, and keeps a place for what comes after it', async () => {
    const queue = new ProgramQueue(slowGpu().gl, 3, pace);
    const { compiles, has } = slowDriver();
    const later = ['x', 'y', 'z'].map((name) => queue.sendLater(compiles(name)));
    const all = ['a', 'b', 'c', 'd'].map((name) => queue.send(compiles(name)));
    expect(await has()).toEqual(['a', 'b', 'c']);
    expect(await has('a')).toEqual(['d']);
    expect(await has('b')).toEqual(['x']);
    expect(await has('c')).toEqual(['y']);
    // there is room for one more, and it is not for that
    expect(await has('d')).toEqual([]);
    all.push(queue.send(compiles('e')), queue.send(compiles('f')));
    // the two that are not needed yet are with the driver as well
    expect(await has()).toEqual(['e']);
    expect(await has('e')).toEqual(['f']);
    expect(await has('x')).toEqual(['z']);
    await has('f', 'y', 'z');
    await Promise.all([...all, ...later]);
  });

  it('sends it one at a time where the driver has one place only, and does not let the next that is needed wait for it', async () => {
    const queue = new ProgramQueue(slowGpu().gl, 1, pace);
    const { compiles, has } = slowDriver();
    const later = ['x', 'y'].map((name) => queue.sendLater(compiles(name)));
    const all = [queue.send(compiles('a'))];
    expect(await has()).toEqual(['a']);
    expect(await has('a')).toEqual(['x']);
    all.push(queue.send(compiles('b')), queue.send(compiles('c')));
    expect(await has()).toEqual(['b']);
    expect(await has('b')).toEqual(['c']);
    expect(await has('x')).toEqual([]);
    expect(await has('c')).toEqual(['y']);
    await has('y');
    await Promise.all([...all, ...later]);
  });

  it('goes on after work that fails', async () => {
    const { gl } = slowGpu();
    const queue = new ProgramQueue(gl, MANY, pace);
    const sent: string[] = [];
    const failed = queue.send(async () => {
      throw new Error('no');
    });
    const heard = expect(failed).rejects.toThrow('no');
    const other = queue.send(takes(0, sent, 'a'));
    await turn();
    await heard;
    await expect(other).resolves.toBe('a');
  });

  it('drops what is left when the film is gone', async () => {
    const { gl } = slowGpu();
    let isWanted = true;
    const queue = new ProgramQueue(gl, MANY, { ...pace, wanted: () => isWanted });
    const sent: string[] = [];
    const dropped = Promise.allSettled([
      queue.send(takes(0, sent, 'a')),
      queue.sendLater(takes(0, sent, 'later')),
      queue.draw(takes(0, sent, 'draw')),
    ]);
    isWanted = false;
    await vi.advanceTimersByTimeAsync(10);
    for (const one of await dropped) expect(one).toMatchObject({ status: 'rejected', reason: expect.any(FilmGone) });
    expect(sent).toEqual([]);
  });
});
