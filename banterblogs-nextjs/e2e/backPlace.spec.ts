import { expect, test, type Page } from '@playwright/test';
import { LONG_REPORT, REPORT_BLOCKS, blockTop, clickInPlace, leaveToPapers, settled, showsPage, topBlock } from './history';

// R6 bug 2. Back restored the scroll position as a number into a page
// rendered afresh with its off-screen blocks skipped at estimated heights,
// so other content sat there: the /reports archive 75px off, TR142 2,125px
// off (Chromium, 1440). The block that topped the view now goes back to its
// offset (components/motion/scrollAnchor.ts).

// the same content at the same place after Back
const PLACE_TOLERANCE_PX = 8;
// a block drawn again at the same size
const HEIGHT_TOLERANCE_PX = 1;
// far enough down that the blocks above were skipped when the page opened
const ARCHIVE_DEPTH_PX = 6000;
const REPORT_DEPTH_PX = 12000;
const WHEEL_STEP_PX = 500;
const WHEEL_PAUSE_MS = 50;
const WHEEL_STEPS_MAX = 200;
const ARCHIVE_BLOCKS = '.archive-card-slot, main h2';
const PICKED_ATTR = 'data-e2e-picked';

// scrolls as a reader does, so the blocks passed render on the way
async function wheelTo(page: Page, depth: number) {
  for (let step = 0; step < WHEEL_STEPS_MAX && (await page.evaluate(() => window.scrollY)) < depth; step++) {
    await page.mouse.wheel(0, WHEEL_STEP_PX);
    await page.waitForTimeout(WHEEL_PAUSE_MS);
  }
  await settled(() => page.evaluate(() => window.scrollY));
}

type RestoreWatch = { __heightsAtRestore?: number[] };

// Keeps the heights of the blocks above block `index` as the restore measured
// them: read in the microtask after it marks the blocks it renders for real.
const watchRestore = (page: Page, selector: string, index: number) =>
  page.evaluate(
    ([blocks, n]) => {
      const seen = window as Window & RestoreWatch;
      delete seen.__heightsAtRestore;
      const observer = new MutationObserver((records) => {
        const restored = records.some(({ target }) => target instanceof HTMLElement && target.matches(blocks) && target.style.contentVisibility === 'visible');
        if (!restored) return;
        observer.disconnect();
        seen.__heightsAtRestore = [...document.querySelectorAll(blocks)].slice(0, n).map((el) => el.getBoundingClientRect().height);
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'], subtree: true });
    },
    [selector, index] as const,
  );

/** the blocks above block `index` whose height is no longer what the restore measured */
const drawnSinceRestore = (page: Page, selector: string, index: number) =>
  page.evaluate(
    ([blocks, n, tolerance]) => {
      const then = (window as Window & RestoreWatch).__heightsAtRestore;
      if (!then) return ['the restore rendered no block'];
      return [...document.querySelectorAll(blocks)]
        .slice(0, n)
        .map((el, i) => ({ i, now: el.getBoundingClientRect().height }))
        .filter(({ i, now }) => Math.abs(now - then[i]) > tolerance)
        .map(({ i, now }) => `block ${i} from ${then[i]} to ${now}`);
    },
    [selector, index, HEIGHT_TOLERANCE_PX] as const,
  );

test.use({ reducedMotion: 'no-preference' });

test('Back puts the archive card that topped the view back where it was', async ({ page }) => {
  await page.goto('/reports', { waitUntil: 'networkidle' });
  const archive = (await page.locator('main h1').textContent()) ?? '';
  await wheelTo(page, ARCHIVE_DEPTH_PX);
  const before = await topBlock(page, ARCHIVE_BLOCKS);
  const card = await page.evaluate((pickedAttr) => {
    const inView = [...document.querySelectorAll('main a[href^="/reports/"]')].find((link) => {
      const box = link.getBoundingClientRect();
      return box.top > 120 && box.bottom < window.innerHeight - 40;
    });
    // the same report can be linked higher up (start-here strip, key findings),
    // so mark the link found in view instead of looking it up again by href
    inView?.setAttribute(pickedAttr, '');
    return inView?.getAttribute('href') ?? null;
  }, PICKED_ATTR);
  expect(card, 'a report card in view').not.toBeNull();
  await clickInPlace(page, page.locator(`main a[${PICKED_ATTR}]`));
  await page.waitForURL(`**${card}`);
  await watchRestore(page, ARCHIVE_BLOCKS, before.index);
  await page.goBack();
  await page.waitForURL('**/reports');
  // the URL changes at the popstate; the archive is on screen a render later
  await showsPage(page, archive);
  const after = await blockTop(page, ARCHIVE_BLOCKS, before.index);
  expect(Math.abs(after - before.top), `block ${before.index} from ${before.top} to ${after}`).toBeLessThanOrEqual(PLACE_TOLERANCE_PX);
  expect(await drawnSinceRestore(page, ARCHIVE_BLOCKS, before.index), 'blocks above the view drawn after the restore').toEqual([]);
});

test('Back puts the report block that topped the view back where it was', async ({ page, isMobile }) => {
  await page.goto(LONG_REPORT, { waitUntil: 'networkidle' });
  const title = (await page.locator('main h1').textContent()) ?? '';
  await wheelTo(page, REPORT_DEPTH_PX);
  const before = await topBlock(page, REPORT_BLOCKS);
  await leaveToPapers(page, isMobile);
  await watchRestore(page, REPORT_BLOCKS, before.index);
  await page.goBack();
  await page.waitForURL(`**${LONG_REPORT}`);
  // the URL changes at the popstate; the report is on screen a render later
  await showsPage(page, title);
  const after = await blockTop(page, REPORT_BLOCKS, before.index);
  expect(Math.abs(after - before.top), `block ${before.index} from ${before.top} to ${after}`).toBeLessThanOrEqual(PLACE_TOLERANCE_PX);
  // The restore left the browser nothing to draw above the view. A block it
  // drew there afterwards, at another height than its estimate, moved the
  // view unless scroll anchoring made up for it, which under load it did not
  // (Chromium draws 1.5 views out; the restore drew 1): 53.5px off, 1 run in 30.
  expect(await drawnSinceRestore(page, REPORT_BLOCKS, before.index), 'blocks above the view drawn after the restore').toEqual([]);
});
