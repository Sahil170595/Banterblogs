import { expect, test, type Page } from '@playwright/test';
import { ACTS, CAPTION_FADE, STILL_DISSOLVE, actById } from '../src/components/landing/acts';
import { FILM_LAYOUT_QUERY } from '../src/components/landing/filmGate';
import { FILM_SCREENS, screensAt, uAtScreens } from '../src/components/landing/pace';
import { ARCHIVE_HEADING, DESTINATIONS, READER_FONT_SIZE_KEY, SHOWN, SUBPIXEL, actInView, recordShift, scrollThrough, scrollToU, scrollTop, scrolled, setBrowserFontSize, settle, shiftSoFar, shownActs, withoutTimelines } from './landing';

// How the landing is laid out and how it scrolls, in its two layouts: a
// screen per act where the words scroll over their still (reduced motion,
// touch, small windows), and acts as long as the film's where they stand
// still over it. Neither needs the film itself: CI's browser has no GPU.
// Words that are looked up are in landingLookUp.spec.ts.

// a restored position is rounded, once by the browser and once by the page
const NEAR = 2;
/** more than the page has, the header's and the rail's among them */
const MOST_TAB_STOPS = 80;
/** how large the sheet leaves a name that only a screen reader and the keyboard come to */
const READ_OUT_ONLY_PX = 1;
/** how far the page goes on between two looks at what a tap would press: less than a line of a name is high */
const TAP_STEP_PX = 12;
/** a little past where something has come in, in screens */
const JUST_AFTER = 0.01;
const sectionHeights = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-act]')].map((section) => section.getBoundingClientRect().height));
const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
/** brings an act's section to the top of the view */
const startAct = (page: Page, id: string) =>
  page.evaluate((act) => window.scrollTo({ top: document.getElementById(act)!.getBoundingClientRect().top + window.scrollY, behavior: 'instant' }), id);

/** the acts a reload is tried at, and how far into them: at rest, and between two */
const RELOAD_ACTS = ['banterpacks', 'jarvis-console', 'chimera', 'gateway', 'this-site'];
const RELOAD_OFFSETS_PX = [0, -60, 300];

test.describe('a screen per act', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('serves all twelve as full screens, with nothing after the last', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(await page.evaluate((query) => window.matchMedia(query).matches, FILM_LAYOUT_QUERY)).toBe(false);
    const heights = await sectionHeights(page);
    expect(heights).toHaveLength(ACTS.length);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(page.viewportSize()!.height);
    // the landing has no footer
    expect(Math.abs((await pageHeight(page)) - sum(heights))).toBeLessThanOrEqual(SUBPIXEL);
    await expect(page.locator('canvas')).toHaveCount(0);
  });

  test('moves nothing but the scroll: no act fades and no still pushes in', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const running = await page.evaluate(() => document.getAnimations().filter(({ effect }) => (effect as KeyframeEffect).target?.closest('[data-landing]')).length);
    expect(running).toBe(0);
    const opacities = await page.locator('[data-act-text]').evaluateAll((texts) => texts.map((text) => getComputedStyle(text).opacity));
    expect(opacities).toEqual(ACTS.map(() => '1'));
  });

  test('never shifts its layout: not as the script takes the stills over, nor on the way down', async ({ page }) => {
    await recordShift(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-stills="scripted"]')).toBeAttached();
    expect(await shiftSoFar(page)).toBe(0);
    await scrollThrough(page);
    expect(await shiftSoFar(page)).toBe(0);
  });

  test('keeps each act on its own still, whichever way the page was reached', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const id of ['gateway', 'banterpacks', 'echo', 'open']) {
      await page.evaluate((act) => document.getElementById(act)!.scrollIntoView({ behavior: 'instant' }), id);
      await expect(page.locator('[data-shown="true"]').last(), id).toHaveAttribute('data-still', id);
    }
  });

  test('stays on its act when the window changes size or the phone is turned', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const { width, height } = page.viewportSize()!;
    for (const id of ['echo', 'chimera', 'gateway', 'this-site']) {
      await startAct(page, id);
      await settle(page);
      for (const size of [{ width: height, height: width }, { width: 700, height: 600 }, { width, height }]) {
        await page.setViewportSize(size);
        await expect.poll(async () => page.evaluate((act) => Math.abs(document.getElementById(act)!.getBoundingClientRect().top), id), { message: `${id} at ${size.width}x${size.height}` }).toBeLessThanOrEqual(NEAR);
      }
    }
  });

  test('ends on the ways into the site', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const archive = page.getByRole('region', { name: ARCHIVE_HEADING });
    const ways = archive.getByRole('navigation', { name: 'Into the site' });
    await ways.scrollIntoViewIfNeeded();
    await expect(archive.getByRole('heading', { level: 2 })).toBeVisible();
    expect(await ways.getByRole('link').evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href')))).toEqual(DESTINATIONS);
  });
});

