import { expect, test, type Page } from '@playwright/test';
import { ACTS, FILM_LENGTH, actById } from '../src/components/landing/acts';
import { screensAt } from '../src/components/landing/pace';
import { FAKE_LABELS, film, goTo, serveFakeFilm } from './fakeFilm';
import { SHOWN, SUBPIXEL, actInView, recordShift, scrollTop, scrolled, settle, shiftSoFar, shownActs } from './landing';

// The landing with its film live, on the page and stylesheet that ship: what
// is on top of what, where the words and the roll call's names stand, and
// that nothing moves as the film comes, goes and is lost. The film is a fake
// (fakeFilm.ts), so this runs without a GPU.

// how far its machines are in: none, so every act goes back to its still
const NOTHING_IN = -1;
/** a fake film comes to rest within a few pixels of a thousand */
const NEAR = 2;
/** side by side, the second with twice as many pixels to the same size; where it begins, in px */
const SECOND_SCREEN_AT = 1600;
const TWO_SCREENS = `--screen-info={${SECOND_SCREEN_AT}x1000}{${SECOND_SCREEN_AT},0 1600x1000 devicePixelRatio=2}`;

const stage = (page: Page) => page.locator('.landing-stage');
const heading = (page: Page, act: string) => page.locator(`[data-act-text="${act}"] :is(h1, h2)`);

async function openLive(page: Page, u = 0) {
  await serveFakeFilm(page);
  await recordShift(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await film.live(page);
  await goTo(page, u);
}

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'the film needs a fine pointer and a wide window');
});

test('shows the film over the stills, and under the words', async ({ page }) => {
  await openLive(page);
  await expect(stage(page)).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-still="open"]')).toHaveCSS('visibility', 'hidden');
  for (const { id, rest } of ACTS) {
    await goTo(page, rest);
    expect((await shownActs(page)).map((shown) => shown.id), id).toEqual([id]);
    // what a click on the middle of each link would hit
    const missed = await page.locator(`[data-act-text="${id}"] a`).evaluateAll((links) =>
      links
        .filter((link) => {
          const { x, y, width, height } = link.getBoundingClientRect();
          return !link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        })
        .map((link) => link.textContent),
    );
    expect(missed, id).toEqual([]);
  }
});

test('lets no click through to words that have faded', async ({ page }) => {
  const { caption } = actById('echo');
  // almost gone, and still standing where they stood
  await openLive(page, caption[1] + 0.08);
  const link = page.locator('[data-act-text="echo"] a');
  const { opacity, hit } = await link.evaluate((anchor) => {
    const { x, y, width, height } = anchor.getBoundingClientRect();
    return {
      opacity: Number(getComputedStyle(anchor.closest('[data-act-text]')!).opacity),
      hit: anchor.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
    };
  });
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(0.5);
  expect(hit).toBe(false);
});

test('keeps the still and the words of the act the keyboard is in, while the film waits on the way there', async ({ page }) => {
  await openLive(page);
  await film.reaches(page, actById('banterpacks').to);
  await film.live(page);
  const link = page.locator('[data-act-text="echo"]').getByRole('link');
  await page.locator('[data-act-text="chimeraforge"] a').last().focus();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await scrolled(page);
  // the machines on the way come in one by one
  for (const act of ['banterpacks', 'banterhearts', 'jarvis-console'] as const) {
    await film.reaches(page, actById(act).to);
    await settle(page);
    await expect(page.locator('[data-landing]'), act).toHaveAttribute('data-film', 'loading');
    await expect(page.locator('[data-still="echo"]'), act).toHaveCSS('visibility', 'visible');
    await expect.poll(async () => (await shownActs(page)).map(({ id }) => id), { message: act }).toEqual(['echo']);
    await expect(link, act).toBeInViewport({ ratio: 1 });
  }
  await film.reaches(page, FILM_LENGTH);
  await film.live(page);
  expect((await shownActs(page)).map(({ id }) => id)).toEqual(['echo']);
});

