import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { NAV_RECEDE_RESET_MS, NAV_START_EVENT } from '@/components/motion/navRecede';
import { ACTS, FILM_LENGTH, actById, type ActId } from '../acts';
import { LOAD_IDLE_TIMEOUT_MS } from '../afterLoad';
import { RESTORE_LIMIT_MS } from '../film/afterLoss';
import type { GpuAnswer } from '../film/engine/wake';
import type { Film, FilmLabel, FilmOptions } from '../film/types';
import { FILM_LAYOUT_QUERY } from '../filmGate';
import { currentAct } from '../filmPath';
import { screensAt } from '../pace';
import { LandingFilm } from '../LandingFilm';
import { setMotionPaused } from '../landingMotion';
import { CROSSFADE_FALLBACK_MS, MAX_DPR } from '../filmRun';
import { WARMUP_MAX_MS, createWarmupGate } from '../filmWarmup';

// The live presentation, against a fake film: when it arrives, what it is
// told, what it moves on the page, and how the page gets on without it.
// Ports the old scene's arrival, opening, navigation-hold and scroll tests.

type Call = [name: string, ...args: unknown[]];

const engine = vi.hoisted(() => ({
  options: null as FilmOptions | null,
  calls: [] as [name: string, ...args: unknown[]][],
  through: 0,
  refuse: null as Error | null,
  /** createFilm calls, and how often the page asked for the engine at all */
  created: 0,
  asked: 0,
  onAsked: null as (() => void) | null,
  /** what the worker that wakes the GPU finds */
  gpu: 'ready' as GpuAnswer | Promise<GpuAnswer>,
  /** holds createFilm open until it settles */
  building: null as Promise<void> | null,
  /** the film's method that throws */
  breaks: null as string | null,
}));

const createFilm = vi.hoisted(() => async (options: FilmOptions): Promise<Film> => {
    if (engine.refuse) throw engine.refuse;
    engine.created += 1;
    engine.options = options;
    await engine.building;
    const record =
      (name: string) =>
      (...args: unknown[]) => {
        if (engine.breaks === name) throw new Error(`${name} broke`);
        engine.calls.push([name, ...args]);
      };
    return {
      setTarget: record('setTarget'),
      jump: record('jump'),
      setPaused: record('setPaused'),
      setPointer: record('setPointer'),
      pointAt: record('pointAt'),
      flyAt: record('flyAt'),
      light: record('light'),
      resize: record('resize'),
      pause: record('pause'),
      resume: record('resume'),
      dispose: record('dispose'),
      readyThrough: () => engine.through,
    };
});
vi.mock('../film/engine/wake', () => ({ wakeGpu: async () => engine.gpu }));
vi.mock('../film/createFilm', () => ({
  get createFilm() {
    engine.asked += 1;
    engine.onAsked?.();
    return createFilm;
  },
}));

const SCREEN = 900;
const WIDTH = 1440;
// the page does not start where the document does
const PAGE_TOP = 120;
const FRAME_MS = 16;
/** frames after which a film that is told to hold still has nothing more to draw */
const STANDS = 25;

let media: Record<string, boolean>;
/** who listens to each query */
let mediaListeners: Map<string, Set<() => void>>;
let resizeObservers: { callback: () => void; observed: Set<Element> }[];
let scrolledTo: number;
/** the window: the page is laid out in it, so its elements measure by it */
let view: { width: number; height: number };

const root = () => document.querySelector<HTMLElement>('[data-landing]')!;
const stage = () => document.querySelector<HTMLElement>('.landing-stage')!;
const words = (id: string) => document.querySelector<HTMLElement>(`[data-act-text="${id}"]`)!;
const last = (name: string): Call | undefined => engine.calls.findLast(([call]) => call === name);
const count = (name: string) => engine.calls.filter(([call]) => call === name).length;
/** the browser says that the answer to `query` has changed */
const reportChange = (query: string) => act(() => mediaListeners.get(query)?.forEach((listener) => listener()));
const changeLayout = (film: boolean) => {
  media[FILM_LAYOUT_QUERY] = film;
  reportChange(FILM_LAYOUT_QUERY);
};
/** the window comes to a screen of another density, and its page is as large as it was */
const moveToScreen = (density: number) => {
  const left = `(resolution: ${window.devicePixelRatio}dppx)`;
  vi.stubGlobal('devicePixelRatio', density);
  reportChange(left);
};
/** what the browser reports when `target` has changed size */
const reportResize = (target: Element) => act(() => resizeObservers.filter(({ observed }) => observed.has(target)).forEach(({ callback }) => callback()));
const setVisibility = (state: Document['visibilityState']) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
};
const leavePage = () => act(() => void window.dispatchEvent(new Event(NAV_START_EVENT)));
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const hasTooFewCores = (): void => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2, configurable: true });
};
/** the film draws one frame showing u */
const frame = (u: number, labels: FilmLabel[] = []) => act(() => engine.options!.onFrame({ u, labels }));

async function scrollToU(u: number) {
  scrolledTo = PAGE_TOP + screensAt(u) * view.height;
  fireEvent.scroll(window);
  await advance(FRAME_MS);
}

/** the page runs steadily for as long as the warm-up may take; the film draws until it stands */
async function warmUp(u: number) {
  for (let i = 0; i * FRAME_MS <= WARMUP_MAX_MS && root().dataset.film === 'loading'; i++) {
    if (i < STANDS) await frame(u);
    await advance(FRAME_MS);
  }
}

async function load() {
  await advance(LOAD_IDLE_TIMEOUT_MS);
}

async function goLive(u = 0) {
  render(<LandingFilm />);
  if (u > 0) await scrollToU(u);
  await load();
  engine.through = FILM_LENGTH;
  act(() => engine.options!.onReady({ through: FILM_LENGTH }));
  await warmUp(u);
  fireEvent.transitionEnd(stage(), { propertyName: 'opacity' });
}

/** live at the top while machines are still coming in: those of the acts up to `id` are there */
async function goLiveUpTo(id: ActId) {
  render(<LandingFilm />);
  await load();
  engine.through = actById(id).to;
  act(() => engine.options!.onReady({ through: engine.through }));
  await warmUp(0);
  fireEvent.transitionEnd(stage(), { propertyName: 'opacity' });
  expect(root().dataset.film).toBe('live');
}

