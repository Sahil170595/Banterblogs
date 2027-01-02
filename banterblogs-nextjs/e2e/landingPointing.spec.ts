import { expect, test, type Page } from '@playwright/test';
import { actById } from '../src/components/landing/acts';
import type { FilmLabel } from '../src/components/landing/film/types';
import { FAKE_LABELS, FAKE_PLATE, film, goTo, pointAtPlate, serveFakeFilm } from './fakeFilm';
import { settle } from './landing';

// What the pointer finds on the film: the roll call's names and machines, and
// the archive's plates. Asked of the browser itself, by what is under a point,
// on the page and stylesheet that ship. The film is a fake (fakeFilm.ts).

const WINDOWS = [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
];
const REACH = 0.08;

async function openAt(page: Page, u: number) {
  await serveFakeFilm(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await film.live(page);
  await goTo(page, u);
}

const row = (page: Page, id: string) => page.locator(`[data-roll="${id}"]`);
const lit = (page: Page) => page.evaluate(() => document.querySelector<HTMLElement>('[data-lit]')?.dataset.roll ?? null);
/** whose link a click at a point of the view would follow */
const linkAt = (page: Page, x: number, y: number) =>
  page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.closest('a')?.closest<HTMLElement>('[data-roll]')?.dataset.roll ?? null, [x, y] as const);
const middle = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => [x + width / 2, y + height / 2] as const;

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'the film needs a fine pointer and a wide window');
});

for (const viewport of WINDOWS) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('follows every name where it is seen, though it stands on rows that others left', async ({ page }) => {
      await openAt(page, actById('gateway').rest);
      // each name on another one's row: the list is under all of them
      const rows = await Promise.all(FAKE_LABELS.map(({ id }) => row(page, id).boundingBox()));
      const labels = FAKE_LABELS.map((label, index): FilmLabel => {
        const [x, y] = middle(rows[(index + 4) % rows.length]!);
        return { ...label, x: x / viewport.width, y: y / viewport.height };
      });
      await film.names(page, labels);
      await settle(page);
      await settle(page);
      for (const { id } of labels) {
        const [x, y] = middle((await row(page, id).locator('a').boundingBox())!);
        await page.mouse.move(x, y);
        expect(await linkAt(page, x, y), id).toBe(id);
        await expect.poll(() => lit(page), { message: id }).toBe(id);
      }
    });

    test('makes a machine part of its own link while it is pointed at, and the rows left behind part of none', async ({ page }) => {
      await openAt(page, actById('gateway').rest);
      const labels = FAKE_LABELS.map((label): FilmLabel => ({ ...label, y: label.y - 0.06, machine: { x: label.x, y: label.y + 0.03, reach: REACH } }));
      await film.names(page, labels);
      await settle(page);
      await settle(page);
      for (const { id, machine } of labels) {
        const [x, y] = [machine!.x * viewport.width, machine!.y * viewport.height];
        await page.mouse.move(x, y);
        await expect.poll(() => lit(page), { message: id }).toBe(id);
        expect(await linkAt(page, x, y), id).toBe(id);
      }
      expect((await film.read(page)).told.filter(([what]) => what === 'light').at(-1)).toEqual(['light', labels.at(-1)!.id]);

      const isOnMachine = (x: number, y: number) =>
        labels.some(({ machine }) => Math.hypot(x - machine!.x * viewport.width, y - machine!.y * viewport.height) < machine!.reach * viewport.height);
      for (const { id } of labels) {
        const [x, y] = middle((await row(page, id).boundingBox())!);
        if (isOnMachine(x, y)) continue;
        await page.mouse.move(x, y);
        await settle(page);
        expect([await linkAt(page, x, y), await lit(page)], id).toEqual([null, null]);
      }
    });
  });
}

test('opens the report of the plate under the pointer, and flies at it on the way', async ({ page }) => {
  await openAt(page, actById('this-site').rest);
  const { point, href, click } = await pointAtPlate(page);
  expect((await film.read(page)).told.at(-1)).toEqual(['pointAt', point]);
  await click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  expect((await film.read(page)).told).toContainEqual(['flyAt', FAKE_PLATE.index]);
});

test('has nothing to press on the stills once its context is taken, and everything again with the film that comes after', async ({ page }) => {
  const landing = page.locator('[data-landing]');
  const [first, last] = [actById('this-site').rest, actById('gateway').rest];
  await openAt(page, first);
  await pointAtPlate(page);
  await film.losesContext(page);
  await expect(landing).not.toHaveAttribute('data-film');
  await expect(page.locator('[data-picked], [data-plates], .plate-label')).toHaveCount(0);
  await film.getsContextBack(page);
  await film.live(page);
  await goTo(page, first);
  const { point } = await pointAtPlate(page);
  expect((await film.read(page)).told).toContainEqual(['pointAt', point]);

  await goTo(page, last);
  const [{ id, x, y }] = FAKE_LABELS;
  await page.mouse.move(x * page.viewportSize()!.width, y * page.viewportSize()!.height);
  await expect.poll(() => lit(page)).toBe(id);
  await film.losesContext(page);
  await expect(landing).toHaveAttribute('data-film', 'none');
  // a second loss so soon is the last: the names are a list again, and none of them is lit
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await lit(page)).toBeNull();
  await expect(row(page, id).locator('a')).toHaveCSS('opacity', '1');
});
