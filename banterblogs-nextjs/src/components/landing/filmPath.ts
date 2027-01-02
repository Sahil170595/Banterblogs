import { ACTS, CAPTION_FADE, CAPTION_RISE, FILM_LENGTH, STILL_DISSOLVE, type Act, type ActId } from './acts';
import { screensAt, uAtScreens } from './pace';

// The page's scroll and the film's position u, both ways, and where a
// caption stands at any u. Pure math: the stylesheet draws the same caption
// curve from scroll (filmLayoutStyles.ts), so the film can take the words
// over at any position without a jump.

// NaN and anything before the start read as the start
const clampU = (u: number) => (u > 0 ? Math.min(u, FILM_LENGTH) : 0);

/** u for a page whose top sits at `rootTop` in the view, one screen being `screen` tall. */
export function uAtScroll(rootTop: number, screen: number): number {
  if (!(screen > 0)) return 0;
  return uAtScreens(-rootTop / screen);
}

/** The document scroll position that shows u; `pageTop` is where the page starts in the document. */
export function scrollForU(u: number, pageTop: number, screen: number): number {
  return pageTop + screensAt(clampU(u)) * screen;
}

/** The act on screen at u. */
export function actIndexAt(u: number): number {
  const at = clampU(u);
  // the last act that has started
  for (let index = ACTS.length - 1; index > 0; index--) {
    if (at >= ACTS[index].from) return index;
  }
  return 0;
}

/**
 * Where the reader is, in terms that outlast a change of layout: the act, and
 * how far past its composed frame. `past` is in units of u in the film layout and
 * in parts of the section's height outside it, so it is only good in `layout`.
 */
export interface Place {
  act: number;
  past: number;
  layout: 'film' | 'sections';
}

export function placeAtU(u: number): Place {
  const act = actIndexAt(u);
  return { act, past: clampU(u) - ACTS[act].rest, layout: 'film' };
}

/** u for a place; one from the other layout is its act's composed frame. */
export function uAtPlace({ act, past, layout }: Place): number {
  return clampU(ACTS[act].rest + (layout === 'film' ? past : 0));
}

export interface CaptionPose {
  opacity: number;
  /** distance below its place, in screens (negative: above) */
  shift: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
// below what a screen can show, so float dust never reaches a style (nor a -0)
const POSE_STEPS = 10_000;
const settle = (value: number) => Math.round(value * POSE_STEPS) / POSE_STEPS + 0;

/**
 * The acts whose words wait for the camera at the end of a long flight. Without a camera that is over two screens of
 * scroll with no word on the page, so there they come as soon as their own still is in.
 */
const WAITS_FOR_CAMERA: ReadonlySet<ActId> = new Set(['chimera', 'this-site']);

/** From where a caption stands fully shown, in u. The stylesheet has the same under data-film="none". */
const shownFrom = (act: Act, isFilmless: boolean): number =>
  isFilmless && WAITS_FOR_CAMERA.has(act.id) ? uAtScreens(screensAt(act.from) + STILL_DISSOLVE + CAPTION_FADE) : act.caption[0];

/** How a caption stands at u: rising in before its window, still in it, leaving upward after. `isFilmless`: no film will come. */
export function captionAt(act: Act, u: number, isFilmless = false): CaptionPose {
  const shown = shownFrom(act, isFilmless);
  const gone = act.caption[1];
  const starts = act === ACTS[0];
  const ends = act === ACTS[ACTS.length - 1];
  // the core's name sits inside the shadow, so it only fades
  const rise = act.captionSide === 'core' ? 0 : CAPTION_RISE;
  if (u < shown && !starts) {
    // by the scroll, as the stylesheet fades it: one that does not wait comes where the pace is not 1
    const travelled = clamp01(1 - (screensAt(shown) - screensAt(u)) / CAPTION_FADE);
    return { opacity: settle(travelled), shift: settle(Math.max(0, rise - travelled * CAPTION_FADE)) };
  }
  if (u > gone && !ends) {
    const left = clamp01((u - gone) / CAPTION_FADE);
    // stands while it fades, then goes the same distance it came
    return { opacity: settle(1 - left), shift: settle(-Math.max(0, rise - (1 - left) * CAPTION_FADE)) };
  }
  return { opacity: 1, shift: 0 };
}

/** A value read per frame or per scroll, without a React render. */
export interface Signal<T> {
  readonly value: T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

export function createSignal<T>(initial: T): Signal<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get value() {
      return value;
    },
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** the act on screen, for the rail; the stage measures it, once a frame at most */
export const currentAct = createSignal(0);
