import { expect, test, type Locator, type Page } from '@playwright/test';
import { ACTS, FILM_LENGTH } from '../src/components/landing/acts';
import { uAtScreens } from '../src/components/landing/pace';
import { SHOWN, scrollToU, scrollTop, scrolled, settle, shownActs, withoutTimelines } from './landing';

// Words of the landing that are looked up, by find in page or a screen reader,
// in the film layout: they stand still there over acts as long as the film's,
// so the page has to scroll to where they are up. None of it needs the film
// itself.

const headingOf = (page: Page, id: string) => page.locator(`[data-act-text="${id}"] :is(h1, h2)`);
/** Looks words up the way the browser and screen readers do: they scroll to the text, and focus nothing. */
const LOOK_UPS = {
  'a scroll to them': (words: Locator) => words.evaluate((el) => el.scrollIntoView({ behavior: 'instant' })),
  'a scroll that centres it': (words: Locator) => words.evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' })),
  'find in page': (words: Locator) =>
    words.evaluate((el) => {
      const finder = window as Window & { find?: (text: string, matchCase: boolean, backwards: boolean) => boolean };
      const text = el.lastElementChild?.textContent || el.textContent!;
      // from the end of the page that is nearer the words
      const behind = window.scrollY > 0;
      window.getSelection()!.removeAllRanges();
      for (let tries = 0; tries < 9; tries++) {
        if (!finder.find!(text.trim(), true, behind)) throw new Error(`not found: ${text}`);
        if (el.contains(window.getSelection()!.anchorNode)) return;
      }
      throw new Error(`found only elsewhere: ${text}`);
    }),
};

const LOOK_UP_WINDOWS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 640 },
  // a 1080p laptop at 150 %, under the browser's bars
  { width: 1280, height: 585 },
  // a monitor that stands upright, where all of the words are far down
  { width: 1080, height: 1800 },
];

/** where a look-up ended, unless these words are on screen, whole, and their act's alone */
async function missedBy(page: Page, id: string, words: Locator): Promise<string | null> {
  const shown = await shownActs(page);
  const inView = await words.evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight;
  });
  if (shown.length === 1 && shown[0].id === id && shown[0].opacity >= SHOWN && inView) return null;
  const u = uAtScreens((await scrollTop(page)) / page.viewportSize()!.height);
  return `landed at ${u.toFixed(2)} on ${shown.map((one) => `${one.id} ${one.opacity.toFixed(2)}`).join(', ') || 'nothing'}`;
}

for (const timelines of [true, false]) {
  test.describe(`words that are looked up, ${timelines ? 'with' : 'without'} scroll timelines`, () => {
    for (const viewport of LOOK_UP_WINDOWS) {
      for (const [how, lookUp] of Object.entries(LOOK_UPS)) {
        test(`come on screen, whole, by ${how}, ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
          test.skip(testInfo.project.name !== 'desktop', 'the film layout');
          test.slow();
          if (!timelines) await withoutTimelines(page);
          const missed: string[] = [];
          await page.setViewportSize(viewport);
          await page.goto('/', { waitUntil: 'networkidle' });
          expect(await page.locator('[data-landing]').evaluate((root) => root.hasAttribute('data-words'))).toBe(!timelines);
          for (const from of [0, FILM_LENGTH]) {
            for (const { id } of ACTS) {
              await scrollToU(page, from);
              await settle(page);
              await lookUp(headingOf(page, id));
              await scrolled(page);
              const miss = await missedBy(page, id, headingOf(page, id));
              if (miss) missed.push(`${id} from ${from} ${miss}`);
            }
          }
          expect(missed).toEqual([]);
        });
      }
    }
  });
}

for (const viewport of LOOK_UP_WINDOWS) {
  test(`brings the smaller lines of every act up as well, ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the film layout');
    test.slow();
    await page.setViewportSize(viewport);
    await page.goto('/', { waitUntil: 'networkidle' });
    const missed: string[] = [];
    for (const { id } of ACTS) {
      const lines = await page.locator(`[data-act-text="${id}"] :is(p:not(.sr-only, [aria-hidden]), a)`).all();
      expect(lines.length, id).toBeGreaterThan(1);
      for (const line of lines) {
        // from the start each time: a line that is up already stands still, and would be scrolled past
        await scrollToU(page, 0);
        await settle(page);
        await LOOK_UPS['a scroll to them'](line);
        await scrolled(page);
        const miss = await missedBy(page, id, line);
        if (miss) missed.push(`${id}, ${await line.textContent()}: ${miss}`);
      }
    }
    expect(missed).toEqual([]);
  });
}

test('keeps the first screen up when any of its own words are looked up', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the film layout');
  test.slow();
  await page.goto('/', { waitUntil: 'networkidle' });
  const words = await page.locator('[data-act-text="open"] :is(h1, p, a)').all();
  expect(words.length).toBeGreaterThan(3);
  const lost: string[] = [];
  // on it, while it is about to go, and from another act
  for (const from of [0, 0.2, 3.5]) {
    for (const one of words) {
      await scrollToU(page, from);
      await settle(page);
      await LOOK_UPS['find in page'](one);
      await scrolled(page);
      const shown = await shownActs(page);
      if (shown.length !== 1 || shown[0].id !== 'open' || shown[0].opacity < SHOWN) lost.push(`${await one.textContent()} from ${from}: ${shown.map(({ id, opacity }) => `${id} ${opacity.toFixed(2)}`).join(', ') || 'nothing'}`);
    }
  }
  expect(lost).toEqual([]);
});
