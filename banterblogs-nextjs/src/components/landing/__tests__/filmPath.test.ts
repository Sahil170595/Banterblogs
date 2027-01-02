import { describe, expect, it } from 'vitest';
import { ACTS, CAPTION_FADE, CAPTION_RISE, FILM_LENGTH, STILL_DISSOLVE, actById, type Act } from '../acts';
import { LANDING_STYLESHEET } from '../landingStylesheet';
import { FILM_SCREENS, screensAt, uAtScreens } from '../pace';
import { actIndexAt, captionAt, createSignal, placeAtU, scrollForU, uAtPlace, uAtScroll } from '../filmPath';

// The pure mapping between the page's scroll, in screens, and the film's
// position u, and where a caption stands at any u.

const SCREEN = 900;

describe('scroll to u', () => {
  it('reads one screen of scroll as one unit of film, and more where the film goes slower', () => {
    expect(uAtScroll(0, SCREEN)).toBe(0);
    expect(uAtScroll(-SCREEN, SCREEN)).toBe(1);
    expect(uAtScroll(-4.45 * SCREEN, SCREEN)).toBeCloseTo(4.45, 10);
    expect(uAtScroll(-screensAt(9.8) * SCREEN, SCREEN)).toBeCloseTo(9.8, 10);
    expect(uAtScroll(-9.8 * SCREEN, SCREEN)).toBeLessThan(9.5);
  });

  it('never decreases as the page scrolls down, and holds at both ends', () => {
    let last = -1;
    for (let y = -SCREEN; y <= (FILM_SCREENS + 2) * SCREEN; y += 37) {
      const u = uAtScroll(-y, SCREEN);
      expect(u).toBeGreaterThanOrEqual(last);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(FILM_LENGTH);
      last = u;
    }
    expect(last).toBe(FILM_LENGTH);
  });

  it('reads a page that has no size yet as the top', () => {
    expect(uAtScroll(-500, 0)).toBe(0);
    expect(uAtScroll(Number.NaN, SCREEN)).toBe(0);
    expect(uAtScroll(-500, Number.NaN)).toBe(0);
  });

  it('is undone by its inverse, wherever the page sits in the document', () => {
    const PAGE_TOP = 120;
    for (let u = 0; u <= FILM_LENGTH; u += 0.31) {
      const y = scrollForU(u, PAGE_TOP, SCREEN);
      expect(uAtScroll(PAGE_TOP - y, SCREEN)).toBeCloseTo(u, 10);
    }
    expect(scrollForU(99, 0, SCREEN)).toBeCloseTo(FILM_SCREENS * SCREEN, 6);
    expect(scrollForU(-1, 0, SCREEN)).toBe(0);
  });
});

describe('the act at a position', () => {
  it('changes exactly on the boundaries and covers the whole film', () => {
    for (const [index, act] of ACTS.entries()) {
      expect(actIndexAt(act.from), act.id).toBe(index);
      expect(actIndexAt((act.from + act.to) / 2), act.id).toBe(index);
      expect(actIndexAt(act.to - 1e-6), act.id).toBe(index);
    }
    expect(actIndexAt(FILM_LENGTH)).toBe(ACTS.length - 1);
    expect(actIndexAt(Number.NaN)).toBe(0);
    expect(actIndexAt(-3)).toBe(0);
  });
});

describe('a place that outlasts a change of layout', () => {
  it('is the same position again in the film layout, wherever that is', () => {
    for (let u = 0; u <= FILM_LENGTH; u += 0.17) {
      const place = placeAtU(u);
      expect(place.act).toBe(actIndexAt(u));
      expect(uAtPlace(place)).toBeCloseTo(u, 10);
    }
  });

  it('is the act’s composed frame when it comes from the other layout, whose distances are not the film’s', () => {
    for (const [act, { rest }] of ACTS.entries()) expect(uAtPlace({ act, past: 0.4, layout: 'sections' })).toBe(rest);
  });
});