test.describe('a reload', () => {
  // Not under Playwright's reduced motion: it lets go of the setting in the
  // page a reload leaves, which then lays itself out for the film.
  for (const narrow of [false, true]) {
    test(`leaves the page where it was${narrow ? ', in a window too narrow for the film' : ''}`, async ({ page }, testInfo) => {
      test.skip(narrow && testInfo.project.name !== 'desktop', 'a phone is narrow already');
      test.slow();
      if (narrow) await page.setViewportSize({ width: 700, height: 900 });
      await page.goto('/', { waitUntil: 'networkidle' });
      const moved: string[] = [];
      for (const id of RELOAD_ACTS) {
        for (const offset of RELOAD_OFFSETS_PX) {
          await startAct(page, id);
          await page.evaluate((by) => window.scrollBy({ top: by, behavior: 'instant' }), offset);
          await settle(page);
          const before = await scrollTop(page);
          await page.reload({ waitUntil: 'networkidle' });
          await settle(page);
          const after = await scrollTop(page);
          if (Math.abs(after - before) > NEAR) moved.push(`${id} ${offset}: ${Math.round(after - before)}px`);
        }
      }
      expect(moved).toEqual([]);
    });
  }
});

test('a phone plays the clip of the act on screen, and no other', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'touch');
  test.slow();
  await page.goto('/', { waitUntil: 'networkidle' });
  // one that is loading is not paused either, but out of sight and at a standstill
  const playing = () =>
    page.evaluate(() => [...document.querySelectorAll('video')].filter((video) => !video.paused && getComputedStyle(video.parentElement!).opacity === '1').map((video) => video.closest('[data-act]')!.id));
  const time = (id: string) => page.evaluate((act) => document.getElementById(act)!.querySelector('video')!.currentTime, id);
  for (const { id } of ACTS) {
    await startAct(page, id);
    await expect.poll(playing, { message: id }).toEqual([id]);
    const then = await time(id);
    await expect.poll(() => time(id), { message: id }).not.toBe(then);
  }
});

