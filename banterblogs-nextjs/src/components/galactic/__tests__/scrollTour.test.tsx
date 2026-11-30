import fs from 'node:fs';
import path from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GalacticBackdrop } from '../GalacticBackdrop';
import { GalacticHero } from '../GalacticHero';
import {
  SCROLL_TRACK_ATTRIBUTE,
  STAGE_ATTRIBUTE,
  TRACK_ATTRIBUTE,
  TRACK_LENGTH_PROPERTY,
  stopProgress,
  trackLengthViewports,
  type ProgressSignal,
} from '../scrollPath';
import { TICKER_INTERVAL_MS, TICKER_START_DELAY_MS } from '../TrackingTicker';
import { STAR_SYSTEMS } from '../systems';

// The landing scrolls (owner, 2026-11): the hero is a scroll track whose
// stage sticks to the top of the view, and scrolling steps the camera and the
// featured system through the nine systems (scrollPath.ts). The poster stays
// one screen; the track lengthens only once the live scene is drawing, and
// only from the top of the page, so nothing the reader can see moves.

interface SceneProps {
  onReady: () => void;
  scrollProgress: ProgressSignal;
}
const lastScene = vi.hoisted(() => ({ props: null as SceneProps | null, renders: 0 }));
vi.mock('../GalacticScene', () => ({
  default: (props: SceneProps) => {
    lastScene.props = props;
    lastScene.renders += 1;
    return <div data-testid="scene" />;
  },
}));

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
// covers both the idle-callback deadline and the setTimeout fallback
const SCENE_MAX_WAIT_MS = 2500;
// one animation frame, for the rAF-coalesced scroll measurement
const FRAME_MS = 20;
const VIEW = 900;
const COUNT = STAR_SYSTEMS.length;
const TRACK_HEIGHT = VIEW * trackLengthViewports(COUNT);
const RANGE = TRACK_HEIGHT - VIEW;

function installMatchMedia() {
  const state: Record<string, boolean> = {};
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return state[query] ?? false;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return {
    set(query: string, matches: boolean) {
      state[query] = matches;
      listeners.forEach((listener) => listener());
    },
  };
}

// the hero's track and stage around the backdrop, as GalacticHero lays them out
function Landing() {
  return (
    <section {...{ [TRACK_ATTRIBUTE]: '' }}>
      <div {...{ [STAGE_ATTRIBUTE]: '' }}>
        <GalacticBackdrop />
      </div>
    </section>
  );
}

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const layer = () => document.querySelector<HTMLElement>('[data-scene-stage]');
const armed = () => document.querySelector(`[${SCROLL_TRACK_ATTRIBUTE}="on"]`) !== null;
const trackedSystem = () =>
  screen
    .queryAllByRole('link')
    .find((link) => link.getAttribute('aria-current') === 'step')
    ?.getAttribute('aria-label');
const label = (index: number) => `${String(index + 1).padStart(2, '0')} — ${STAR_SYSTEMS[index].name}`;

