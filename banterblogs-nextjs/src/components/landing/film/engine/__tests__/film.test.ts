import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actById } from '../../../acts';
import type { FilmFrame, FilmOptions } from '../../types';
import { startFilm } from '../film';
import type { Job, JobResult } from '../jobs';
import { FILM_END } from '../timeline';
import { fakeGpu } from './fakeGpu';

// A film from its start to its end, all of it but the GPU and the workers: when
// the page hears of what, and what is left once it is over.

const FACTS: FilmOptions['facts'] = { reports: [], measurements: 1000 };
const PIXEL = new Uint8Array(4);
/** each draws the sky with programs of its own */
const TIERS = ['high', 'low'] as const;
/** programs, at least, in the whole film without its machines */
const MANY = 40;
/** what only that one of them has which draws the sky from among the stars */
const FROM_THE_STARS = /q = along \* along - own[\s\S]*void bend\(\) \{\s*if \(uWindow/;
/** and only the two that draw the core from near */
const BY_THE_CORE = /vec3 heartFrom/;
/** what only the lines of light between the systems have */
const THE_LINES = /uniform vec4 way\[/;
/** of u, when the whole film is gone through: nothing is on screen for less */
const STEP = 0.1;
/** Frames enough to say that something does not happen: a film that may leave the opening has left it after seven to nine. */
const NEVER = 30;
/** ms: with everything to be made, on a machine that is busy with other tests */
const SLOW = { timeout: 10_000 };
/** pixels of the largest target that is only there for something to be drawn out of sight */
const THUMBNAIL = 8 * 8;
/** what a context is asked for by whoever draws on it, or makes something new */
const WORK = ['createProgram', 'createTexture', 'createBuffer', 'createFramebuffer', 'drawArrays'] as const;
const PANEL = { relief: PIXEL, windows: PIXEL, res: 1, size: 1 };
const SURFACES: Partial<Record<Job['id'], unknown>> = {
  noise: { noise: new Uint8Array(512 * 512 * 4), slope: new Uint8Array(512 * 512 * 4) },
  hull: PANEL,
  dark: PANEL,
  page: { relief: PIXEL, res: [1, 1] },
};

/** Workers that make the surfaces, and fail at every machine. */
class FakeWorker {
  static all: FakeWorker[] = [];
  /** answers nothing at all, so the film stays without machines */
  static isBusy = false;
  isOver = false;
  onmessage: ((event: { data: JobResult }) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage({ id }: Job) {
    if (FakeWorker.isBusy) return;
    const output = SURFACES[id];
    // what is sent back is the one kind of result or the other, by the id
    const data = (output ? { id, output } : { id, error: 'cannot be made' }) as JobResult;
    queueMicrotask(() => this.onmessage?.({ data }));
  }
  terminate() {
    this.isOver = true;
  }
}

function open(over: Partial<FilmOptions> = {}) {
  const gpu = fakeGpu();
  const heard: string[] = [];
  const frames: FilmFrame[] = [];
  const reached: number[] = [];
  const started = startFilm({
    canvas: gpu.canvas,
    facts: FACTS,
    startsLit: true,
    onFrame: (frame) => {
      heard.push('frame');
      frames.push(frame);
    },
    onReady: ({ through }) => {
      heard.push('ready');
      reached.push(through);
    },
    onContextLost: () => void heard.push('lost'),
    ...over,
  });
  return { gpu, heard, frames, reached, started };
}

/** Resolves when the browser has asked for so many frames, whether or not a film drew any of them. */
async function screenFrames(count: number): Promise<void> {
  for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
}

describe('a film', () => {
  let said: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    FakeWorker.all = [];
    FakeWorker.isBusy = false;
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('tells the page nothing before the page has it, and then draws', async () => {
    FakeWorker.isBusy = true;
    const { started, heard, frames, gpu } = open();
    const drew = vi.fn();
    // the hole is on the canvas before the film is handed over
    Object.assign(gpu.canvas.getContext('webgl2') as object, { drawArrays: drew });
    void started.then(() => heard.push('handed over'));
    const film = await started;
    expect(drew).toHaveBeenCalled();
    await vi.waitFor(() => expect(frames.length).toBeGreaterThan(1));
    expect(heard[0]).toBe('handed over');
    expect(film.readyThrough()).toBe(0);
    film.dispose();
  });

  it('goes on without the machines that cannot be made', async () => {
    const { started, reached } = open();
    const film = await started;
    await vi.waitFor(() => expect(film.readyThrough()).toBe(FILM_END), SLOW);
    expect(reached.at(-1)).toBe(FILM_END);
    expect(said).toHaveBeenCalledWith(expect.stringContaining('going on without echo'), expect.any(Error));
    film.dispose();
  });

  it.each(TIERS)('never waits for the GPU: what it asks about its programs, it asks while that has little to draw (%s)', async (tier) => {
    const { started, gpu } = open({ tier });
    const film = await started;
    await vi.waitFor(() => expect(film.readyThrough()).toBe(FILM_END), SLOW);
    expect(gpu.heldUpBy()).toEqual([]);
    film.dispose();
  });

  // why: ../firstDraw.ts. A pass or a mesh that is new to the film has to be drawn once while it loads, like all the others.
  // The workers here make no machines, and the lines join those: whether these are drawn early is asked by name.
  it.each(TIERS)('draws with each program once before it is seen, and so that the browser keeps it for the next visit (%s)', async (tier) => {
    const { started, gpu } = open({ tier });
    const film = await started;
    await vi.waitFor(() => expect(film.readyThrough()).toBe(FILM_END), SLOW);
    const last = (source: string) => source.slice(-400);
    expect(gpu.undrawn().map(last)).toEqual([]);
    const draws = gpu.firstDraws();
    expect(draws.length).toBeGreaterThan(MANY);
    expect(draws.filter(({ area }) => area > THUMBNAIL).map(({ source }) => last(source))).toEqual([]);
    expect(draws.filter(({ isWhole, outputs }) => !isWhole && outputs < 2).map(({ source }) => last(source))).toEqual([]);
    expect(draws.some(({ source }) => THE_LINES.test(source))).toBe(true);
    // what was left out of the loading altogether has its first draw here
    for (let u = 0; u <= FILM_END; u += STEP) film.debug.probe(u);
    expect(gpu.firstDraws().slice(draws.length).map(({ source }) => last(source))).toEqual([]);
    film.dispose();
  });

  it.each(TIERS)('gives everything back when it is let go, and ends its workers (%s)', async (tier) => {
    FakeWorker.isBusy = true;
    const { started, gpu, frames, heard } = open({ tier });
    const film = await started;
    expect(gpu.held()).toBeGreaterThan(0);
    film.dispose();
    expect(gpu.held()).toBe(0);
    expect(FakeWorker.all.length).toBeGreaterThan(0);
    expect(FakeWorker.all.every(({ isOver }) => isOver)).toBe(true);
    const drawn = frames.length;
    // the ledger took the stand-in's own methods away when it closed, so made() stands still from here on
    const asked = vi.fn();
    Object.assign(gpu.canvas.getContext('webgl2') as object, Object.fromEntries(WORK.map((call) => [call, asked])));
    await screenFrames(NEVER);
    expect(asked).not.toHaveBeenCalled();
    expect(frames).toHaveLength(drawn);
    expect(heard).not.toContain('lost');
  });

  it('is not begun in a browser in which some acts would lose their subject', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    const { started, gpu } = open();
    await expect(started).rejects.toThrow('no OffscreenCanvas');
    expect(gpu.made()).toBe(0);
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('is over when it is left while it starts', async () => {
    const owner = new AbortController();
    const { started, gpu } = open({ signal: owner.signal });
    const left = new Error('left the page');
    await vi.waitFor(() => expect(gpu.made()).toBeGreaterThan(0));
    owner.abort(left);
    await expect(started).rejects.toBe(left);
    expect(gpu.held()).toBe(0);
    expect(FakeWorker.all.every(({ isOver }) => isOver)).toBe(true);
  });

  it('tells the page when the browser takes the context, and asks for it back', async () => {
    FakeWorker.isBusy = true;
    const { started, gpu, heard, frames } = open();
    const film = await started;
    await vi.waitFor(() => expect(frames.length).toBeGreaterThan(0));
    const event = vi.fn();
    gpu.canvas.addEventListener('webglcontextlost', (lost) => event(lost.defaultPrevented));
    gpu.lose();
    expect(event).toHaveBeenCalledWith(true);
    expect(heard.filter((what) => what === 'lost')).toHaveLength(1);
    expect(film.readyThrough()).toBe(0);
    film.dispose();
  });

  it('is there before the driver has the program for the flight, and stays where it is until then', async () => {
    const { started, gpu, frames, reached } = open();
    gpu.delay(FROM_THE_STARS);
    const film = await started;
    await vi.waitFor(() => expect(frames.length).toBeGreaterThan(5));
    film.jump(FILM_END);
    const drawn = frames.length;
    await vi.waitFor(() => expect(frames.length).toBeGreaterThan(drawn + NEVER), SLOW);
    expect(Math.max(...reached)).toBe(0);
    expect(frames.every(({ u }) => u === 0)).toBe(true);
    gpu.delay();
    await vi.waitFor(() => expect(film.readyThrough()).toBe(FILM_END), SLOW);
    film.dispose();
  });

  it('goes as far as the core of the galaxy while the driver has the programs for that, and on when they are there', async () => {
    const { from: dives } = actById('chimera');
    const { started, gpu, frames, reached } = open();
    gpu.delay(BY_THE_CORE);
    const film = await started;
    film.jump(FILM_END);
    await vi.waitFor(() => expect(film.readyThrough()).toBe(dives), SLOW);
    await vi.waitFor(() => expect(frames.at(-1)?.u).toBeGreaterThan(actById('project-wyvern').from), SLOW);
    const drawn = frames.length;
    await vi.waitFor(() => expect(frames.length).toBeGreaterThan(drawn + NEVER), SLOW);
    expect(Math.max(...frames.map(({ u }) => u))).toBeLessThan(dives);
    expect(Math.max(...reached)).toBe(dives);
    gpu.delay();
    await vi.waitFor(() => expect(frames.at(-1)?.u).toBeGreaterThan(dives), SLOW);
    expect(film.readyThrough()).toBe(FILM_END);
    film.dispose();
  });

  describe('whose driver refuses a program', () => {
    it('does not start if the hole needs it: the page keeps its stills', async () => {
      const { started, gpu } = open();
      gpu.refuse(/uSharpAt/);
      await expect(started).rejects.toThrow('the driver refused a program: ERROR: 0:1: refused');
      expect(gpu.held()).toBe(0);
    });

    it('stops for good if a machine needs it, before any machine is in', async () => {
      const { started, gpu, heard } = open();
      // the machines' programs are still with the driver when the hole is on the canvas
      gpu.delay(/kStage/);
      gpu.refuse(/kStage/);
      const film = await started;
      gpu.delay();
      await vi.waitFor(() => expect(heard).toContain('lost'), SLOW);
      expect(film.readyThrough()).toBe(0);
      expect(said.mock.calls.flat().join(' ')).toContain('the driver refused a program');
      film.dispose();
    });
  });
});
