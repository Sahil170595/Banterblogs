import type { Page } from '@playwright/test';
import { FILM_LAYOUT_QUERY } from '../src/components/landing/filmGate';
import { screensAt } from '../src/components/landing/pace';

// What the landing specs share: where the page is, what it shows, and what
// its layout has moved.

/** the last act's heading, and where its links lead on this site */
export const ARCHIVE_HEADING = 'The research is written down.';
export const DESTINATIONS = ['/reports', '/papers', '/platform', '/projects', '/work'];
/** the reader's own choice of a larger type (AccessibilityPanel.tsx) */
export const READER_FONT_SIZE_KEY = 'chimeraforge:reader-font-size';
/** scrollHeight is a whole number of pixels; the boxes are not */
export const SUBPIXEL = 1;
/** opacity a caption counts as shown from, and gone below */
export const SHOWN = 0.99;
export const GONE = 0.01;
const SCROLL_STEP_PX = 180;
/** frames and not time, which passes without any on a busy machine; Chrome's glide has set off well before */
const STILL_FRAMES = 20;
/** what the sheet asks the browser, in both directions: if it has them, and if not */
const TIMELINE_QUERY = '(animation-timeline: scroll())';
/**
 * For a route that changes what the server sends. `next start` closes a connection that has been idle for five seconds,
 * and a request that goes out on it at that moment is reset; the next one gets a connection of its own.
 */
export const PAST_A_RESET = { maxRetries: 3 } as const;

export const scrollToU = (page: Page, u: number) => page.evaluate((screens) => window.scrollTo({ top: screens * window.innerHeight, behavior: 'instant' }), screensAt(u));
export const scrollTop = (page: Page) => page.evaluate(() => window.scrollY);
/**
 * The text size set in the browser itself: `rem` in a media query follows only that, not a size set in the page.
 * Before the page is opened.
 */
export async function setBrowserFontSize(page: Page, standard: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  await session.send('Page.setFontSizes', { fontSizes: { standard } });
}
/** two frames: one for the page's own measuring, one for what it writes */
export const settle = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

/** the acts whose words show at all, with how far */
export const shownActs = (page: Page) =>
  page.evaluate(
    (gone) =>
      [...document.querySelectorAll<HTMLElement>('[data-act-text]')]
        .map((text) => ({ id: text.dataset.actText, opacity: Number(getComputedStyle(text).opacity), top: text.getBoundingClientRect().top }))
        .filter(({ opacity, top }) => opacity > gone && Math.abs(top) < window.innerHeight),
    GONE,
  );

/** the act the page is on: the one that has started in the film layout, the one across the middle of the view outside it */
export const actInView = (page: Page) =>
  page.evaluate((query) => {
    const line = window.matchMedia(query).matches ? 1 : window.innerHeight / 2;
    return [...document.querySelectorAll<HTMLElement>('[data-act]')].findLast((act) => act.getBoundingClientRect().top <= line)?.id;
  }, FILM_LAYOUT_QUERY);

/** Waits for a scroll that the page or the browser glides to its end, if one comes: it can take a few frames to set off. */
export const scrolled = (page: Page) =>
  page.evaluate(
    (still) =>
      new Promise<void>((resolve) => {
        let top = window.scrollY;
        let stood = 0;
        const look = () => {
          stood = window.scrollY === top ? stood + 1 : 0;
          top = window.scrollY;
          if (stood < still) requestAnimationFrame(look);
          else resolve();
        };
        requestAnimationFrame(look);
      }),
    STILL_FRAMES,
  );

/** adds up every layout shift from the first paint on; read it with `shiftSoFar` */
export const recordShift = (page: Page) =>
  page.addInitScript(() => {
    const total = window as Window & { layoutShift?: number };
    total.layoutShift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) total.layoutShift! += (entry as PerformanceEntry & { value: number }).value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
export const shiftSoFar = (page: Page) => page.evaluate(() => (window as Window & { layoutShift?: number }).layoutShift);

/** scrolls the whole page past, a frame at a time */
export const scrollThrough = (page: Page) =>
  page.evaluate(async (step) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let top = 0; top < document.documentElement.scrollHeight; top += step) {
      window.scrollTo({ top, behavior: 'instant' });
      await frame();
    }
    await frame();
  }, SCROLL_STEP_PX);

/** Makes this browser one without scroll timelines (Firefox today); call it before the page is opened. */
export async function withoutTimelines(page: Page): Promise<void> {
  await page.route(
    ({ pathname }) => pathname === '/',
    async (route) => {
      const response = await route.fetch(PAST_A_RESET);
      const html = await response.text();
      // the sheet is in the page, and again in the data React hydrates from, which counts its characters
      await route.fulfill({ response, body: html.replaceAll(TIMELINE_QUERY, TIMELINE_QUERY.replace('timeline', 'timelinX')) });
    },
  );
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...query: string[]) => boolean;
    CSS.supports = (...query: string[]) => !query.join(':').includes('animation-timeline') && supports(...query);
  });
}
