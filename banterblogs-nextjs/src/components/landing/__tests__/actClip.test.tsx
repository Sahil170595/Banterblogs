import { act, cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from '@/components/ErrorBoundary';
import { NAV_RECEDE_RESET_MS, NAV_START_EVENT } from '@/components/motion/navRecede';
import { ActClip } from '../ActClip';
import ClipPlayer from '../ClipPlayer';
import { LOAD_IDLE_TIMEOUT_MS } from '../afterLoad';
import { DRY_AFTER_MS } from '../clipPlayback';
import { COARSE_POINTER_QUERY, PORTRAIT_QUERY, REDUCED_MOTION_QUERY } from '../filmGate';
import { landingMotion, setMotionPaused } from '../landingMotion';
import type { ActClips, Clip } from '../media';

// The short loops touch devices get over a still: who gets one, and what of the
// page its player goes by. It is there only when its act is near, and loads and
// plays only while the act is in view and someone can see it. How a loop loads
// and comes in is in clipPlayback.test.ts, the real files in clipFiles.test.ts.

const CLIP: Clip = {
  width: 720,
  height: 1152,
  fps: 24,
  frames: 137,
  sources: [
    { src: '/landing/film/echo.aaaaaaaa.webm', type: 'video/webm; codecs="av01.0.05M.10"', width: 720, height: 1152, bytes: 1 },
    { src: '/landing/film/echo.bbbbbbbb.mp4', type: 'video/mp4; codecs="avc1.640020"', width: 480, height: 768, bytes: 1 },
  ],
};
const CLIPS: ActClips = { portrait: CLIP };

const download = vi.hoisted(() => ({ fails: null as Error | null }));
vi.mock('../ClipPlayer', async (original) => {
  const real = await original<typeof import('../ClipPlayer')>();
  return {
    ...real,
    // read when the page asks for the player, so a test can have its download fail
    get default() {
      if (download.fails) throw download.fails;
      return real.default;
    },
  };
});

type Entry = Partial<IntersectionObserverEntry>;
let play: ReturnType<typeof vi.fn>;
let pause: ReturnType<typeof vi.fn>;
let frames: (() => void)[];
let observers: { callback: (entries: Entry[]) => void; options?: { rootMargin?: string }; observed: Element | null }[];
let visibility: Document['visibilityState'];
let media: Record<string, boolean>;
let mediaListeners: [query: string, listener: () => void][];
let connection: { saveData?: boolean; effectiveType?: string } | undefined;

const video = () => document.querySelector('video');
const layer = () => video()!.parentElement as HTMLElement;
/** the whole loop has come, and the browser says so */
const arrive = () =>
  act(async () => {
    const seconds = CLIP.frames / CLIP.fps;
    for (const [name, value] of Object.entries({ readyState: HTMLMediaElement.HAVE_ENOUGH_DATA, duration: seconds, buffered: { length: 1, start: () => 0, end: () => seconds } })) {
      Object.defineProperty(video()!, name, { value, configurable: true });
    }
    video()!.dispatchEvent(new Event('canplaythrough'));
  });
const present = () => act(async () => frames.splice(0).forEach((callback) => callback()));
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** the observer that decides loading looks ahead of the view; the player's at a band inside it */
const looksAhead = ({ options }: (typeof observers)[number]) => !options?.rootMargin?.startsWith('-');
const near = (isIntersecting: boolean) => act(async () => observers.filter(looksAhead).forEach(({ callback }) => callback([{ isIntersecting }])));
const inView = (isIntersecting: boolean) => act(async () => observers.filter((one) => !looksAhead(one)).forEach(({ callback }) => callback([{ isIntersecting }])));
/** a media query changes its answer mid-visit */
const turn = (query: string, matches: boolean) =>
  act(async () => {
    media[query] = matches;
    mediaListeners.filter(([listened]) => listened === query).forEach(([, listener]) => listener());
  });
const setVisibility = (next: Document['visibilityState']) =>
  act(async () => {
    visibility = next;
    document.dispatchEvent(new Event('visibilitychange'));
  });

beforeEach(() => {
  vi.useFakeTimers();
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  frames = [];
  observers = [];
  visibility = 'visible';
  connection = { effectiveType: '4g' };
  media = { [COARSE_POINTER_QUERY]: true, [PORTRAIT_QUERY]: true };
  mediaListeners = [];
  download.fails = null;
  const define = (target: object, name: string, value: unknown) => Object.defineProperty(target, name, { value, configurable: true, writable: true });
  define(HTMLMediaElement.prototype, 'play', play);
  define(HTMLMediaElement.prototype, 'pause', pause);
  define(HTMLMediaElement.prototype, 'load', () => undefined);
  define(HTMLVideoElement.prototype, 'requestVideoFrameCallback', (callback: () => void) => frames.push(callback));
  define(HTMLVideoElement.prototype, 'cancelVideoFrameCallback', () => undefined);
  Object.defineProperty(navigator, 'connection', { get: () => connection, configurable: true });
  window.matchMedia = ((query: string) => ({
    get matches() {
      return media[query] ?? false;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => void mediaListeners.push([query, listener]),
    removeEventListener: (_: string, listener: () => void) => void (mediaListeners = mediaListeners.filter((one) => one[0] !== query || one[1] !== listener)),
  })) as unknown as typeof window.matchMedia;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        public callback: (entries: Entry[]) => void,
        public options?: { rootMargin?: string },
      ) {
        observers.push(this);
      }
      observed: Element | null = null;
      observe(target: Element) {
        this.observed = target;
      }
      disconnect() {
        this.observed = null;
      }
    },
  );
});