test.describe('a narrow phone', () => {
  // The narrowest phones in use, and larger type: the reader's choice on this site, and the browser's own text size in px.
  // Where there is room for it the names lie on the upright still, and the list has only the others for the eye
  // (StillNames.tsx, NAMES_FIT); elsewhere all of them are in the list.
  for (const { width, height, font = 'medium', text, onPicture } of [
    { width: 320, height: 640, onPicture: false },
    { width: 320, height: 640, font: 'large', onPicture: false },
    { width: 280, height: 653, onPicture: false },
    { width: 390, height: 844, text: 24, onPicture: false },
    { width: 390, height: 844, text: 32, onPicture: false },
    { width: 360, height: 740, onPicture: true },
    { width: 360, height: 740, font: 'large', onPicture: true },
  ]) {
    test(`keeps the roll call's names apart, and whole, at ${width}px, ${text ? `${text}px` : font} type`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'phone', 'touch');
      await page.setViewportSize({ width, height });
      if (text) await setBrowserFontSize(page, text);
      await page.addInitScript(([key, size]) => window.localStorage.setItem(key, size), [READER_FONT_SIZE_KEY, font]);
      await page.goto('/', { waitUntil: 'networkidle' });
      await expect(page.locator('.still-names')).toHaveCSS('display', onPicture ? 'block' : 'none');
      const names = await page.locator('.still-names > *, [data-roll]').evaluateAll(
        (items, readOutOnly) =>
          items
            .filter((item) => item.getBoundingClientRect().width > readOutOnly)
            .map((item) => {
              const range = document.createRange();
              range.selectNodeContents(item);
              const { left, right, top, bottom } = range.getBoundingClientRect();
              return { name: item.textContent, left, right, top, bottom };
            }),
        READ_OUT_ONLY_PX,
      );
      // the core's name is only on the picture
      expect(names, 'the nine systems, once each').toHaveLength(ACTS.filter(({ system }) => system).length + (onPicture ? 1 : 0));
      const collisions = names.flatMap((a, index) =>
        names
          .slice(index + 1)
          .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
          .map((b) => `${a.name} / ${b.name}`),
      );
      // the still's frame cuts what leaves it, so the page is no wider for a name that does
      const cut = names.filter(({ left, right }) => left < 0 || right > width).map(({ name, left, right }) => `${name}: ${Math.round(left)} to ${Math.round(right)}`);
      expect({ collisions, cut }).toEqual({ collisions: [], cut: [] });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }

  test('takes a tap on a name of the upright still only while that can be seen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'touch');
    await page.goto('/', { waitUntil: 'networkidle' });
    const names = page.locator('.still-names a');
    /** the names that a tap on the middle of them would press */
    const pressable = () =>
      names.evaluateAll((links) =>
        links
          .filter((link) => {
            const { x, y, width, height } = link.getBoundingClientRect();
            return link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          })
          .map((link) => link.textContent),
      );
    await startAct(page, 'gateway');
    await settle(page);
    expect(await pressable()).toHaveLength(await names.count());
    // the last act's still comes in over them, and its words scroll up
    const cover = page.locator('[data-still="this-site"]');
    await startAct(page, 'this-site');
    const end = await scrollTop(page);
    const pressed: string[] = [];
    let looks = 0;
    for (let top = end; ; top -= TAP_STEP_PX) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
      await settle(page);
      if ((await cover.getAttribute('data-shown')) !== 'true') break;
      looks++;
      pressed.push(...(await pressable()).map((name) => `${name}, ${end - top}px before the last act`));
    }
    expect(looks).toBeGreaterThan(1);
    expect(pressed).toEqual([]);
  });

  test('leaves the stop control clear of the ways into the site', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'touch');
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await settle(page);
    // it comes with the first clip: until then, a stand-in of its class where it will be
    const covered = await page.evaluate(() => {
      const control = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'motion-control' }));
      const box = control.getBoundingClientRect();
      control.remove();
      const rows = [...document.querySelectorAll('[data-act-text="this-site"] nav a')].map((row) => row.getBoundingClientRect());
      return { size: [box.width, box.height], rows: rows.filter((row) => row.right > box.x && row.left < box.right && row.bottom > box.y && row.top < box.bottom).length };
    });
    expect(covered).toEqual({ size: [44, 44], rows: 0 });
  });
});