describe('landing scroll tour', () => {
  let media: ReturnType<typeof installMatchMedia>;
  let scrollY = 0;
  const scrollTo = vi.fn();

  // jsdom lays nothing out: the track's box follows the scroll position, and
  // it is tall only while the tour has it armed
  const box = (top: number, height: number) => ({ top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) });
  const scrollPage = async (y: number) => {
    scrollY = y;
    await act(async () => {
      window.dispatchEvent(new Event('scroll'));
      await vi.advanceTimersByTimeAsync(FRAME_MS);
    });
  };
  const scrollToProgress = (progress: number) => scrollPage(progress * RANGE);

  const goLive = async () => {
    await advance(SCENE_MAX_WAIT_MS);
    // no pre-paint motion gate: the canvas swaps in at once
    await act(async () => lastScene.props?.onReady());
    expect(layer()?.dataset.sceneStage).toBe('live');
  };

  beforeEach(() => {
    vi.useFakeTimers();
    media = installMatchMedia();
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () =>
        ({ getExtension: () => ({ loseContext: () => undefined }) }) as unknown as ReturnType<
          HTMLCanvasElement['getContext']
        >,
    );
    scrollY = 0;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY });
    scrollTo.mockReset();
    vi.stubGlobal('scrollTo', scrollTo);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute(TRACK_ATTRIBUTE)) return box(-scrollY, armed() ? TRACK_HEIGHT : VIEW) as DOMRect;
      if (this.hasAttribute(STAGE_ATTRIBUTE)) return box(0, VIEW) as DOMRect;
      return box(0, 0) as DOMRect;
    });
    localStorage.clear();
    lastScene.props = null;
    lastScene.renders = 0;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'scrollY');
    Reflect.deleteProperty(navigator, 'hardwareConcurrency');
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('lengthens the page only once the live scene is drawing, from the top of the page', async () => {
    render(<Landing />);
    await advance(SCENE_MAX_WAIT_MS);
    expect(layer()?.dataset.sceneStage).toBe('loading');
    expect(armed()).toBe(false);

    await act(async () => lastScene.props?.onReady());
    expect(armed()).toBe(true);
  });

  it('waits for a reader who scrolled meanwhile to come back to the top', async () => {
    render(<Landing />);
    await advance(SCENE_MAX_WAIT_MS);
    scrollY = 300;
    await act(async () => lastScene.props?.onReady());
    expect(armed()).toBe(false);

    await scrollPage(120);
    expect(armed()).toBe(false);
    await scrollPage(0);
    expect(armed()).toBe(true);
  });

  it('hands the featured system to the scroll, one band per system, and quiets the timer', async () => {
    render(<Landing />);
    await goLive();
    await advance(TICKER_START_DELAY_MS);
    expect(trackedSystem()).toBe(label(0));

    await scrollToProgress(stopProgress(4, COUNT));
    expect(trackedSystem()).toBe(label(4));
    await advance(TICKER_INTERVAL_MS * 3);
    expect(trackedSystem()).toBe(label(4));

    await scrollToProgress(stopProgress(COUNT - 1, COUNT));
    expect(trackedSystem()).toBe(label(COUNT - 1));
    await scrollToProgress(1);
    expect(trackedSystem()).toBe(label(COUNT - 1));
  });

  it('gives the tour back to the timer at the top, which turns on from where the scroll left it', async () => {
    render(<Landing />);
    await goLive();
    await scrollToProgress(stopProgress(4, COUNT));
    await scrollPage(0);
    expect(trackedSystem()).toBe(label(4));

    await advance(TICKER_INTERVAL_MS);
    expect(trackedSystem()).toBe(label(5));
  });

  it('renders only when the band changes, never per scroll frame, and hands the scene the progress', async () => {
    render(<Landing />);
    await goLive();
    await scrollToProgress(stopProgress(3, COUNT));
    const renders = lastScene.renders;
    const band = 1 / COUNT;
    for (const nudge of [0.1, 0.2, 0.3, 0.4]) await scrollToProgress(3 * band + nudge * band);

    expect(lastScene.renders).toBe(renders);
    expect(lastScene.props?.scrollProgress.value).toBeCloseTo(3.4 * band, 9);
  });

  it('steps a rail click to its stop with a smooth scroll, and opens the card from there', async () => {
    render(<Landing />);
    await goLive();
    fireEvent.click(screen.getByRole('link', { name: label(2) }), { detail: 1 });
    expect(scrollTo).toHaveBeenCalledWith({ top: stopProgress(2, COUNT) * RANGE, behavior: 'smooth' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await scrollToProgress(stopProgress(2, COUNT));
    fireEvent.click(screen.getByRole('link', { name: label(2) }), { detail: 1 });
    expect(screen.getByRole('dialog', { name: `${STAR_SYSTEMS[2].name} details` })).toBeTruthy();
  });

  it('keeps the page one screen, with no tour, under reduced motion', async () => {
    media.set(REDUCED_MOTION, true);
    render(<Landing />);
    await advance(SCENE_MAX_WAIT_MS);
    expect(screen.queryByTestId('scene')).toBeNull();
    expect(armed()).toBe(false);
    await scrollPage(400);
    expect(armed()).toBe(false);
  });

  it('gives a reader inside the track the stage back when the scene leaves mid-tour', async () => {
    render(<Landing />);
    await goLive();
    await scrollToProgress(0.5);
    scrollTo.mockClear();

    await act(async () => media.set(REDUCED_MOTION, true));
    expect(armed()).toBe(false);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('keeps the closing section in place for a reader past the track when the scene leaves', async () => {
    const PAST = 240;
    render(<Landing />);
    await goLive();
    await scrollPage(RANGE + PAST);
    scrollTo.mockClear();

    await act(async () => media.set(REDUCED_MOTION, true));
    expect(scrollTo).toHaveBeenCalledWith({ top: PAST, behavior: 'instant' });
  });
});

describe('landing scroll track markup', () => {
  const hero = new DOMParser().parseFromString(renderToStaticMarkup(<GalacticHero />), 'text/html');
  const track = hero.querySelector<HTMLElement>(`[${TRACK_ATTRIBUTE}]`);
  const classes = (el: Element | null) => (el?.getAttribute('class') ?? '').split(/\s+/);

  it('server-renders the hero as a one-screen track around a sticky stage, never armed', () => {
    expect(track).not.toBeNull();
    expect(track!.tagName).toBe('SECTION');
    expect(classes(track)).toContain('group/hero');
    // its height is the stage's until the tour arms it
    expect(classes(track).filter((c) => /^(?:min-)?h-|overflow-hidden$/.test(c))).toEqual([]);
    expect(track!.style.getPropertyValue(TRACK_LENGTH_PROPERTY)).toBe(String(trackLengthViewports(COUNT)));

    const stage = track!.querySelector(`[${STAGE_ATTRIBUTE}]`);
    expect(stage?.parentElement).toBe(track);
    expect(classes(stage)).toEqual(expect.arrayContaining(['sticky', 'top-0', 'h-[100svh]', 'overflow-hidden']));
    expect(stage!.querySelector('h1')).not.toBeNull();
    expect(hero.querySelector(`[${SCROLL_TRACK_ATTRIBUTE}]`)).toBeNull();
  });

  it('lengthens the track by its custom property, only while a scene inside it has the tour armed', () => {
    const css = fs.readFileSync(path.join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => body.includes(TRACK_LENGTH_PROPERTY));
    expect(rules.map(([, selector]) => selector.trim())).toEqual([`.group\\/hero:has([${SCROLL_TRACK_ATTRIBUTE}="on"])`]);
    expect(rules[0][2]).toMatch(new RegExp(`height:\\s*calc\\(var\\(${TRACK_LENGTH_PROPERTY}\\) \\* 100svh\\);`));
  });
});