afterEach(() => {
  cleanup();
  setMotionPaused(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'connection');
  Reflect.deleteProperty(window, 'matchMedia');
  for (const name of ['play', 'pause', 'load'] as const) Reflect.deleteProperty(HTMLMediaElement.prototype, name);
  for (const name of ['requestVideoFrameCallback', 'cancelVideoFrameCallback'] as const) Reflect.deleteProperty(HTMLVideoElement.prototype, name);
});

describe('who gets a clip', () => {
  it('serves no video: the still is the page', () => {
    expect(renderToStaticMarkup(<ActClip clips={CLIPS} />)).not.toContain('<video');
  });

  it('loads it after the page, and only once its act is within a screen of the view', async () => {
    render(
      <section>
        <ActClip clips={CLIPS} />
      </section>,
    );
    await advance(LOAD_IDLE_TIMEOUT_MS);
    expect(video()).toBeNull();
    // the act itself: the still is pinned, so it is in view before and after its act
    expect(observers.map(({ observed, options }) => [observed?.tagName, options?.rootMargin])).toEqual([['SECTION', '100% 0px']]);
    await near(true);
    await flush();
    expect(video()).not.toBeNull();
  });

  it('takes it away when motion is turned off or the phone turned to a shape it has none for, and brings it back', async () => {
    render(<ActClip clips={CLIPS} />);
    await advance(LOAD_IDLE_TIMEOUT_MS);
    await near(true);
    await flush();
    expect(video()).not.toBeNull();
    await turn(REDUCED_MOTION_QUERY, true);
    expect(video()).toBeNull();
    await turn(REDUCED_MOTION_QUERY, false);
    expect(video()).not.toBeNull();
    await turn(PORTRAIT_QUERY, false);
    expect(video()).toBeNull();
    await turn(PORTRAIT_QUERY, true);
    expect(video()).not.toBeNull();
  });

  it('keeps the page, and says why, when the player does not download', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    download.fails = new Error('chunk failed to load');
    render(
      <ErrorBoundary>
        <h1>Nine systems.</h1>
        <ActClip clips={CLIPS} />
      </ErrorBoundary>,
    );
    await advance(LOAD_IDLE_TIMEOUT_MS);
    await near(true);
    await flush();
    expect(document.querySelector('h1')?.textContent).toBe('Nine systems.');
    expect(video()).toBeNull();
    expect(warn).toHaveBeenCalledWith('[landing] the clip player did not load; keeping the still', download.fails);
  });

  it('leaves nothing listening when the page goes', async () => {
    const { unmount } = render(<ActClip clips={CLIPS} />);
    await advance(LOAD_IDLE_TIMEOUT_MS);
    expect(mediaListeners.map(([query]) => query).sort()).toEqual([PORTRAIT_QUERY, REDUCED_MOTION_QUERY].sort());
    unmount();
    expect(mediaListeners).toEqual([]);
    expect(observers.filter(({ observed }) => observed)).toEqual([]);
  });

  it.each([
    ['under reduced motion', () => void (media[REDUCED_MOTION_QUERY] = true)],
    ['with a mouse', () => void (media[COARSE_POINTER_QUERY] = false)],
    ['on a data saver', () => void (connection = { saveData: true, effectiveType: '4g' })],
    ['on a slow connection', () => void (connection = { effectiveType: '2g' })],
    ['on a 3g connection', () => void (connection = { effectiveType: '3g' })],
    ['where the act has none for this shape of screen', () => void (media[PORTRAIT_QUERY] = false)],
  ])('never loads it %s', async (_, setUp) => {
    setUp();
    render(<ActClip clips={CLIPS} />);
    await advance(LOAD_IDLE_TIMEOUT_MS);
    await near(true);
    await flush();
    expect(video()).toBeNull();
  });
});