test.describe('the film layout', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'a fine pointer and a wide window');
    await recordShift(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(await page.evaluate((query) => window.matchMedia(query).matches, FILM_LAYOUT_QUERY)).toBe(true);
  });

  test('gives each act the screens the film takes for it, and the page one more', async ({ page }) => {
    const screen = page.viewportSize()!.height;
    const heights = await sectionHeights(page);
    ACTS.forEach(({ id, from, to }, index) => {
      const last = index === ACTS.length - 1 ? 1 : 0;
      expect(Math.abs(heights[index] - (screensAt(to) - screensAt(from) + last) * screen), id).toBeLessThanOrEqual(SUBPIXEL);
    });
    expect(Math.abs((await pageHeight(page)) - (FILM_SCREENS + 1) * screen)).toBeLessThanOrEqual(SUBPIXEL);
  });

  test('shows one act’s words at a time, whole at its rest position', async ({ page }) => {
    for (const { id, rest } of ACTS) {
      await scrollToU(page, rest);
      await expect.poll(async () => (await shownActs(page)).map((shown) => shown.id), { message: id }).toEqual([id]);
      const [{ opacity, top }] = await shownActs(page);
      expect(opacity, id).toBeGreaterThan(SHOWN);
      expect(Math.abs(top), id).toBeLessThanOrEqual(SUBPIXEL);
    }
  });

  test('never shifts its layout, from the first screen to the last', async ({ page }) => {
    await scrollThrough(page);
    // nor when the rail opens and closes
    const { width, height } = page.viewportSize()!;
    const name = page.getByRole('navigation', { name: 'Acts' }).getByText('Echo', { exact: true });
    await page.mouse.move(width - 1, height / 2);
    await expect(name).toHaveCSS('opacity', '1');
    await page.mouse.move(width / 2, height / 2);
    await expect(name).toHaveCSS('opacity', '0');
    expect(await shiftSoFar(page)).toBe(0);
  });

  test('lands a jump from the rail on the act’s composed frame, and marks it', async ({ page }) => {
    const rail = page.getByRole('navigation', { name: 'Acts' });
    const { rest } = actById('echo');
    await rail.getByRole('link', { name: 'Echo' }).click();
    const target = screensAt(rest) * page.viewportSize()!.height;
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - target)).toBeLessThanOrEqual(SUBPIXEL);
    await expect(rail.locator('[aria-current]')).toHaveText('Echo');
  });

  test('opens the rail’s names from the edge of the screen, and not before', async ({ page }) => {
    const rail = page.getByRole('navigation', { name: 'Acts' });
    const name = rail.getByText('Echo', { exact: true });
    await expect(name).toHaveCSS('opacity', '0');
    // over the unseen name: the pointer belongs to what is behind it
    const { x, y, width, height } = (await name.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    expect(await rail.evaluate((nav) => nav.matches(':hover'))).toBe(false);
    await page.mouse.move(page.viewportSize()!.width - 1, y + height / 2);
    await expect(name).toHaveCSS('opacity', '1');
  });

  test('brings an act up when the keyboard reaches its link', async ({ page }) => {
    const link = page.locator('[data-act-text="project-wyvern"]').getByRole('link');
    // from the link before it, so the browser sees a keyboard move
    await page.locator('[data-act-text="chimeradroid"]').getByRole('link').focus();
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await expect.poll(async () => (await shownActs(page)).map(({ id }) => id)).toEqual(['project-wyvern']);
    await expect(link).toBeInViewport();
  });

  test('keeps every link the keyboard comes to on screen, whole, on the way down and back up', async ({ page }) => {
    test.slow();
    const links = await page.locator('[data-act-text] a').count();
    const lost: string[] = [];
    // on the way back it starts from the last of them
    for (const [key, toReach] of [['Tab', links], ['Shift+Tab', links - 1]] as const) {
      let reached = 0;
      for (let presses = 0; presses < MOST_TAB_STOPS && reached < toReach; presses++) {
        await page.keyboard.press(key);
        await settle(page);
        await scrolled(page);
        const link = await page.evaluate(() => {
          const words = document.activeElement?.closest<HTMLElement>('[data-act-text]');
          if (!words) return null;
          const { top, bottom } = document.activeElement!.getBoundingClientRect();
          return { name: document.activeElement!.textContent, act: words.dataset.actText, opacity: Number(getComputedStyle(words).opacity), isInView: top >= 0 && bottom <= window.innerHeight };
        });
        if (!link) continue;
        reached++;
        if (link.opacity < SHOWN || !link.isInView) lost.push(`${key} to ${link.name} of ${link.act}: opacity ${link.opacity.toFixed(2)}, ${link.isInView ? 'in' : 'out of'} view`);
      }
      expect(reached, key).toBe(toReach);
    }
    expect(lost).toEqual([]);
  });

  test('shows one act at a time to a reader who tabs to its link and then scrolls on', async ({ page }) => {
    for (const [index, { id, caption }] of ACTS.entries()) {
      const next = ACTS[index + 1];
      if (!next) break;
      await scrollToU(page, (caption[0] + caption[1]) / 2);
      await settle(page);
      await page.locator(`[data-act-text="${id}"] a`).last().focus();
      // a key makes the browser treat the focus as the keyboard's
      await page.keyboard.press('Shift');
      // the page answers a focus on its next frame; the reader scrolls after that
      await settle(page);
      await scrollToU(page, (next.caption[0] + next.caption[1]) / 2);
      await expect.poll(async () => (await shownActs(page)).map((shown) => shown.id), { message: `${id}, then ${next.id}` }).toEqual([next.id]);
    }
  });

  test('stays on its act when the window changes size, also into the other layout and back', async ({ page }) => {
    for (const { id, rest } of ACTS) {
      await scrollToU(page, rest);
      await settle(page);
      for (const size of [
        { width: 1440, height: 700 },
        { width: 1024, height: 900 },
        // too narrow for the film: a screen per act
        { width: 700, height: 900 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(size);
        await settle(page);
        await expect.poll(() => actInView(page), { message: `${id} at ${size.width}x${size.height}` }).toBe(id);
      }
      expect(Math.abs((await scrollTop(page)) - screensAt(rest) * page.viewportSize()!.height), id).toBeLessThanOrEqual(NEAR);
    }
  });

  test('lets a click through only to the act on screen', async ({ page }) => {
    const { rest } = actById('chimeradroid');
    await scrollToU(page, rest);
    const link = page.locator('[data-act-text="chimeradroid"]').getByRole('link');
    await expect(link).toBeInViewport();
    const hit = await link.evaluate((anchor) => {
      const { x, y, width, height } = anchor.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2)?.closest<HTMLElement>('[data-act-text]')?.dataset.actText;
    });
    expect(hit).toBe('chimeradroid');
  });
});