describe('a caption at a position', () => {
  const act = actById('echo');
  const [shown, gone] = act.caption;

  it('is absent, fades in, stands, and fades out', () => {
    expect(captionAt(act, shown - CAPTION_FADE).opacity).toBe(0);
    expect(captionAt(act, shown - CAPTION_FADE / 2).opacity).toBeCloseTo(0.5, 6);
    expect(captionAt(act, shown).opacity).toBe(1);
    expect(captionAt(act, act.rest)).toEqual({ opacity: 1, shift: 0 });
    expect(captionAt(act, gone).opacity).toBe(1);
    expect(captionAt(act, gone + CAPTION_FADE / 2).opacity).toBeCloseTo(0.5, 6);
    expect(captionAt(act, gone + CAPTION_FADE).opacity).toBe(0);
  });

  it('rises into place and leaves upward, by the same distance the stills version scrolls it', () => {
    expect(captionAt(act, shown - CAPTION_FADE).shift).toBeCloseTo(CAPTION_RISE, 6);
    expect(captionAt(act, shown - CAPTION_FADE + CAPTION_RISE).shift).toBeCloseTo(0, 6);
    expect(captionAt(act, gone + CAPTION_FADE).shift).toBeCloseTo(-CAPTION_RISE, 6);
    // never further, however far the film is
    expect(captionAt(act, 0).shift).toBeCloseTo(CAPTION_RISE, 6);
    expect(captionAt(act, FILM_LENGTH).shift).toBeCloseTo(-CAPTION_RISE, 6);
  });

  it('keeps the headline up at the top and the ways in up at the end', () => {
    expect(captionAt(ACTS[0], 0)).toEqual({ opacity: 1, shift: 0 });
    expect(captionAt(ACTS.at(-1)!, FILM_LENGTH)).toEqual({ opacity: 1, shift: 0 });
  });

  it('holds the core still: its name sits inside the shadow and must not slide out of it', () => {
    const core = actById('chimera');
    for (let u = core.from; u <= core.to; u += 0.02) expect(Math.abs(captionAt(core, u).shift)).toBe(0);
  });

  it.each([['with a film', false], ['without one', true]])('never shows two captions at once, %s', (_, isFilmless) => {
    for (let u = 0; u <= FILM_LENGTH; u += 0.01) {
      expect(ACTS.filter((candidate) => captionAt(candidate, u, isFilmless).opacity > 0).length, `u ${u.toFixed(2)}`).toBeLessThanOrEqual(1);
    }
  });
});

describe('a caption where no film will come', () => {
  const STEP = 0.01;
  /** the longest scroll without a word, in screens */
  const longestSilence = (isFilmless: boolean) => {
    let [longest, silence] = [0, 0];
    for (let screens = 0; screens <= FILM_SCREENS; screens += STEP) {
      const u = uAtScreens(screens);
      silence = ACTS.some((act) => captionAt(act, u, isFilmless).opacity > 0) ? 0 : silence + STEP;
      longest = Math.max(longest, silence);
    }
    return longest;
  };

  it('does not wait for a camera: there is never a whole screen of scroll without a word', () => {
    expect(longestSilence(false)).toBeGreaterThan(2);
    expect(longestSilence(true)).toBeLessThan(1);
  });

  it.each(['chimera', 'this-site'] as const)('comes in %s as soon as its still is in, by the scroll', (id) => {
    const act = actById(id);
    const isIn = screensAt(act.from) + STILL_DISSOLVE;
    const at = (screens: number) => captionAt(act, uAtScreens(screens), true);
    expect(at(isIn).opacity).toBe(0);
    // the pace is not 1 here: a fade by u would part from the stylesheet's
    expect(at(isIn + CAPTION_FADE / 4).opacity).toBeCloseTo(0.25, 3);
    expect(at(isIn + CAPTION_FADE / 2).opacity).toBeCloseTo(0.5, 3);
    for (let screens = isIn + CAPTION_FADE; screens <= screensAt(act.caption[0]); screens += 0.1) expect(at(screens)).toEqual({ opacity: 1, shift: 0 });
    // and leaves when it always does
    for (let u = act.caption[0]; u <= act.to; u += 0.01) expect(captionAt(act, u, true)).toEqual(captionAt(act, u));
  });

  it('is what it always is in every other act, in the stylesheet too', () => {
    const isEarlier = (act: Act) => captionAt(act, act.caption[0] - CAPTION_FADE, true).opacity > 0;
    const [first, ...rest] = ACTS;
    for (const act of [first, ...rest.filter((act) => !isEarlier(act))]) {
      for (let u = act.from - 1; u <= act.to + 1; u += 0.01) expect(captionAt(act, u, true), act.id).toEqual(captionAt(act, u));
    }
    const [, selector] = LANDING_STYLESHEET.match(/\[data-film="none"\]([^{]*)\{ --in:/)!;
    expect([...selector.matchAll(/\[data-act="([^"]+)"\]/g)].map(([, id]) => id)).toEqual(rest.filter(isEarlier).map(({ id }) => id));
  });
});

describe('the signal', () => {
  it('holds the latest value and tells its listeners about changes only', () => {
    const signal = createSignal(0);
    const heard: number[] = [];
    const stop = signal.subscribe(() => heard.push(signal.value));
    signal.set(2);
    signal.set(2);
    signal.set(3);
    stop();
    signal.set(4);
    expect(heard).toEqual([2, 3]);
    expect(signal.value).toBe(4);
  });
});