describe('the player', () => {
  const ready = async () => {
    render(<ClipPlayer clip={CLIP} />);
    await flush();
    await inView(true);
    await arrive();
  };

  it('is muted, inline and looping, loads nothing until its act is in view, and offers the best codec first', async () => {
    render(<ClipPlayer clip={CLIP} />);
    await flush();
    const el = video()!;
    expect([el.muted, el.loop, el.hasAttribute('playsinline'), el.hasAttribute('autoplay')]).toEqual([true, true, true, false]);
    expect(el.getAttribute('preload')).toBe('none');
    expect(el.getAttribute('tabindex')).toBe('-1');
    expect(layer().getAttribute('aria-hidden')).toBe('true');
    expect([el.childElementCount, play.mock.calls.length]).toEqual([0, 0]);
    await inView(true);
    expect([...el.querySelectorAll('source')].map((source) => [source.getAttribute('src'), source.type])).toEqual(CLIP.sources.map(({ src, type }) => [src, type]));
  });

  it('plays only while its act is in view', async () => {
    render(
      <section>
        <ClipPlayer clip={CLIP} />
      </section>,
    );
    await flush();
    // the act, not the video: that is pinned with the still, and in view longer
    expect(observers.map(({ observed }) => observed?.tagName)).toEqual(['SECTION']);
    // by a band inside the view: the acts above and below one at rest touch the view's own edges
    const [above, , below] = observers[0].options!.rootMargin!.split(' ').map(parseFloat);
    expect(above).toBeLessThan(0);
    expect(below).toBeLessThan(0);
    await inView(true);
    expect(play).toHaveBeenCalled();
    await arrive();
    await inView(false);
    expect(pause).toHaveBeenCalled();
    play.mockClear();
    await inView(true);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('shows itself only once it can play through and a picture of it is there', async () => {
    render(<ClipPlayer clip={CLIP} />);
    await flush();
    await inView(true);
    await present();
    expect(layer().style.opacity).toBe('0');
    await arrive();
    expect(layer().style.opacity).toBe('0');
    await present();
    expect(layer().style.opacity).toBe('1');
  });

  it('gives the still back when the clip runs dry', async () => {
    await ready();
    await present();
    expect(layer().style.opacity).toBe('1');
    await act(async () => {
      Object.defineProperty(video()!, 'readyState', { value: HTMLMediaElement.HAVE_CURRENT_DATA, configurable: true });
      video()!.dispatchEvent(new Event('waiting'));
    });
    await advance(DRY_AFTER_MS);
    expect(layer().style.opacity).toBe('0');
  });

  it('fetches no more of a clip whose act goes before it is whole', async () => {
    render(<ClipPlayer clip={CLIP} />);
    await flush();
    await inView(true);
    expect(video()!.childElementCount).toBe(CLIP.sources.length);
    await inView(false);
    expect(video()!.childElementCount).toBe(0);
  });

  it('keeps the still, and says why, when the device refuses to play', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refusal = new DOMException('autoplay blocked', 'NotAllowedError');
    play.mockImplementation(() => Promise.reject(refusal));
    await ready();
    expect(warn).toHaveBeenCalledWith('[landing] clip could not play; keeping the still', refusal);
    expect(layer().style.opacity).toBe('0');
    expect(landingMotion.moving).toBe(false);
  });

  it('is muted again before every play: a browser refuses to start a clip with sound', async () => {
    const heard: boolean[] = [];
    play.mockImplementation(function (this: HTMLVideoElement) {
      heard.push(this.muted);
      return Promise.resolve();
    });
    render(<ClipPlayer clip={CLIP} />);
    await flush();
    video()!.muted = false;
    await inView(true);
    expect(heard).toEqual([true]);
  });

  it('plays again after a pause overtook its start: that is no refusal', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    play.mockImplementationOnce(() => Promise.reject(new DOMException('interrupted by pause()', 'AbortError')));
    await ready();
    await inView(false);
    play.mockClear();
    await inView(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(landingMotion.moving).toBe(true);
  });

  it('leaves nothing listening or playing when it goes', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const { unmount } = render(<ClipPlayer clip={CLIP} />);
    await flush();
    await inView(true);
    pause.mockClear();
    unmount();
    const listening = (spy: typeof added | typeof removed) => spy.mock.calls.filter(([type]) => type === 'visibilitychange').map(([, listener]) => listener);
    expect(listening(added)).toHaveLength(1);
    expect(listening(removed)).toEqual(listening(added));
    expect(observers.filter(({ observed }) => observed)).toEqual([]);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(landingMotion.moving).toBe(false);
  });

  it('stops in a hidden tab, for a navigation away and for "Pause motion", and goes on after each', async () => {
    await ready();
    const cycle = async (stop: () => unknown, go: () => unknown) => {
      play.mockClear();
      pause.mockClear();
      await act(async () => void (await stop()));
      expect(pause).toHaveBeenCalledTimes(1);
      await act(async () => void (await go()));
      expect(play).toHaveBeenCalledTimes(1);
    };
    await cycle(() => setVisibility('hidden'), () => setVisibility('visible'));
    await cycle(() => window.dispatchEvent(new Event(NAV_START_EVENT)), () => vi.advanceTimersByTimeAsync(NAV_RECEDE_RESET_MS));
    await cycle(() => setMotionPaused(true), () => setMotionPaused(false));
  });

  it('puts the stop control on the page for as long as its act is in view, also while paused', async () => {
    await ready();
    expect(landingMotion.moving).toBe(true);
    await act(async () => setMotionPaused(true));
    expect(landingMotion.moving).toBe(true);
    await inView(false);
    expect(landingMotion.moving).toBe(false);
  });

  // a phone whose decoder stops at 1080 lines is offered a small file besides, and would never know it by the large one's size
  it('asks about each file at its own size', async () => {
    const decodingInfo = vi.fn(async ({ video: { width } }: { video: { width: number } }) => ({ supported: true, powerEfficient: width <= 480 }));
    Object.defineProperty(navigator, 'mediaCapabilities', { value: { decodingInfo }, configurable: true });
    await ready();
    await flush();
    expect(decodingInfo.mock.calls.map(([{ video }]) => video)).toMatchObject([{ width: 720, height: 1152 }, { width: 480, height: 768 }]);
    expect(video()!.querySelector('source')!.type).toContain('video/mp4');
    Reflect.deleteProperty(navigator, 'mediaCapabilities');
  });

  it('gives a CPU the smallest picture', async () => {
    Object.defineProperty(navigator, 'mediaCapabilities', { value: { decodingInfo: async () => ({ supported: true, powerEfficient: false }) }, configurable: true });
    await ready();
    await flush();
    const offered = [...video()!.querySelectorAll('source')].map((source) => CLIP.sources.find(({ src }) => source.src.endsWith(src))!.width);
    expect(offered).toEqual(CLIP.sources.map(({ width }) => width).sort((a, b) => a - b));
    Reflect.deleteProperty(navigator, 'mediaCapabilities');
  });

  it('promotes the codec this device decodes in hardware', async () => {
    Object.defineProperty(navigator, 'mediaCapabilities', {
      value: {
        decodingInfo: async ({ video: { contentType } }: { video: { contentType: string } }) => ({ supported: true, powerEfficient: contentType.startsWith('video/mp4') }),
      },
      configurable: true,
    });
    await ready();
    await flush();
    expect([...video()!.querySelectorAll('source')].map((source) => source.type.split(';')[0])).toEqual(['video/mp4', 'video/webm']);
    Reflect.deleteProperty(navigator, 'mediaCapabilities');
  });
});
