import { expect, test } from '@playwright/test';
import { ACTS } from '../src/components/landing/acts';
import { scrollToU, setBrowserFontSize, settle } from './landing';

// The landing as its reader has set it up: larger text in the browser, the
// system's own colours, and on paper.

/** twice the browser's default */
const DOUBLE_TEXT_PX = 32;
/** the words of twelve acts, without the screens they are scrolled through */
const MOST_SHEETS = 5;
/** what Chrome lays a page out on for A4, inside its usual margins */
const A4_SHEET = { width: 718, height: 1046 };
const CANVAS = 'rgb(255, 255, 255)';
const INK = 'rgb(0, 0, 0)';

test("keeps the menu in view on a phone at twice the text size, with the site's name still read out", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'a phone');
  await setBrowserFontSize(page, DOUBLE_TEXT_PX);
  await page.goto('/', { waitUntil: 'networkidle' });
  const { width } = page.viewportSize()!;
  const menu = (await page.getByRole('button', { name: 'Toggle navigation' }).boundingBox())!;
  expect(menu.x + menu.width).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  await expect(page.locator('header').getByRole('link', { name: 'Chimeraforge' })).toHaveCount(1);
});

test("shows the header and the icons in the reader's own light colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'networkidle' });
  const { shade, icons } = await page.evaluate(() => {
    const strip = document.querySelector('.landing-header-shade')!;
    return {
      shade: { color: getComputedStyle(strip).backgroundColor, covers: strip.getBoundingClientRect().bottom >= document.querySelector('header')!.getBoundingClientRect().bottom },
      icons: [...new Set([...document.querySelectorAll('.act-copy svg')].map((icon) => getComputedStyle(icon).backgroundColor))],
    };
  });
  expect(shade).toEqual({ color: CANVAS, covers: true });
  expect(icons).toEqual([CANVAS]);
});

test("draws the rail in the reader's own dark colours, and marks the act on screen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'a phone has no rail');
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
  await page.goto('/', { waitUntil: 'networkidle' });
  const ticks = await page.locator('.act-rail-tick').evaluateAll((all) => {
    /** a system colour as this theme has it */
    const themed = (color: string) => {
      const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: `forced-color-adjust: none; color: ${color}` }));
      const { color: value } = getComputedStyle(probe);
      probe.remove();
      return value;
    };
    const named = new Map(['CanvasText', 'Highlight'].map((name) => [themed(name), name]));
    return all.map((tick) => named.get(getComputedStyle(tick).backgroundColor));
  });
  expect(ticks).toEqual(ACTS.map((_, index) => (index === 0 ? 'Highlight' : 'CanvasText')));
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`prints every act's words once, from wherever the page stands, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/', { waitUntil: 'networkidle' });
    await scrollToU(page, ACTS[ACTS.length - 2].rest);
    await settle(page);
    const sheets = (await page.pdf({ format: 'A4' })).toString('latin1').match(/\/Type\s*\/Page\b/g)!;
    expect(sheets.length).toBeLessThanOrEqual(MOST_SHEETS);

    await page.emulateMedia({ media: 'print', reducedMotion });
    const { pinned, acts } = await page.evaluate(() => ({
      // a browser prints what is pinned to the view again on every sheet
      pinned: [...document.querySelectorAll('header, .landing, .landing *')]
        .filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position) && el.getClientRects().length > 0)
        .map((el) => el.className),
      acts: [...document.querySelectorAll('[data-act]')].map((act) => {
        const text = act.querySelector<HTMLElement>('[data-act-text]')!;
        const heading = act.querySelector('h1, h2')!;
        const { opacity, visibility } = getComputedStyle(text);
        return { id: act.id, seen: opacity === '1' && visibility === 'visible' && heading.getBoundingClientRect().height > 0, ink: getComputedStyle(heading).color };
      }),
    }));
    expect(pinned).toEqual([]);
    expect(acts).toEqual(ACTS.map(({ id }) => ({ id, seen: true, ink: INK })));
  });
}

test('prints all nine names of the roll call: paper is upright, but has no still to name some of them', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.setViewportSize(A4_SHEET);
  await page.emulateMedia({ media: 'print' });
  const names = await page.locator('[data-roll]').evaluateAll((items) =>
    items.filter((item) => item.scrollWidth <= item.clientWidth && getComputedStyle(item).clipPath === 'none').map((item) => item.getAttribute('data-roll')),
  );
  expect(names.sort()).toEqual(ACTS.flatMap(({ system }) => system ?? []).sort());
});
