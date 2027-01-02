import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NAV_RECEDE_RESET_MS } from '@/components/motion/navRecede';
import { FILM_LENGTH, actById } from '../acts';
import { LOAD_IDLE_TIMEOUT_MS } from '../afterLoad';
import type { Film, FilmFrame, FilmLabel, FilmOptions, FilmPlate } from '../film/types';
import { FILM_LAYOUT_QUERY } from '../filmGate';
import { currentAct } from '../filmPath';
import { screensAt } from '../pace';
import { FLIGHT_MS, followedPlate, pickedPlate } from '../filmPlates';
import { LandingFilm } from '../LandingFilm';
import { setMotionPaused } from '../landingMotion';
import { FLIGHT_RESET_MS } from '../navigationAway';

// What the page and the film say to each other, over the whole landing and a
// film that only writes down what it is told. The parts have tests of their
// own; these fail when one of them is no longer connected to the others.

type Call = [name: string, ...args: unknown[]];

const engine = vi.hoisted(() => ({ options: null as FilmOptions | null, calls: [] as [name: string, ...args: unknown[]][], through: 0 }));

vi.mock('../film/engine/wake', () => ({ wakeGpu: async () => 'ready' }));
vi.mock('../film/createFilm', () => ({
  createFilm: async (options: FilmOptions): Promise<Film> => {
    engine.options = options;
    const record = (name: string) => (...args: unknown[]) => void engine.calls.push([name, ...args]);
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
  },
}));
// a plain click stands for a client navigation, which is when Next calls onNavigate
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ prefetch: _, onNavigate, onClick, ...props }: Record<string, unknown> & { onNavigate?: () => void; onClick?: (event: Event) => void }) =>
      createElement('a', {
        ...props,
        onClick: (event: Event) => {
          onClick?.(event);
          event.preventDefault();
          onNavigate?.();
        },
      }),
  };
});

const SCREEN = 900;
const WIDTH = 1440;
const FRAME_MS = 16;
/** longer than the warm-up and the fade can take */
const LIVE_WITHIN_MS = 5000;
const ARCHIVE = actById('this-site').to;
const ROLL_CALL = actById('gateway').rest;

let scrolledTo: number;

const root = () => document.querySelector<HTMLElement>('[data-landing]')!;
const stage = () => document.querySelector<HTMLElement>('.landing-stage')!;
const plateLink = () => document.querySelector<HTMLElement>('[data-plate-link]')!;
const named = (id: string) => document.querySelector<HTMLElement>(`[data-roll="${id}"]`)!;
const told = (...names: string[]): Call[] => engine.calls.filter(([name]) => names.includes(name));
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const frame = (u: number, rest: Partial<FilmFrame> = {}) => act(() => engine.options!.onFrame({ u, labels: [], ...rest }));
const pointer = (type: string, target: Element | Window, clientX: number, clientY: number) =>
  fireEvent(target, Object.assign(new MouseEvent(type, { bubbles: true, clientX, clientY }), { pointerType: 'mouse' }));

const PLATE: FilmPlate = {
  index: 47,
  corners: [
    { x: 0.4, y: 0.6 },
    { x: 0.5, y: 0.6 },
    { x: 0.5, y: 0.7 },
    { x: 0.4, y: 0.7 },
  ],
};
const ECHO: FilmLabel = { id: 'echo', x: 0.2, y: 0.5, opacity: 1, machine: { x: 0.2, y: 0.5, reach: 0.1 } };

/** the film that was just made is ready, as far as `through`, and comes over the stills at u, where the page is */
async function comesOn(u: number, through = FILM_LENGTH) {
  engine.through = through;
  act(() => engine.options!.onReady({ through }));
  for (let ms = 0; ms < LIVE_WITHIN_MS && root().dataset.film !== 'live'; ms += FRAME_MS) {
    frame(u);
    await advance(FRAME_MS);
    if (root().dataset.film === 'fading') fireEvent.transitionEnd(stage(), { propertyName: 'opacity' });
  }
  expect(root().dataset.film).toBe('live');
  engine.calls = [];
}