beforeEach(() => {
  vi.useFakeTimers();
  scrolledTo = PAGE_TOP;
  view = { width: WIDTH, height: SCREEN };
  media = { [FILM_LAYOUT_QUERY]: true };
  mediaListeners = new Map();
  resizeObservers = [];
  Object.assign(engine, { options: null, calls: [], through: 0, refuse: null, created: 0, asked: 0, onAsked: null, gpu: 'ready', building: null, breaks: null });
  window.matchMedia = ((query: string) => ({
    get matches() {
      return media[query] ?? false;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => void mediaListeners.set(query, (mediaListeners.get(query) ?? new Set()).add(listener)),
    removeEventListener: (_: string, listener: () => void) => void mediaListeners.get(query)?.delete(listener),
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fenceSync: () => null,
    getParameter: () => 'a GPU',
    isContextLost: () => false,
    getExtension: () => ({ loseContext: () => undefined }),
  } as never);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => view.height);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => view.width);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const from = Number((this as HTMLElement).style?.getPropertyValue('--from') || 0);
    return { top: PAGE_TOP + from * view.height - scrolledTo, height: view.height } as DOMRect;
  });
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrolledTo);
  vi.spyOn(window, 'scrollTo').mockImplementation(((options: { top?: number }) => {
    scrolledTo = options.top!;
    window.dispatchEvent(new Event('scroll'));
  }) as typeof window.scrollTo);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observed = new Set<Element>();
      constructor(readonly callback: () => void) {
        resizeObservers.push(this);
      }
      observe(target: Element) {
        this.observed.add(target);
      }
      disconnect() {
        this.observed.clear();
      }
    },
  );
  vi.stubGlobal('CSS', { supports: () => true });
  document.documentElement.setAttribute('data-motion', 'on');
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  setMotionPaused(false);
  currentAct.set(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-motion');
  Reflect.deleteProperty(navigator, 'hardwareConcurrency');
  Reflect.deleteProperty(navigator, 'connection');
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('before the film', () => {
  it('serves the page on its stills: no canvas, no film state', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<LandingFilm />);
    expect(host.querySelector('canvas')).toBeNull();
    expect(host.querySelector('[data-film], [data-stills]')).toBeNull();
  });

  it('loads the film only after the page has loaded and gone idle', async () => {
    const ready = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    render(<LandingFilm />);
    await advance(LOAD_IDLE_TIMEOUT_MS * 2);
    expect(engine.created).toBe(0);
    ready.mockReturnValue('complete');
    fireEvent.load(window);
    expect(engine.created).toBe(0);
    await load();
    expect(engine.created).toBe(1);
  });

  it.each<[string, atOnce: string | undefined, inTheEnd: string | undefined, setUp: () => void]>([
    // the sheet has nothing to change there
    ['outside the film layout (touch, reduced motion, a small window)', undefined, undefined, () => void (media[FILM_LAYOUT_QUERY] = false)],
    ['on a device with too few cores', 'none', 'none', hasTooFewCores],
    ['where it would hold the page', undefined, 'none', () => void (engine.gpu = 'unfit')],
    ['without a GPU-backed WebGL2, where no worker can say', undefined, 'none', () => {
      engine.gpu = 'unknown';
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    }],
  ])('never loads it %s, and tells the stylesheet as soon as that is certain', async (_, atOnce, inTheEnd, setUp) => {
    setUp();
    render(<LandingFilm />);
    expect(root().dataset.film).toBe(atOnce);
    await load();
    expect(engine.asked).toBe(0);
    expect(root().dataset.film).toBe(inTheEnd);
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('asks for a context on the page only where no worker can, because that waits for the GPU to wake', async () => {
    await goLive();
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled();
    cleanup();
    engine.gpu = 'unknown';
    vi.stubGlobal('OffscreenCanvas', class {});
    await goLive();
    expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledTimes(1);
    expect(root().dataset.film).toBe('live');
  });
});

describe('the arrival', () => {
  it('hands the film the reports and the count the site publishes', async () => {
    render(<LandingFilm />);
    await load();
    const { reports, measurements } = engine.options!.facts;
    expect(reports).toHaveLength(REPORTS.COUNT);
    expect(measurements).toBe(MEASUREMENTS.COUNT);
  });

  it('draws unseen until it is ready and steady, held on the still’s own frame', async () => {
    render(<LandingFilm />);
    await load();
    expect(root().dataset.film).toBe('loading');
    expect(stage().querySelector('canvas')).not.toBeNull();
    expect(last('setPaused')).toEqual(['setPaused', true]);
    expect(last('jump')).toEqual(['jump', 0]);
    // however long it takes, nothing gives up on the still
    engine.through = FILM_LENGTH;
    for (let ms = 0; ms < WARMUP_MAX_MS * 2; ms += FRAME_MS) await frame(0);
    await advance(WARMUP_MAX_MS * 2);
    expect(root().dataset.film).toBe('loading');
  });

  it('is seen once it is ready, though it has long stood still and sends no more frames', async () => {
    render(<LandingFilm />);
    await load();
    act(() => engine.options!.onReady({ through: 0 }));
    for (let i = 0; i < STANDS; i++) await frame(0);
    await advance(WARMUP_MAX_MS);
    expect(root().dataset.film).toBe('loading');
    // the last machine of this act comes in, and nothing in the picture moves
    engine.through = FILM_LENGTH;
    await advance(FRAME_MS);
    expect(root().dataset.film).toBe('fading');
  });

  it('is seen after a time in a hidden tab as well', async () => {
    render(<LandingFilm />);
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    for (let i = 0; i < STANDS; i++) await frame(0);
    setVisibility('hidden');
    await advance(WARMUP_MAX_MS * 2);
    expect(root().dataset.film).toBe('loading');
    setVisibility('visible');
    await advance(WARMUP_MAX_MS);
    expect(root().dataset.film).toBe('fading');
  });

  it('then fades in over the still, wakes, and takes the stills away once the fade has ended', async () => {
    render(<LandingFilm />);
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await warmUp(0);
    expect(root().dataset.film).toBe('fading');
    expect(last('setPaused')).toEqual(['setPaused', false]);
    // a transition inside the stage, or on another property, is not the fade
    fireEvent.transitionEnd(stage().querySelector('canvas')!, { propertyName: 'opacity' });
    fireEvent.transitionEnd(stage(), { propertyName: 'transform' });
    expect(root().dataset.film).toBe('fading');
    fireEvent.transitionEnd(stage(), { propertyName: 'opacity' });
    expect(root().dataset.film).toBe('live');
  });

  it('fades in on the frame the page has scrolled to by then, not the one it was loaded at', async () => {
    render(<LandingFilm />);
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    // scrolled while it warmed up; the camera would still be easing there
    await scrollToU(1.5);
    engine.calls.length = 0;
    await warmUp(1.2);
    expect(root().dataset.film).toBe('fading');
    expect(engine.calls.filter(([name]) => name === 'jump' || name === 'setPaused')).toEqual([
      ['jump', 1.5],
      ['setPaused', false],
    ]);
    expect(words('banterpacks').style.getPropertyValue('--shown')).toBe('1');
  });

  it('finishes anyway when the fade never reports its end', async () => {
    render(<LandingFilm />);
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await warmUp(0);
    await advance(CROSSFADE_FALLBACK_MS);
    expect(root().dataset.film).toBe('live');
  });

  it('swaps in at once where motion was never armed', async () => {
    document.documentElement.removeAttribute('data-motion');
    render(<LandingFilm />);
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await warmUp(0);
    expect(root().dataset.film).toBe('live');
  });

  it('goes live wherever the reader is: it jumps there, and the words on screen stay put', async () => {
    const { rest } = actById('chimeraforge');
    await goLive(rest);
    expect(engine.calls.some(([name, u]) => name === 'jump' && Math.abs((u as number) - rest) < 1e-9)).toBe(true);
    expect(root().dataset.film).toBe('live');
    expect(words('chimeraforge').style.getPropertyValue('--shown')).toBe('1');
    expect(words('chimeraforge').hasAttribute('data-away')).toBe(false);
    expect(words('open').style.getPropertyValue('--shown')).toBe('0');
  });

  it('waits for the act on screen, and gives it back to the still where the film is not ready', async () => {
    const { rest, to } = actById('echo');
    render(<LandingFilm />);
    await scrollToU(rest);
    await load();
    engine.through = actById('open').to;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await warmUp(rest);
    expect(root().dataset.film).toBe('loading');
    engine.through = to;
    await warmUp(rest);
    expect(root().dataset.film).toBe('fading');
    fireEvent.transitionEnd(stage(), { propertyName: 'opacity' });
    // one act further than it has loaded: it waits where it is, and the page does not
    await scrollToU(actById('chimeradroid').rest);
    expect(root().dataset.film).toBe('loading');
    await frame(rest);
    expect(root().dataset.film).toBe('loading');
    // unseen, it holds still again on the still's own frame
    expect(last('setPaused')).toEqual(['setPaused', true]);
    await scrollToU(rest);
    // and has to be steady again before it is shown again
    await frame(rest);
    await advance(FRAME_MS);
    await frame(rest);
    expect(root().dataset.film).toBe('loading');
    await warmUp(rest);
    expect(root().dataset.film).toBe('fading');
  });

  it('waits again after a pause: the gap in its frames says nothing about how steady they are', async () => {
    render(<LandingFilm />);
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await frame(0);
    setVisibility('hidden');
    await advance(WARMUP_MAX_MS * 2);
    setVisibility('visible');
    await frame(0);
    await advance(FRAME_MS);
    await frame(0);
    expect(root().dataset.film).toBe('loading');
    await warmUp(0);
    expect(root().dataset.film).toBe('fading');
  });
});

describe('a page the reader is leaving', () => {
  /** createFilm stays open until the returned callback settles it */
  const build = () => {
    let finish = () => {};
    let fail: (error: Error) => void = () => {};
    engine.building = new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    return { finish, fail };
  };

  it('downloads nothing, and builds nothing, until it is clear that it stays', async () => {
    render(<LandingFilm />);
    leavePage();
    // long idle by now
    await advance(NAV_RECEDE_RESET_MS - FRAME_MS);
    expect(engine.asked).toBe(0);
    await advance(FRAME_MS);
    expect(engine.created).toBe(1);
  });

  it('downloads nothing in a hidden tab until it is looked at', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    render(<LandingFilm />);
    await load();
    await advance(WARMUP_MAX_MS);
    expect(engine.asked).toBe(0);
    setVisibility('visible');
    await advance(0);
    expect(engine.created).toBe(1);
  });

  it('does not ask for the engine once it has gone', async () => {
    render(<LandingFilm />);
    await act(async () => {
      // it goes in the very task that starts the load
      vi.advanceTimersByTime(LOAD_IDLE_TIMEOUT_MS);
      cleanup();
    });
    await advance(0);
    expect(engine.asked).toBe(0);
  });

  it('builds nothing with an engine that arrives too late', async () => {
    render(<LandingFilm />);
    engine.onAsked = cleanup;
    await load();
    expect(engine.asked).toBe(1);
    expect(engine.created).toBe(0);
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('downloads nothing once it has gone while the GPU was waking', async () => {
    let wake: (answer: GpuAnswer) => void = () => {};
    engine.gpu = new Promise((resolve) => (wake = resolve));
    render(<LandingFilm />);
    await load();
    cleanup();
    await act(async () => wake('ready'));
    expect(engine.asked).toBe(0);
  });

  it('tells a film still being built that no one waits for it, and frees it if it comes anyway', async () => {
    const { finish } = build();
    render(<LandingFilm />);
    await load();
    const { signal } = engine.options!;
    expect(signal?.aborted).toBe(false);
    cleanup();
    expect(signal?.aborted).toBe(true);
    await act(async () => finish());
    expect(engine.calls).toEqual([['dispose']]);
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('is not told off for a film that gave up when it was told to', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const { fail } = build();
    render(<LandingFilm />);
    await load();
    cleanup();
    await act(async () => fail(new DOMException('no longer wanted', 'AbortError')));
    expect(warn).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledTimes(1);
  });

  it('holds a film that arrives in a hidden tab, and runs it when the tab is back', async () => {
    const { finish } = build();
    render(<LandingFilm />);
    await load();
    setVisibility('hidden');
    await act(async () => finish());
    expect([count('pause'), count('resume')]).toEqual([1, 0]);
    // the frames of a tab that nobody sees say nothing about it: it is not faded in there
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await advance(WARMUP_MAX_MS * 2);
    expect(root().dataset.film).toBe('loading');
    setVisibility('visible');
    expect([count('pause'), count('resume')]).toEqual([1, 1]);
  });

  it('keeps the film that took its place when the first one fails late', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const { fail } = build();
    render(<LandingFilm />);
    await load();
    changeLayout(false);
    engine.building = null;
    changeLayout(true);
    await load();
    expect(engine.created).toBe(2);
    await act(async () => fail(new Error('too late to matter')));
    expect(warn).not.toHaveBeenCalled();
    expect(root().dataset.film).toBe('loading');
    // the page still drives the second
    await scrollToU(2);
    expect(last('setTarget')).toEqual(['setTarget', 2]);
    cleanup();
    expect(count('dispose')).toBe(1);
  });
});

describe('without the film', () => {
  it('keeps the finished page when the engine refuses, says why, and does not ask again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.refuse = new Error('film not ported yet');
    render(<LandingFilm />);
    await load();
    expect(warn).toHaveBeenCalledWith('[landing] the film is unavailable; keeping the stills', engine.refuse);
    expect(root().dataset.film).toBe('none');
    expect(document.querySelector('canvas')).toBeNull();
    engine.refuse = null;
    reportChange(FILM_LAYOUT_QUERY);
    await load();
    expect(engine.created).toBe(0);
  });

  it('keeps the finished page when a film breaks as it is handed over, and frees it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.breaks = 'resize';
    render(<LandingFilm />);
    await load();
    expect(warn).toHaveBeenCalledWith('[landing] the film is unavailable; keeping the stills', new Error('resize broke'));
    expect(count('dispose')).toBe(1);
    expect(root().dataset.film).toBe('none');
    expect(document.querySelector('canvas')).toBeNull();
    expect(root().hasAttribute('data-words')).toBe(false);
  });

  it('returns to the stills when the film stops with its context in hand, for the rest of the visit', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await goLive();
    await act(async () => engine.options!.onContextLost());
    expect(warn).toHaveBeenCalledWith('[landing] the film has stopped; showing the stills instead');
    expect(root().dataset.film).toBe('none');
    expect(count('dispose')).toBe(1);
    expect(document.querySelector('canvas')).toBeNull();
    reportChange(FILM_LAYOUT_QUERY);
    await load();
    expect(engine.created).toBe(1);
  });

  describe('when the browser takes the context away', () => {
    /** the browser takes it: from now on the canvas says so */
    const loseContext = async () => {
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({ isContextLost: () => true } as never);
      await act(async () => engine.options!.onContextLost());
    };
    const giveContextBack = () => act(async () => void fireEvent(stage().querySelector('canvas')!, new Event('webglcontextrestored')));

    beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined));

    it('shows the stills, and builds the film again on the same canvas, where the reader is by then', async () => {
      await goLive();
      const canvas = stage().querySelector('canvas');
      await loseContext();
      expect(root().dataset.film).toBeUndefined();
      expect(root().hasAttribute('data-words')).toBe(false);
      expect(count('dispose')).toBe(1);
      const { rest } = actById('echo');
      await scrollToU(rest);
      expect(engine.created).toBe(1);
      await giveContextBack();
      expect(engine.created).toBe(2);
      expect(engine.options!.canvas).toBe(canvas);
      expect(root().dataset.film).toBe('loading');
      expect((last('jump')![1] as number)).toBeCloseTo(rest, 6);
      // the first film being ready says nothing about this one
      await advance(WARMUP_MAX_MS * 2);
      expect(root().dataset.film).toBe('loading');
      act(() => engine.options!.onReady({ through: FILM_LENGTH }));
      await warmUp(rest);
      expect(root().dataset.film).toBe('fading');
    });

    it('stays on the stills if it does not come back', async () => {
      await goLive();
      await loseContext();
      // it may still come
      await advance(RESTORE_LIMIT_MS - 1);
      expect(root().dataset.film).toBeUndefined();
      await advance(1);
      expect(root().dataset.film).toBe('none');
      expect(document.querySelector('canvas')).toBeNull();
      reportChange(FILM_LAYOUT_QUERY);
      await load();
      expect(engine.created).toBe(1);
    });

    it('stays on the stills if it is taken away again', async () => {
      await goLive();
      await loseContext();
      await giveContextBack();
      await loseContext();
      expect(document.querySelector('canvas')).toBeNull();
      expect(engine.created).toBe(2);
    });

    it('waits for a hidden tab to be looked at before it builds again', async () => {
      await goLive();
      await loseContext();
      setVisibility('hidden');
      await giveContextBack();
      expect(engine.created).toBe(1);
      setVisibility('visible');
      await advance(0);
      expect(engine.created).toBe(2);
    });

    it('builds nothing for a page that has gone', async () => {
      await goLive();
      await loseContext();
      const canvas = stage().querySelector('canvas')!;
      const timers = vi.getTimerCount();
      cleanup();
      expect(vi.getTimerCount()).toBeLessThan(timers);
      await act(async () => void fireEvent(canvas, new Event('webglcontextrestored')));
      expect(engine.created).toBe(1);
    });
  });

  it('says so only in the film’s own layout, for as long as that is on', async () => {
    engine.gpu = 'unfit';
    render(<LandingFilm />);
    await load();
    expect(root().dataset.film).toBe('none');
    changeLayout(false);
    expect(root().dataset.film).toBeUndefined();
    changeLayout(true);
    expect(root().dataset.film).toBe('none');
  });

  it('asks again in a new layout where the reader has stopped saving data', () => {
    const connection = { saveData: true };
    Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });
    render(<LandingFilm />);
    expect(root().dataset.film).toBe('none');
    connection.saveData = false;
    reportChange(FILM_LAYOUT_QUERY);
    expect(root().dataset.film).toBeUndefined();
  });

  it('steps aside when the reader asks for reduced motion, and comes back when they no longer do', async () => {
    await goLive();
    changeLayout(false);
    expect(root().dataset.film).toBeUndefined();
    expect(count('dispose')).toBe(1);
    changeLayout(true);
    await load();
    expect(engine.created).toBe(2);
    expect(root().dataset.film).toBe('loading');
  });
});

