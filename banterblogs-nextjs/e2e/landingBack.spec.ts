import { expect, test } from '@playwright/test';
import { actById } from '../src/components/landing/acts';
import { film, goTo, pointAtPlate, serveFakeFilm } from './fakeFilm';

// Back to a landing that the browser has put away as it was left. A click is a
// client navigation as a rule, and Back renders the landing afresh; but Next
// hands it to the browser when the next page's data cannot be fetched (after a
// new deployment, on a bad line), and then the page is frozen as the click
// left it: on the way to a plate, without its words. The film is a fake
// (fakeFilm.ts).

// Playwright turns the back/forward cache off, and the headless shell it runs by default has none: this is the full browser
test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

// a frame or two after the page is shown; left alone, the click's own limit is ten seconds
const AT_ONCE_MS = 1000;

test('brings the words back at once, and a film that runs, after a click on a plate', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'the film needs a fine pointer and a wide window');
  await serveFakeFilm(page);
  await page.route((url) => url.searchParams.has('_rsc'), (route) => route.abort());
  await page.addInitScript(() => {
    window.addEventListener('pageshow', ({ persisted }) => void (document.documentElement.dataset.persisted = String(persisted)));
  });
  await page.goto('/', { waitUntil: 'load' });
  await film.live(page);
  await goTo(page, actById('this-site').rest);
  const { href, click } = await pointAtPlate(page);
  await click();
  await page.waitForURL(`**${href}`, { waitUntil: 'load' });
  await page.goBack({ waitUntil: 'commit' });

  await expect(page.locator('html'), 'the page was loaded again, not brought back').toHaveAttribute('data-persisted', 'true');
  await expect(page.locator('[data-landing]')).not.toHaveAttribute('data-flying', { timeout: AT_ONCE_MS });
  await expect(page.locator('[data-landing]')).toHaveAttribute('data-film', 'live');
  await expect(page.locator('[data-nav-recede]')).toHaveCount(0);
  await expect(page.locator('[data-act-text="this-site"]').locator('..')).toHaveCSS('opacity', '1');
  // it moves again, and the camera is back from the plate
  await goTo(page, actById('gateway').rest);
  expect((await film.read(page)).told).toContainEqual(['flyAt', null]);
});