async function liveAt(u: number, through?: number) {
  const page = render(<LandingFilm />);
  scrolledTo = screensAt(u) * SCREEN;
  fireEvent.scroll(window);
  await advance(LOAD_IDLE_TIMEOUT_MS);
  await comesOn(u, through);
  return page;
}

/** The browser takes the graphics context: from now on the canvas says so, and the film stops. */
async function loseContext() {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ isContextLost: () => true } as never);
  await act(async () => engine.options!.onContextLost());
}
const giveContextBack = () => act(async () => void fireEvent(stage().querySelector('canvas')!, new Event('webglcontextrestored')));
/** the page is on its stills, with nothing left on it of what the film's frames had set */
const expectNothingLeft = () => {
  expect(root().dataset.film).toBeUndefined();
  expect(['data-plates', 'data-flying', 'data-words'].filter((name) => root().hasAttribute(name))).toEqual([]);
  expect(document.querySelector('[data-picked], [data-lit], [data-named], .plate-label')).toBeNull();
};
/** the browser puts the page away as it was, and Back brings it out again */
const restorePage = () =>
  act(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });

beforeEach(() => {
  vi.useFakeTimers();
  scrolledTo = 0;
  Object.assign(engine, { options: null, calls: [], through: 0 });
  window.matchMedia = ((query: string) => ({
    matches: query === FILM_LAYOUT_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true });
  // everything fills the view but the roll call's heading, which would take the room of its names
  const measured = (full: number) => function (this: HTMLElement) { return this.hasAttribute('data-roll-heading') ? 0 : full; };
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(measured(SCREEN));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(measured(WIDTH));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = this.classList.contains('landing-stage') ? 0 : -scrolledTo;
    return { left: 0, top, width: WIDTH, height: SCREEN } as DOMRect;
  });
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrolledTo);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('CSS', { supports: () => true });
  document.documentElement.setAttribute('data-motion', 'on');
});