describe('the scroll', () => {
  it('moves the film without a React render', async () => {
    const commits = vi.fn();
    render(
      <Profiler id="landing" onRender={commits}>
        <LandingFilm />
      </Profiler>,
    );
    await load();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await warmUp(0);
    commits.mockClear();
    // inside one act: not even the rail changes
    for (let u = 0; u < 0.8; u += 0.05) {
      await scrollToU(u);
      await frame(u);
    }
    expect(last('setTarget')![1]).toBeCloseTo(0.75, 6);
    expect(commits).not.toHaveBeenCalled();
  });

  it('measures at most once a frame', async () => {
    await goLive();
    const before = count('setTarget');
    for (let i = 0; i < 5; i++) fireEvent.scroll(window);
    await advance(FRAME_MS);
    expect(count('setTarget')).toBeLessThanOrEqual(before + 1);
  });

  it('tells the rail which act is on screen, with and without the film', async () => {
    render(<LandingFilm />);
    await scrollToU(actById('echo').rest);
    expect(ACTS[currentAct.value].id).toBe('echo');
    expect(document.querySelector('nav[aria-label="Acts"] [aria-current]')?.textContent).toBe('Echo');
    cleanup();
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    // sections are read by where they are: the one across the middle of the view
    await scrollToU(actById('chimera').from);
    expect(ACTS[currentAct.value].id).toBe('chimera');
  });
});