test('brings words up from below their place and sends them off above it', async ({ page }) => {
  const { caption } = actById('echo');
  await openLive(page, caption[0] - 0.08);
  const top = () => page.locator('[data-act-text="echo"]').evaluate((text) => text.getBoundingClientRect().top);
  expect(await top()).toBeGreaterThan(SUBPIXEL);
  await goTo(page, (caption[0] + caption[1]) / 2);
  expect(Math.abs(await top())).toBeLessThanOrEqual(SUBPIXEL);
  await goTo(page, caption[1] + 0.08);
  expect(await top()).toBeLessThan(-SUBPIXEL);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 640 },
  { width: 800, height: 1100 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('stands each name of the roll call on its own machine, to be clicked there', async ({ page }) => {
      await openLive(page, actById('gateway').rest);
      const names = await page.locator('[data-roll]').evaluateAll((items) =>
        items.map((item) => {
          const link = item.querySelector('a')!;
          const { x, y, width, height } = link.getBoundingClientRect();
          const centre = { x: x + width / 2, y: y + height / 2 };
          return { id: (item as HTMLElement).dataset.roll, ...centre, opacity: Number(getComputedStyle(link).opacity), hit: link.contains(document.elementFromPoint(centre.x, centre.y)) };
        }),
      );
      expect(names).toHaveLength(FAKE_LABELS.length);
      for (const { id, x, y } of FAKE_LABELS) {
        const name = names.find((one) => one.id === id)!;
        expect(Math.abs(name.x - x * viewport.width), `${id} across`).toBeLessThanOrEqual(NEAR);
        expect(Math.abs(name.y - y * viewport.height), `${id} down`).toBeLessThanOrEqual(NEAR);
        expect(name.opacity, id).toBe(1);
        expect(name.hit, id).toBe(true);
      }
    });

    test('moves nothing as the film comes, hands back, returns and is lost, in any act', async ({ page }) => {
      test.slow();
      await openLive(page);
      const read = async () => ({ top: await scrollTop(page), height: await page.evaluate(() => document.documentElement.scrollHeight) });
      const places = [0, 2.05, actById('jarvis-console').rest, actById('chimera').rest, actById('gateway').rest, FILM_LENGTH];
      for (const u of places) {
        await goTo(page, u);
        const act = (await actInView(page))!;
        const words = async () => ({ ...(await read()), heading: Math.round((await heading(page, act).boundingBox())!.y), shown: (await shownActs(page)).map(({ id }) => id) });
        const live = await words();
        const before = await shiftSoFar(page);
        await film.reaches(page, NOTHING_IN);
        await expect(page.locator('[data-landing]')).toHaveAttribute('data-film', 'loading');
        await expect(page.locator(`[data-still="${act}"]`)).toHaveCSS('visibility', 'visible');
        expect(await words(), `${act}, handed back`).toEqual(live);
        await film.reaches(page, FILM_LENGTH);
        await film.live(page);
        expect(await words(), `${act}, live again`).toEqual(live);
        expect(await shiftSoFar(page), act).toBe(before);
      }
      const atRest = await read();
      await goTo(page, actById('gateway').rest);
      const before = await shiftSoFar(page);
      await film.fails(page);
      await expect(page.locator('canvas')).toHaveCount(0);
      await expect(page.locator('[data-landing]')).toHaveAttribute('data-film', 'none');
      await settle(page);
      expect((await shownActs(page)).map(({ id }) => id)).toEqual(['gateway']);
      expect((await read()).height).toBe(atRest.height);
      expect(await shiftSoFar(page)).toBe(before);
      expect(before).toBe(0);
    });
  });
}

