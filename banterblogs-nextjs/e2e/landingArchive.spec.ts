import { expect, test } from '@playwright/test';
import { NAV_RECEDE_ATTRIBUTE } from '../src/components/motion/navRecede';
import { ACTS, FILM_LENGTH } from '../src/components/landing/acts';
import { ARCHIVE_HEADING, DESTINATIONS, READER_FONT_SIZE_KEY, scrollToU, settle } from './landing';

// The landing's last act, the ways into the site, is the one with the most to
// fit: on touch screens, in the smallest windows the film layout takes, and in
// larger type. Every act before it is held to the same room.

const TOUCH_TARGET_PX = 44;

test.describe('the archive', () => {
  for (const [width, height] of [
    [820, 1180],
    [768, 1024],
    [720, 450],
  ]) {
    test(`keeps its ways in apart, and the main one a button, at ${width}x${height}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'phone', 'touch');
      await page.setViewportSize({ width, height });
      await page.goto('/', { waitUntil: 'networkidle' });
      const [main, ...others] = await page.locator('[data-act-text="this-site"] .act-ways a').evaluateAll((links) =>
        links.map((link) => {
          const { left, right, top, bottom } = link.getBoundingClientRect();
          return { left, right, top, bottom, filled: getComputedStyle(link).backgroundColor !== 'rgba(0, 0, 0, 0)' };
        }),
      );
      expect(main.filled).toBe(true);
      expect(main.bottom - main.top).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
      // the other four, and the site's source under them
      expect(others).toHaveLength(DESTINATIONS.length);
      const boxes = [main, ...others];
      for (const [index, box] of others.entries()) {
        expect(box.filled).toBe(false);
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
        expect(box.top).toBeGreaterThanOrEqual(main.bottom);
        const covered = boxes.filter((other) => other !== box && other.left < box.right && box.left < other.right && other.top < box.bottom && box.top < other.bottom);
        expect(covered, `link ${index + 1}`).toEqual([]);
      }
    });
  }

  test('keeps the dark behind its ways in as it is while the line over them recedes from a followed one', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the words scroll');
    // the still alone: a clip over it is never the same twice
    await page.route(/\.(mp4|webm)$/, (route) => route.abort());
    await page.goto('/', { waitUntil: 'networkidle' });
    await scrollToU(page, FILM_LENGTH);
    await settle(page);
    const line = page.locator('.act-archive > p');
    const ways = page.locator('.act-ways');
    await expect(page.locator('[data-still="this-site"] .act-frame')).toHaveCSS('opacity', '1');
    const before = await ways.screenshot();
    await line.evaluate((el, attribute) => el.setAttribute(attribute, ''), NAV_RECEDE_ATTRIBUTE);
    await expect.poll(() => line.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(0.5);
    await line.evaluate((el) => Promise.all(el.getAnimations().map(({ finished }) => finished)));
    expect((await ways.screenshot()).equals(before)).toBe(true);
  });

  // the smallest windows the film layout takes, 150% zoom of a laptop's, and the reader's own larger type
  for (const font of ['medium', 'large']) {
    test(`stands whole under the header at rest, ${font} type`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'the film layout');
      test.slow();
      await page.addInitScript(([key, size]) => window.localStorage.setItem(key, size), [READER_FONT_SIZE_KEY, font]);
      const cut: string[] = [];
      await page.goto('/', { waitUntil: 'networkidle' });
      for (const [width, height] of [
        [768, 520],
        [900, 520],
        [1024, 520],
        [1280, 540],
        [960, 600],
        [1024, 600],
        [1024, 640],
        [1280, 720],
        [1366, 768],
        [768, 1024],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        await settle(page);
        for (const { id, rest } of ACTS) {
          await scrollToU(page, rest);
          await settle(page);
          const { top, bottom, header } = await page.evaluate((act) => {
            const boxes = [...document.querySelectorAll(`[data-act-text="${act}"] :is(h1, h2, p, li, a)`)]
              // the core's name has no place of its own until the film gives it one
              .filter((el) => !el.closest('[aria-hidden="true"]'))
              .map((el) => el.getBoundingClientRect())
              .filter((box) => box.width > 1 && box.height > 1);
            return { top: Math.min(...boxes.map((box) => box.top)), bottom: Math.max(...boxes.map((box) => box.bottom)), header: document.querySelector('header')!.getBoundingClientRect().bottom };
          }, id);
          if (top < header || bottom > height) cut.push(`${id} at ${width}x${height}: ${Math.round(top)} to ${Math.round(bottom)}, header to ${Math.round(header)}`);
        }
      }
      expect(cut).toEqual([]);
    });
  }

  test('can be scrolled through where the type is too large to fit', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the film layout');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'networkidle' });
    // a browser's own setting, well past the site's largest
    await page.evaluate(() => void (document.documentElement.style.fontSize = '30px'));
    await settle(page);
    const heading = page.getByRole('heading', { name: ARCHIVE_HEADING });
    await heading.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await settle(page);
    const header = await page.locator('header').evaluate((el) => el.getBoundingClientRect().bottom);
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(header);
    await expect(page.locator('[data-act-text="this-site"]')).toHaveCSS('opacity', '1');
    await scrollToU(page, FILM_LENGTH);
    await settle(page);
    await expect(page.locator('[data-act-text="this-site"] nav').getByRole('link', { name: 'Work' })).toBeInViewport({ ratio: 1 });
  });
});