describe('a window whose height is no whole number of pixels', () => {
  /** 907px at 125% */
  const HEIGHT = 725.6;

  beforeEach(() => {
    view = { width: 1152, height: HEIGHT };
    // the browser rounds these, and the stylesheet does not
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => Math.round(HEIGHT));
  });

  it('is scrolled by what the stylesheet calls a screen: where an act comes to rest its words are whole', async () => {
    vi.stubGlobal('CSS', { supports: () => false });
    render(<LandingFilm />);
    await load();
    for (const id of ['chimera', 'this-site'] as const) {
      const { rest } = actById(id);
      await scrollToU(rest);
      expect(last('setTarget')![1], id).toBeCloseTo(rest, 6);
      expect(words(id).style.getPropertyValue('--shown'), id).toBe('1');
      // as tall as the view, and not taller
      expect(words(id).dataset.up, id).toBe('whole');
    }
  });
});

describe('a page that was printed', () => {
  /** how far down the browser can keep the place on the short pages it prints */
  const CUT = 2770;
  const print = async () => {
    window.dispatchEvent(new Event('beforeprint'));
    scrolledTo = Math.min(scrolledTo, CUT);
    fireEvent.scroll(window);
    await advance(FRAME_MS);
    act(() => void window.dispatchEvent(new Event('afterprint')));
  };

  it('is where the reader left it, with the camera and the rail', async () => {
    const at = 11.2;
    await goLive(at);
    await print();
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(at) * SCREEN, 6);
    expect(last('jump')![1]).toBeCloseTo(at, 6);
    expect(ACTS[currentAct.value].id).toBe('gateway');
    // for good, and only then
    await advance(FRAME_MS);
    expect(last('setTarget')![1]).toBeCloseTo(at, 6);
    await scrollToU(2);
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(2) * SCREEN, 6);
  });

  it('is there in the layout without the film too', async () => {
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    await scrollToU(actById('chimera').from + 0.2);
    const before = scrolledTo;
    await print();
    expect(scrolledTo).toBeCloseTo(before, 6);
    expect(ACTS[currentAct.value].id).toBe('chimera');
  });
});