afterEach(() => {
  cleanup();
  setMotionPaused(false);
  currentAct.set(0);
  pickedPlate.set(null);
  followedPlate.set(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-motion');
  Reflect.deleteProperty(navigator, 'hardwareConcurrency');
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('the archive', () => {
  it('asks the film for the plate under the pointer, and has its link over the answer', async () => {
    await liveAt(ARCHIVE);
    pointer('pointermove', stage(), WIDTH / 4, SCREEN / 2);
    expect(told('pointAt')).toEqual([]);
    frame(ARCHIVE, { plate: null });
    expect(told('pointAt').at(-1)).toEqual(['pointAt', { x: 0.25, y: 0.5 }]);
    expect(root().hasAttribute('data-plates')).toBe(true);
    frame(ARCHIVE, { plate: PLATE });
    expect(plateLink().hasAttribute('data-picked')).toBe(true);
    expect(plateLink().querySelector('a')?.getAttribute('href')).toMatch(/^\/reports\//);
    frame(ARCHIVE);
    expect(root().hasAttribute('data-plates')).toBe(false);
  });

  it('flies at a plate that is clicked, stands there however slow the page is, and comes back only if none comes', async () => {
    await liveAt(ARCHIVE);
    frame(ARCHIVE, { plate: PLATE });
    engine.calls = [];
    fireEvent.click(plateLink().querySelector('a')!);
    expect(told('flyAt', 'pause', 'resume')).toEqual([['flyAt', PLATE.index]]);
    expect(root().hasAttribute('data-flying')).toBe(true);
    await advance(FLIGHT_MS);
    expect(told('flyAt', 'pause', 'resume').slice(1)).toEqual([['pause']]);
    // long after any other link would have let the page go on
    await advance(3 * NAV_RECEDE_RESET_MS);
    expect(told('flyAt', 'pause', 'resume')).toHaveLength(2);
    expect(root().hasAttribute('data-flying')).toBe(true);
    await advance(FLIGHT_RESET_MS);
    expect(told('flyAt', 'pause', 'resume').slice(2)).toEqual([['flyAt', null], ['resume']]);
    expect(root().hasAttribute('data-flying')).toBe(false);
  });

  it('stands still behind any other link, and goes on soon if the page stays', async () => {
    await liveAt(ARCHIVE);
    fireEvent.click(document.querySelector('[data-act="this-site"] nav a')!);
    expect(told('flyAt', 'pause', 'resume')).toEqual([['pause']]);
    await advance(NAV_RECEDE_RESET_MS);
    expect(told('flyAt', 'pause', 'resume')).toEqual([['pause'], ['resume']]);
  });
});

describe('the roll call', () => {
  it('tells the film which machine is pointed at, and names it', async () => {
    await liveAt(ROLL_CALL);
    frame(ROLL_CALL, { labels: [ECHO] });
    expect(named('echo').style.getPropertyValue('--named')).toBe('1');
    pointer('pointermove', stage(), 0.2 * WIDTH, 0.5 * SCREEN);
    expect(told('light')).toEqual([['light', 'echo']]);
    pointer('pointermove', stage(), 0.8 * WIDTH, 0.5 * SCREEN);
    expect(told('light').at(-1)).toEqual(['light', null]);
  });

  it('is told by the frames: the sentence comes a phrase at a time', async () => {
    await liveAt(ROLL_CALL);
    const phrases = () => document.querySelectorAll('.roll-call-told [data-told="true"]').length;
    frame(ROLL_CALL, { labels: [ECHO], told: 0 });
    const before = phrases();
    frame(ROLL_CALL, { labels: [ECHO], told: 2 });
    expect(phrases()).toBeGreaterThan(before);
  });

  it('has no names lit once the reader has gone on to an archive that is not in yet', async () => {
    await liveAt(ROLL_CALL, actById('gateway').to);
    frame(ROLL_CALL, { labels: [ECHO] });
    pointer('pointermove', stage(), 0.2 * WIDTH, 0.5 * SCREEN);
    expect(named('echo').hasAttribute('data-lit')).toBe(true);
    scrolledTo = screensAt(ARCHIVE) * SCREEN;
    fireEvent.scroll(window);
    await advance(FRAME_MS);
    expect(root().dataset.film).toBe('loading');
    pointer('pointermove', stage(), 0.2 * WIDTH + 1, 0.5 * SCREEN);
    expect(document.querySelector('[data-lit]')).toBeNull();
    expect(told('light').at(-1)).toEqual(['light', null]);
  });
});

describe('when the context is taken away', () => {
  it('leaves no plate picked, and the film that is built after it answers the pointer as the first did', async () => {
    await liveAt(ARCHIVE);
    pointer('pointermove', stage(), WIDTH / 4, SCREEN / 2);
    frame(ARCHIVE, { plate: PLATE });
    expect(plateLink().hasAttribute('data-picked')).toBe(true);
    await loseContext();
    expectNothingLeft();
    const lost = engine.options;
    engine.calls = [];
    pointer('pointermove', stage(), WIDTH / 2, SCREEN / 2);
    expect(engine.calls).toEqual([]);

    await giveContextBack();
    expect(engine.options).not.toBe(lost);
    await comesOn(ARCHIVE);
    frame(ARCHIVE, { plate: null });
    pointer('pointermove', stage(), WIDTH / 4, SCREEN / 2);
    // once: the first film's own ear is gone
    expect(told('pointAt')).toEqual([['pointAt', { x: 0.25, y: 0.5 }]]);
    frame(ARCHIVE, { plate: PLATE });
    expect(plateLink().hasAttribute('data-picked')).toBe(true);
    fireEvent.click(plateLink().querySelector('a')!);
    expect(told('flyAt', 'pause')).toEqual([['flyAt', PLATE.index]]);
  });

  it('leaves no name lit, and the film that is built after it lights its machines as the first did', async () => {
    await liveAt(ROLL_CALL);
    frame(ROLL_CALL, { labels: [ECHO] });
    pointer('pointermove', stage(), 0.2 * WIDTH, 0.5 * SCREEN);
    expect(named('echo').hasAttribute('data-lit')).toBe(true);
    await loseContext();
    expectNothingLeft();

    await giveContextBack();
    await comesOn(ROLL_CALL);
    frame(ROLL_CALL, { labels: [ECHO] });
    expect(document.querySelector('[data-lit]')).toBeNull();
    pointer('pointermove', stage(), 0.2 * WIDTH, 0.5 * SCREEN);
    expect(told('light')).toEqual([['light', 'echo']]);
    expect(named('echo').hasAttribute('data-lit')).toBe(true);
  });

  it('gives the words back at once if the camera was on its way to a plate, and stays on the stills until the page is staying too', async () => {
    await liveAt(ARCHIVE);
    frame(ARCHIVE, { plate: PLATE });
    fireEvent.click(plateLink().querySelector('a')!);
    await advance(FLIGHT_MS / 2);
    expect(root().hasAttribute('data-flying')).toBe(true);
    await loseContext();
    expectNothingLeft();
    const lost = engine.options;
    engine.calls = [];
    await giveContextBack();
    // the arrival of a flight that has no camera any more
    await advance(FLIGHT_MS);
    expect(engine.calls).toEqual([]);
    expect(engine.options).toBe(lost);

    await advance(FLIGHT_RESET_MS);
    expect(engine.options).not.toBe(lost);
    expect(told('flyAt', 'pause')).toEqual([]);
    await comesOn(ARCHIVE);
    expect(root().hasAttribute('data-flying')).toBe(false);
  });
});

describe('a page that is brought back as it was left', () => {
  it('has its words, and a film that runs, at once after a flight', async () => {
    await liveAt(ARCHIVE);
    frame(ARCHIVE, { plate: PLATE });
    fireEvent.click(plateLink().querySelector('a')!);
    await advance(FLIGHT_MS);
    expect(root().hasAttribute('data-flying')).toBe(true);
    engine.calls = [];
    restorePage();
    expect(root().hasAttribute('data-flying')).toBe(false);
    expect(told('flyAt', 'pause', 'resume')).toEqual([['flyAt', null], ['resume']]);
    // and that was all
    await advance(FLIGHT_RESET_MS);
    expect(told('flyAt', 'pause', 'resume')).toHaveLength(2);
    // the next plate is flown at like the first
    fireEvent.click(plateLink().querySelector('a')!);
    expect(told('flyAt', 'pause', 'resume').slice(2)).toEqual([['flyAt', PLATE.index]]);
  });

  it('runs at once after any other link too', async () => {
    await liveAt(ARCHIVE);
    fireEvent.click(document.querySelector('[data-act="this-site"] nav a')!);
    engine.calls = [];
    restorePage();
    expect(told('flyAt', 'pause', 'resume')).toEqual([['resume']]);
  });
});

describe('after the film', () => {
  it('has nothing left to do when it is stopped on its way to a plate', async () => {
    const { unmount } = await liveAt(ARCHIVE);
    frame(ARCHIVE, { plate: PLATE });
    fireEvent.click(plateLink().querySelector('a')!);
    await advance(FLIGHT_MS / 2);
    const page = root();
    engine.calls = [];
    unmount();
    expect(told('dispose')).toHaveLength(1);
    expect(page.hasAttribute('data-flying')).toBe(false);
    expect([pickedPlate.value, followedPlate.value]).toEqual([null, null]);
    engine.calls = [];
    await advance(FLIGHT_MS + FLIGHT_RESET_MS);
    expect(engine.calls).toEqual([]);
  });

  it('says nothing more to it, whatever the pointer does', async () => {
    const heard = vi.spyOn(window, 'addEventListener');
    const unheard = vi.spyOn(window, 'removeEventListener');
    const pointerListeners = ({ mock }: { mock: { calls: unknown[][] } }) => mock.calls.filter(([type]) => String(type).startsWith('pointer')).map(([type, listener]) => [type, listener]);
    const { unmount } = await liveAt(ROLL_CALL);
    frame(ROLL_CALL, { labels: [ECHO] });
    unmount();
    expect(told('dispose')).toHaveLength(1);
    expect(pointerListeners(heard).length).toBeGreaterThan(0);
    expect(pointerListeners(unheard)).toEqual(expect.arrayContaining(pointerListeners(heard)));
    engine.calls = [];
    pointer('pointermove', window, 0.2 * WIDTH, 0.5 * SCREEN);
    pointer('pointerover', document.body, 0.2 * WIDTH, 0.5 * SCREEN);
    expect(engine.calls).toEqual([]);
  });
});