for (const timelines of [true, false]) {
  test(`has the words of both long flights up with their stills where no film comes, ${timelines ? 'with' : 'without'} scroll timelines`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the film layout');
    if (!timelines) await withoutTimelines(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    // no GPU, no film
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-film', 'none');
    for (const id of ['chimera', 'this-site'] as const) {
      const { from, caption } = actById(id);
      const arrived = screensAt(from) + STILL_DISSOLVE + CAPTION_FADE + JUST_AFTER;
      // and they stay, through all of what the film would have flown
      for (const screens of [arrived, (arrived + screensAt(caption[0])) / 2, screensAt(caption[0])]) {
        await scrollToU(page, uAtScreens(screens));
        await expect.poll(async () => (await shownActs(page)).map((shown) => shown.id), { message: `${id} at ${screens.toFixed(2)} screens` }).toEqual([id]);
        expect((await shownActs(page))[0].opacity, id).toBeGreaterThan(SHOWN);
        await expect(page.locator(`[data-still="${id}"] .act-frame`), id).toHaveCSS('opacity', '1');
      }
    }
  });
}

test.describe('with neither scripts nor scroll timelines', () => {
  test.use({ javaScriptEnabled: false });

  test('lands every jump from the rail on its own words, and the end of the page on the last ones', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the film layout');
    await withoutTimelines(page);
    await page.goto('/');
    // at once: without a script no frame can be waited for, so nothing tells when a glide is over
    await page.evaluate(() => void (document.documentElement.style.scrollBehavior = 'auto'));
    const inView = () =>
      page.locator('[data-act-text] :is(h1, h2)').evaluateAll((headings) =>
        headings
          .filter((heading) => {
            const { top, bottom } = heading.getBoundingClientRect();
            return top >= 0 && bottom <= window.innerHeight;
          })
          .map((heading) => heading.closest<HTMLElement>('[data-act-text]')!.dataset.actText),
      );
    for (const { id } of ACTS) {
      await page.goto(`/#${id}`);
      await expect.poll(inView, { message: id }).toEqual([id]);
    }
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect.poll(inView, { message: 'the end of the page' }).toEqual(['this-site']);
  });
});