describe('a change of layout', () => {
  it('keeps the reader where they were in the film, at once, and sends the camera instead of easing it', async () => {
    const at = 6.8;
    expect(at).toBeGreaterThan(actById('echo').rest);
    await goLive(at);
    vi.mocked(window.scrollTo).mockClear();
    engine.calls.length = 0;
    view = { width: 1100, height: 700 };
    reportResize(root());
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([[{ top: expect.closeTo(PAGE_TOP + screensAt(at) * 700, 6), behavior: 'instant' }]]);
    expect(engine.calls.filter(([name]) => name === 'jump' || name === 'setTarget').map(([name, u]) => [name, Number((u as number).toFixed(6))])).toEqual([['jump', at]]);
    expect(ACTS[currentAct.value].id).toBe('echo');
  });

  it('leaves the scroll alone when nothing changed size', async () => {
    await goLive(actById('echo').rest);
    vi.mocked(window.scrollTo).mockClear();
    reportResize(root());
    await scrollToU(2);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('takes the reader to the same act in the other layout, and back to its composed frame', async () => {
    render(<LandingFilm />);
    const { from, rest } = actById('echo');
    await scrollToU(rest);
    view = { width: 700, height: 800 };
    changeLayout(false);
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(from) * 800, 6);
    view = { width: WIDTH, height: SCREEN };
    changeLayout(true);
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(rest) * SCREEN, 6);
  });

  it('hands the stills to the script and back with it', () => {
    render(<LandingFilm />);
    expect(root().dataset.stills).toBeUndefined();
    changeLayout(false);
    expect(root().dataset.stills).toBe('scripted');
    changeLayout(true);
    expect(root().dataset.stills).toBeUndefined();
    expect(document.querySelector('[data-shown]')).toBeNull();
  });
});

