import { expect, test } from '@playwright/test';
import { collectErrors } from './consoleErrors';

// A paper's poster on /papers (PosterViewer.tsx): the picture on the card is
// pressed where it is drawn, and the readable image opens over the page. The
// card's title is a stretched link that covered the picture and took the
// press, which a jsdom click cannot see.

const POSTER_BUTTONS = 'article button[aria-haspopup="dialog"]';
// the full images are 2400px wide (lib/papers.ts)
const FULL_WIDTH_PX = 2400;
// the poster's body text is about 1.25% of its width: 12px or more from here
const READABLE_WIDTH_PX = 960;

test('each poster opens over the page where its picture is pressed, and closes again', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  await page.goto('/papers', { waitUntil: 'networkidle' });
  const pictures = page.locator(POSTER_BUTTONS);
  await expect(pictures).toHaveCount(2);

  for (const picture of await pictures.all()) {
    await picture.scrollIntoViewIfNeeded();
    const box = (await picture.boundingBox())!;
    // a real press at the picture's middle: whatever is on top takes it
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toHaveCount(1);
    expect(page.url()).toMatch(/\/papers$/);

    const full = dialog.locator('img');
    await expect(full).toHaveJSProperty('complete', true);
    expect(await full.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(FULL_WIDTH_PX);
    const shown = (await full.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(shown.width).toBeLessThanOrEqual(viewport.width);
    if (!isMobile) expect(shown.width).toBeGreaterThanOrEqual(READABLE_WIDTH_PX);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    // the keyboard is back on the picture that opened it
    await expect(picture).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test('the close button and a press beside the poster both close it', async ({ page }) => {
  await page.goto('/papers', { waitUntil: 'networkidle' });
  const picture = page.locator(POSTER_BUTTONS).first();
  const dialog = page.locator('dialog[open]');

  await picture.click();
  await dialog.getByRole('button', { name: 'Close the poster' }).click();
  await expect(dialog).toHaveCount(0);

  await picture.click();
  await expect(dialog).toHaveCount(1);
  // the dialog's own padding, left of the poster
  await page.mouse.click(4, page.viewportSize()!.height / 2);
  await expect(dialog).toHaveCount(0);
});
