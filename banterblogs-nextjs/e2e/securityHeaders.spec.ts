import { expect, test } from '@playwright/test';
import { collectErrors } from './consoleErrors';
import { LONG_REPORT } from './history';

// The headers next.config.ts sets reach the browser, and the content policy
// blocks nothing the pages load: a violation is a console error. The route
// checks (routes.spec.ts) cover every other page's console the same way.

const PAGES = ['/', '/reports', LONG_REPORT, '/projects/product/collaborative-whiteboard'];

for (const path of PAGES) {
  test(`${path} is served with the security headers and breaks none of them`, async ({ page }) => {
    const errors = collectErrors(page);
    const response = await page.goto(path, { waitUntil: 'networkidle' });
    const headers = response!.headers();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(errors).toEqual([]);
  });
}

test('the site cannot be framed', async ({ page, baseURL }) => {
  await page.setContent(`<iframe src="${baseURL}/reports" width="800" height="600"></iframe>`);
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
  await page.waitForTimeout(1500);
  // a refused frame stays on the browser's error page: none of the site renders
  expect(await frame?.locator('main h1').count()).toBe(0);
});