describe('the words', () => {
  it('stay in the page while they are away: pinned to the view only as long as any of them shows', async () => {
    await goLive();
    const banterpacks = actById('banterpacks');
    expect(words('banterpacks').hasAttribute('data-up')).toBe(false);
    await frame(banterpacks.caption[0]);
    expect(words('banterpacks').dataset.up).toBe('whole');
    await frame(banterpacks.to);
    expect(words('banterpacks').hasAttribute('data-up')).toBe(false);
  });

  it('scroll through while they show where they are taller than the view', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.actText === 'this-site' ? view.height + 1 : view.height;
    });
    await goLive(FILM_LENGTH);
    expect(words('this-site').dataset.up).toBe('tall');
  });

  it('wait where a search finds them, once they are past', async () => {
    render(<LandingFilm />);
    await scrollToU(actById('echo').rest);
    const past = ACTS.filter(({ id }) => words(id).hasAttribute('data-past')).map(({ id }) => id);
    expect(past).toEqual(ACTS.slice(0, ACTS.indexOf(actById('echo'))).map(({ id }) => id));
    await scrollToU(0);
    expect(document.querySelector('[data-past]')).toBeNull();
  });

  it('follow the film’s own position, not the scroll', async () => {
    await goLive();
    const banterpacks = actById('banterpacks');
    await scrollToU(banterpacks.rest);
    // the camera is still on its way
    await frame(0.3);
    expect(words('open').style.getPropertyValue('--shown')).toBe('1');
    expect(words('banterpacks').hasAttribute('data-away')).toBe(true);
    await frame(banterpacks.rest);
    expect(words('open').style.getPropertyValue('--shown')).toBe('0');
    expect(words('open').hasAttribute('data-away')).toBe(true);
    expect(words('banterpacks').style.getPropertyValue('--shown')).toBe('1');
    expect(words('banterpacks').style.getPropertyValue('--shift')).toBe('0');
    expect(words('banterpacks').hasAttribute('data-away')).toBe(false);
  });

  it('go back to the scroll with the stills, and come to the film with the picture', async () => {
    await goLiveUpTo('banterpacks');
    expect(root().hasAttribute('data-words')).toBe(true);
    await scrollToU(actById('banterhearts').rest);
    expect(root().dataset.film).toBe('loading');
    expect(root().hasAttribute('data-words')).toBe(false);
  });

  it('are those of the act the reader is on, not of the one the film waits in, also while its motion is stopped', async () => {
    setMotionPaused(true);
    await goLiveUpTo('banterpacks');
    // told to hold still and with nowhere to go, it draws nothing more: no frame says where it is
    await scrollToU(actById('echo').rest);
    expect(root().dataset.film).toBe('loading');
    expect(root().hasAttribute('data-words')).toBe(false);
  });

  it('puts each name of the roll call on its machine', async () => {
    const { rest } = actById('gateway');
    // out of the names' way: over them, it would hold them back
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('[data-roll-heading]') ? 0 : view.height;
    });
    await goLive(rest);
    await frame(rest, [
      { id: 'echo', x: 0.25, y: 0.5, opacity: 1 },
      { id: 'banterpacks', x: 0.75, y: 0.4, opacity: 0.5 },
    ]);
    const name = document.querySelector<HTMLElement>('[data-roll="echo"]')!;
    // from its own place in the list, which here is the middle of the view
    expect(['--x', '--y', '--named'].map((property) => name.style.getPropertyValue(property))).toEqual([`${0.25 * WIDTH - WIDTH / 2}px`, '0px', '1']);
    expect(document.querySelector<HTMLElement>('[data-roll="banterpacks"]')!.style.getPropertyValue('--named')).toBe('0.5');
  });
});

