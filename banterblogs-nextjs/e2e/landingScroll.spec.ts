import { expect, test } from '@playwright/test';

// The landing scrolls where the live scene runs: the hero becomes a scroll
// track whose stage sticks to the top while the camera tours the nine
// systems (scrollPath.ts, scrollTour.test.tsx). Where the poster shows
// (reduced motion here; touch, weak devices, no WebGL, and CI's GPU-less
// browser), there is no track: the page is the one-screen stage, then the
// short close into the site.

const DESTINATIONS = ['/reports', '/papers', '/platform', '/projects', '/work'];
// scrollHeight is a whole number of pixels; the boxes are not
const SUBPIXEL = 1;

test('under reduced motion the landing is one screen, then the close into the site', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('[data-scene-poster]')).toBeAttached();
  await expect(page.locator('[data-scroll-track]')).toHaveCount(0);

  const layout = await page.evaluate(() => {
    const track = document.querySelector('[data-landing-track]')!.getBoundingClientRect();
    const stage = document.querySelector('[data-landing-stage]')!.getBoundingClientRect();
    const close = document.querySelector('section[aria-labelledby="landing-close-heading"]')!.getBoundingClientRect();
    return { track: track.height, stage: stage.height, closeTop: close.top, closeHeight: close.height, page: document.documentElement.scrollHeight };
  });
  expect(layout.track).toBe(layout.stage);
  expect(layout.closeTop).toBe(layout.stage);
  // nothing after the close: the landing has no footer
  expect(Math.abs(layout.page - (layout.stage + layout.closeHeight))).toBeLessThanOrEqual(SUBPIXEL);

  const close = page.getByRole('region', { name: 'The work behind the atlas' });
  await close.scrollIntoViewIfNeeded();
  await expect(close.getByRole('heading', { level: 2 })).toBeVisible();
  const links = await close.getByRole('link').evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href')));
  expect(links).toEqual(DESTINATIONS);
});