test('comes to words that are looked up, from above and from below, and shows them', async ({ page }) => {
  test.slow();
  await openLive(page);
  for (const from of [0, FILM_LENGTH]) {
    for (const { id } of ACTS) {
      await goTo(page, from);
      if ((await actInView(page)) === id) continue;
      await heading(page, id).evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
      await settle(page);
      await film.settled(page);
      await settle(page);
      const shown = await shownActs(page);
      expect(shown.map((one) => one.id), `${id} from ${from}`).toEqual([id]);
      expect(shown[0].opacity, `${id} from ${from}`).toBeGreaterThan(SHOWN);
      await expect(heading(page, id), id).toBeInViewport();
    }
  }
});

test('lights each machine as the keyboard comes to its name, and stays where it is', async ({ page }) => {
  await openLive(page, actById('gateway').rest);
  const top = await scrollTop(page);
  await page.locator('[data-act-text="chimera"] a').evaluate((link) => link.focus({ preventScroll: true }));
  for (const { id } of FAKE_LABELS) {
    await page.keyboard.press('Tab');
    await scrolled(page);
    await expect(page.locator('[data-lit]'), id).toHaveAttribute('data-roll', id);
    expect(await scrollTop(page), id).toBe(top);
  }
});

test('is never wider than its window, though the roll call left a machine far to the side', async ({ page }) => {
  const { from, rest, to } = actById('gateway');
  await openLive(page, rest);
  // the name stays in the view, and its line goes on to where the machine is
  await film.names(page, FAKE_LABELS.map((label) => ({ ...label, x: 1.3, lead: [1, 0] as const })));
  for (const u of [rest, from - 0.5, 0, rest, to + 0.5, FILM_LENGTH]) {
    await goTo(page, u);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `at ${u}`).toBe(0);
  }
});

test('stays on its act when the window changes, and takes the camera there at once', async ({ page }) => {
  await openLive(page);
  for (const id of ['echo', 'project-wyvern', 'chimera'] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page);
    const { rest } = actById(id);
    await goTo(page, rest);
    await page.setViewportSize({ width: 1440, height: 700 });
    await expect.poll(async () => Math.abs((await scrollTop(page)) - screensAt(rest) * 700), { message: id }).toBeLessThanOrEqual(NEAR);
    // not eased past the acts between: it was sent
    expect((await film.read(page)).jumped, id).toBeCloseTo(rest, 2);
    await film.settled(page);
    expect((await shownActs(page)).map((shown) => shown.id)).toEqual([id]);
  }
});

test('is drawn at the screen’s own density, also after a move to another monitor', async ({ playwright, baseURL }) => {
  // an emulated density changes without a word to the page: two screens it is, and a window that is moved
  const browser = await playwright.chromium.launch({ args: [TWO_SCREENS] });
  try {
    const page = await browser.newPage({ baseURL, viewport: null });
    await openLive(page);
    const [width, height, density] = (await film.read(page)).size;
    expect([width, height, density]).toEqual([...(await page.evaluate(() => [window.innerWidth, window.innerHeight])), 1]);
    const client = await page.context().newCDPSession(page);
    const { windowId } = await client.send('Browser.getWindowForTarget');
    await client.send('Browser.setWindowBounds', { windowId, bounds: { left: SECOND_SCREEN_AT } });
    await expect.poll(async () => (await film.read(page)).size).toEqual([width, height, 2]);
  } finally {
    await browser.close();
  }
});

test.describe('the stop control', () => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 800, height: 1100 },
  ]) {
    test(`stands clear of the ways into the site at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openLive(page, FILM_LENGTH);
      const button = (await page.getByRole('button', { name: 'Pause motion' }).boundingBox())!;
      const covered = await page.locator('[data-act-text="this-site"] nav :is(a, p)').evaluateAll(
        (rows, box) =>
          rows
            .map((row) => row.getBoundingClientRect())
            .filter((row) => row.right > box.x && row.left < box.x + box.width && row.bottom > box.y && row.top < box.y + box.height).length,
        button,
      );
      expect(covered).toBe(0);
    });
  }
});