describe('the keyboard', () => {
  const focusVisibly = async (link: HTMLElement) => {
    const matches = link.matches.bind(link);
    vi.spyOn(link, 'matches').mockImplementation((selector) => (selector === ':focus-visible' ? true : matches(selector)));
    act(() => link.focus());
    await advance(FRAME_MS * 2);
  };

  it('brings a focused link’s act on screen at once, film and page together', async () => {
    await goLive();
    const { rest } = actById('jarvis-console');
    await focusVisibly(words('jarvis-console').querySelector('a')!);
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(rest) * SCREEN, 6);
    // a glide there would leave the focus unseen on its way through other acts
    expect(vi.mocked(window.scrollTo).mock.lastCall).toEqual([{ top: scrolledTo, behavior: 'instant' }]);
    expect(last('jump')![1]).toBeCloseTo(rest, 6);
    expect(words('jarvis-console').style.getPropertyValue('--shown')).toBe('1');
  });

  it('keeps the focused link on screen while the film waits for a machine on the way to it', async () => {
    await goLiveUpTo('banterpacks');
    const { rest } = actById('echo');
    await focusVisibly(words('echo').querySelector('a')!);
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(rest) * SCREEN, 6);
    // its still and its words, by the scroll; the film goes on through the acts between, unseen
    for (const act of ['banterpacks', 'banterhearts', 'jarvis-console'] as const) {
      engine.through = actById(act).to;
      await frame(actById(act).rest);
      expect(root().dataset.film, act).toBe('loading');
      expect(root().hasAttribute('data-words'), act).toBe(false);
    }
    engine.through = FILM_LENGTH;
    await warmUp(rest);
    expect(root().dataset.film).toBe('fading');
    expect(last('jump')![1]).toBeCloseTo(rest, 6);
    expect(words('echo').style.getPropertyValue('--shown')).toBe('1');
  });

  it('leaves the page alone when the link is already on screen', async () => {
    const { rest } = actById('jarvis-console');
    await goLive(rest + 0.1);
    await focusVisibly(words('jarvis-console').querySelector('a')!);
    expect(scrolledTo).toBeCloseTo(PAGE_TOP + screensAt(rest + 0.1) * SCREEN, 6);
  });

  it('does not move the page under a mouse', async () => {
    await goLive();
    const link = words('jarvis-console').querySelector('a')!;
    vi.spyOn(link, 'matches').mockReturnValue(false);
    act(() => link.focus());
    await advance(FRAME_MS * 2);
    expect(scrolledTo).toBe(PAGE_TOP);
  });

  it('leaves the page alone at words that came with their still, as no film will', async () => {
    hasTooFewCores();
    render(<LandingFilm />);
    const at = actById('chimera').caption[0] - 0.3;
    await scrollToU(at);
    await focusVisibly(words('chimera').querySelector('a')!);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('leaves scrolling to the browser where the words scroll with their section', async () => {
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    await focusVisibly(words('jarvis-console').querySelector('a')!);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});

describe('standing still', () => {
  it('freezes for a navigation away, outside React, and runs again if the page stays', async () => {
    await goLive();
    act(() => void window.dispatchEvent(new Event(NAV_START_EVENT)));
    expect(count('pause')).toBe(1);
    await advance(NAV_RECEDE_RESET_MS);
    expect(count('resume')).toBe(1);
  });

  it('stops drawing in a hidden tab, and stays stopped if a navigation is also under way', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    await goLive();
    visibility.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(count('pause')).toBe(1);
    act(() => void window.dispatchEvent(new Event(NAV_START_EVENT)));
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(count('resume')).toBe(0);
    await advance(NAV_RECEDE_RESET_MS);
    expect(count('resume')).toBe(1);
  });

  it('offers "Pause motion" once the film moves; the scroll still moves the camera while it is paused', async () => {
    render(<LandingFilm />);
    expect(screen.queryByRole('button', { name: 'Pause motion' })).toBeNull();
    await load();
    expect(screen.queryByRole('button', { name: 'Pause motion' })).toBeNull();
    engine.through = FILM_LENGTH;
    act(() => engine.options!.onReady({ through: FILM_LENGTH }));
    await warmUp(0);
    fireEvent.click(screen.getByRole('button', { name: 'Pause motion' }));
    expect(last('setPaused')).toEqual(['setPaused', true]);
    expect(count('pause')).toBe(0);
    await scrollToU(2);
    expect(last('setTarget')).toEqual(['setTarget', 2]);
  });

  it('opens paused for a visitor who paused it before', async () => {
    window.localStorage.setItem('chimeraforge:landing-motion', 'paused');
    await goLive();
    expect(last('setPaused')).toEqual(['setPaused', true]);
  });

  it('gives everything back when the page goes', async () => {
    await goLive();
    cleanup();
    expect(count('dispose')).toBe(1);
    const calls = engine.calls.length;
    fireEvent.scroll(window);
    await advance(LOAD_IDLE_TIMEOUT_MS);
    expect(engine.calls).toHaveLength(calls);
  });

  it('calls off the idle period it was waiting for', () => {
    const waiting = new Map<number, unknown>();
    vi.stubGlobal('requestIdleCallback', (_: () => void, options?: unknown) => {
      waiting.set(waiting.size + 1, options);
      return waiting.size;
    });
    vi.stubGlobal('cancelIdleCallback', (id: number) => waiting.delete(id));
    render(<LandingFilm />);
    // with the warmed link's
    expect([...waiting.values()]).toContainEqual({ timeout: LOAD_IDLE_TIMEOUT_MS });
    cleanup();
    expect(waiting.size).toBe(0);
  });

  it('never starts a film the page left while it was loading', async () => {
    render(<LandingFilm />);
    cleanup();
    await load();
    expect(engine.asked).toBe(0);
  });

  describe('and leaves nothing behind', () => {
    /** every listener now on the window, the document, the page and the stage */
    function watchListeners() {
      const listening: { target: EventTarget; type: string; listener: unknown }[] = [];
      // vitest gives the window its own pair
      for (const owner of [EventTarget.prototype, window] as EventTarget[]) {
        const { addEventListener: add, removeEventListener: remove } = owner;
        vi.spyOn(owner, 'addEventListener').mockImplementation(function (this: EventTarget, type, listener, options) {
          listening.push({ target: this ?? window, type, listener });
          add.call(this ?? window, type, listener, options);
        });
        vi.spyOn(owner, 'removeEventListener').mockImplementation(function (this: EventTarget, type, listener, options) {
          const at = listening.findIndex((one) => one.target === (this ?? window) && one.type === type && one.listener === listener);
          if (at >= 0) listening.splice(at, 1);
          remove.call(this ?? window, type, listener, options);
        });
      }
      const names = new Map<EventTarget, string>([[window, 'window'], [document, 'document']]);
      return {
        name: (target: EventTarget, name: string) => names.set(target, name),
        now: () => listening.flatMap(({ target, type }) => (names.has(target) ? [`${names.get(target)} ${type}`] : [])).sort(),
      };
    }

    it.each([
      ['before it has loaded', async () => {}],
      ['live', async () => {
        await load();
        engine.through = FILM_LENGTH;
        act(() => engine.options!.onReady({ through: FILM_LENGTH }));
        await warmUp(0);
        fireEvent.transitionEnd(stage(), { propertyName: 'opacity' });
      }],
      ['on another monitor than it came up on', async () => {
        await load();
        moveToScreen(1.5);
      }],
      ['in the middle of its fade, a scroll and a click away', async () => {
        await load();
        engine.through = FILM_LENGTH;
        act(() => engine.options!.onReady({ through: FILM_LENGTH }));
        await warmUp(0);
        fireEvent.scroll(window);
        const link = words('open').querySelector('a')!;
        const matches = link.matches.bind(link);
        vi.spyOn(link, 'matches').mockImplementation((selector) => (selector === ':focus-visible' ? true : matches(selector)));
        // the event alone: jsdom answers a real focus with a timer of its own
        fireEvent.focusIn(link);
        leavePage();
      }],
    ])('%s', async (_, setUp) => {
      // React's own listeners stay with the document
      render(<LandingFilm />);
      cleanup();
      await advance(NAV_RECEDE_RESET_MS);
      const listeners = watchListeners();
      const timers = vi.getTimerCount();
      const observing = resizeObservers.length;
      render(<LandingFilm />);
      listeners.name(root(), 'page');
      listeners.name(stage(), 'stage');
      await setUp();
      expect(listeners.now()).toEqual(expect.arrayContaining(['document visibilitychange', 'page focusin', 'window scroll']));
      expect(resizeObservers.slice(observing).some(({ observed }) => observed.has(root()))).toBe(true);
      cleanup();
      expect(listeners.now()).toEqual([]);
      expect([...mediaListeners].filter(([, listeners]) => listeners.size > 0)).toEqual([]);
      expect(resizeObservers.filter(({ observed }) => observed.size > 0)).toEqual([]);
      expect(vi.getTimerCount()).toBe(timers);
    });
  });
});

describe('the size', () => {
  it('is left to the film’s own ladder: a fixed density would switch that off', async () => {
    await goLive();
    expect(engine.options).not.toHaveProperty('dpr');
  });

  it('follows the stage, at a density no screen needs more than', async () => {
    vi.stubGlobal('devicePixelRatio', 3);
    await goLive();
    expect(MAX_DPR).toBe(2);
    expect(last('resize')).toEqual(['resize', WIDTH, SCREEN, MAX_DPR, window.innerWidth]);
    const before = count('resize');
    reportResize(stage());
    expect(count('resize')).toBe(before + 1);
  });

  it('follows the screen’s density too, which a move to another monitor changes without a resize, also while no frame comes', async () => {
    vi.stubGlobal('devicePixelRatio', 1);
    await goLive();
    setMotionPaused(true);
    expect(last('resize')).toEqual(['resize', WIDTH, SCREEN, 1, window.innerWidth]);
    const before = count('resize');
    for (const density of [1.5, 1.25, 1]) {
      moveToScreen(density);
      expect(last('resize')).toEqual(['resize', WIDTH, SCREEN, density, window.innerWidth]);
    }
    expect(count('resize')).toBe(before + 3);
  });

  it('is the one of the screen the window is on by the time the film comes, and follows it while the film is unseen', async () => {
    vi.stubGlobal('devicePixelRatio', 1);
    let finish = () => {};
    engine.building = new Promise((resolve) => (finish = resolve));
    render(<LandingFilm />);
    await load();
    moveToScreen(1.5);
    expect(count('resize')).toBe(0);
    await act(async () => finish());
    expect(last('resize')).toEqual(['resize', WIDTH, SCREEN, 1.5, window.innerWidth]);
    expect(root().dataset.film).toBe('loading');
    moveToScreen(2);
    expect(last('resize')).toEqual(['resize', WIDTH, SCREEN, 2, window.innerWidth]);
  });

  it('hands the film the pointer, from the centre out', async () => {
    await goLive();
    vi.stubGlobal('innerWidth', 1000);
    vi.stubGlobal('innerHeight', 500);
    fireEvent(window, new MouseEvent('pointermove', { clientX: 750, clientY: 125 }));
    expect(last('setPointer')).toEqual(['setPointer', 0.5, -0.5]);
  });
});

describe('a browser without scroll timelines', () => {
  const shown = () => [...document.querySelectorAll('.act-still')].map((el) => el.getAttribute('data-shown'));

  it('shows each still from the moment its section arrives, and takes it back above it', async () => {
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    expect(root().dataset.stills).toBe('scripted');
    // the first is never taken away; the rest have not been seen, so none of them fades out as the page opens
    expect(shown()).toEqual(['true', ...Array(ACTS.length - 1).fill(null)]);
    const { from } = actById('banterpacks');
    // not while the words before it are still over the picture they belong to
    await scrollToU(from - 0.4);
    expect(shown().slice(0, 3)).toEqual(['true', null, null]);
    // some way up the view already, under the words that scroll in with it
    await scrollToU(from - 0.2);
    expect(shown().slice(0, 3)).toEqual(['true', 'true', null]);
    // read past: it stays, under the next
    await scrollToU(from + 0.5);
    expect(shown()[1]).toBe('true');
    await scrollToU(from - 0.8);
    expect(shown()[1]).toBe('false');
  });

  it('is right after a jump over any number of acts, either way', async () => {
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    await scrollToU(actById('gateway').from);
    expect(shown().filter((state) => state === 'true')).toHaveLength(ACTS.indexOf(actById('gateway')) + 1);
    await scrollToU(actById('banterpacks').from);
    expect(shown().filter((state) => state === 'true')).toHaveLength(2);
    await scrollToU(0);
    expect(shown().filter((state) => state === 'true')).toHaveLength(1);
  });

  it('places the words by the scroll in the film layout, one act at a time, until the film takes them', async () => {
    vi.stubGlobal('CSS', { supports: () => false });
    render(<LandingFilm />);
    expect(root().hasAttribute('data-words')).toBe(true);
    expect(words('open').style.getPropertyValue('--shown')).toBe('1');
    await scrollToU(actById('echo').rest);
    expect(words('echo').style.getPropertyValue('--shown')).toBe('1');
    expect(words('open').style.getPropertyValue('--shown')).toBe('0');
    expect(ACTS.filter(({ id }) => words(id).style.getPropertyValue('--shown') !== '0')).toHaveLength(1);
  });

  it.each(['chimera', 'this-site'] as const)('brings the words of %s with their still once no film will come, to a reader who stands there too', async (id) => {
    vi.stubGlobal('CSS', { supports: () => false });
    engine.gpu = 'unfit';
    render(<LandingFilm />);
    const { from, caption } = actById(id);
    // well before the camera would be there
    const at = (from + caption[0]) / 2;
    await scrollToU(at);
    expect(words(id).style.getPropertyValue('--shown')).not.toBe('1');
    const before = scrolledTo;
    await load();
    expect(root().dataset).toMatchObject({ film: 'none', words: 'scroll' });
    expect(words(id).style.getPropertyValue('--shown')).toBe('1');
    expect(words(id).dataset.up).toBe('whole');
    expect(words(id).hasAttribute('data-away')).toBe(false);
    expect(scrolledTo).toBe(before);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('changes the still where the act changes in the film layout', async () => {
    vi.stubGlobal('CSS', { supports: () => false });
    render(<LandingFilm />);
    // acts are under a screen long there: any earlier and the next still would cover this act's rest
    for (const { id, rest } of ACTS) {
      await scrollToU(rest);
      expect(shown().lastIndexOf('true'), id).toBe(ACTS.indexOf(actById(id)));
    }
  });

  it('leaves the words in the flow where the page is not laid out for the film', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    expect(root().hasAttribute('data-words')).toBe(false);
  });

  it('is what touch and reduced motion get, and not what a browser with timelines runs', () => {
    render(<LandingFilm />);
    expect(root().dataset.stills).toBeUndefined();
    cleanup();
    media[FILM_LAYOUT_QUERY] = false;
    render(<LandingFilm />);
    expect(root().dataset.stills).toBe('scripted');
  });
});

describe('the warm-up gate', () => {
  it('opens once frames have come steadily for half a second', () => {
    const steady = createWarmupGate();
    let opened = -1;
    for (let now = 0; now < 1000; now += FRAME_MS) {
      if (steady(now)) {
        opened = now;
        break;
      }
    }
    expect(opened).toBeGreaterThanOrEqual(500);
    expect(opened).toBeLessThan(500 + 2 * FRAME_MS);
  });

  it('starts over after a long frame, but never waits past two seconds', () => {
    const uneven = createWarmupGate();
    let opened = -1;
    // a shader compile every 400 ms
    for (let now = 0, i = 0; now < 4000; i++, now += i % 24 === 0 ? 120 : FRAME_MS) {
      if (uneven(now)) {
        opened = now;
        break;
      }
    }
    expect(opened).toBeGreaterThanOrEqual(WARMUP_MAX_MS);
    expect(opened).toBeLessThan(WARMUP_MAX_MS + 200);
  });
});
