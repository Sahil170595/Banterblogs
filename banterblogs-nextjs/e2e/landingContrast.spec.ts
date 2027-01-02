import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { ACTS } from '../src/components/landing/acts';
import { FILM_LAYOUT_QUERY, PORTRAIT_QUERY } from '../src/components/landing/filmGate';
import { NAMES_FIT } from '../src/components/landing/rollCallStyles';
import { setBrowserFontSize, settle } from './landing';

// Every act's words stand on a picture. This measures each line of them
// against the rendered pixels under it (the text hidden): 95% of those must
// give the line its WCAG AA ratio. Where words stand still (the film layout)
// that is at both ends of their window and at rest; where they scroll over the
// picture, every quarter of a screen from where they come in to where they go
// under the header. An act with a line that was never in view to be measured
// fails. The header is measured over every act too, and so is the rail, closed
// and open: each of its ticks needs 3:1 against the dark rim it has of its own.
// So are the names that lie on the roll call's upright still.
//
// The film is not here (CI has no GPU); its frames are held to the same rule
// where they are rendered.

const WCAG_AA_NORMAL_TEXT = 4.5;
const WCAG_AA_LARGE_TEXT = 3;
const WCAG_AA_NON_TEXT = 3;
// WCAG large text: 24px, or 18.66px at bold
const LARGE_TEXT_PX = 24;
const LARGE_BOLD_TEXT_PX = 18.66;
const BOLD_WEIGHT = 700;
// the ratio 95% of the pixels under the text reach; a lone star can dip below
const PERCENTILE = 0.05;
const SCROLL_STEP = 0.25;
const RAIL = 'nav[aria-label="Acts"]';
/** a tick's own dark rim over and under it (actRailStyles.ts), which is what it is seen against */
const TICK_RIM_PX = 2;
const STILL_NAMES = '.still-names';
/** where the still has names on it: an upright one, with room for their type */
const NAMED_STILL_QUERY = `${PORTRAIT_QUERY} and ${NAMES_FIT}`;
interface Shape {
  name: string;
  viewport: { width: number; height: number };
  touch?: boolean;
  /** reduced motion: a window as wide as the film's, without the film's layout */
  still?: boolean;
  /** the browser's own text size, in px */
  fontSize?: number;
}
const VIEWPORTS: Shape[] = [
  { name: 'desktop 1440x900', viewport: { width: 1440, height: 900 } },
  { name: 'short window 1024x640', viewport: { width: 1024, height: 640 } },
  { name: 'laptop at 150% zoom 1280x540', viewport: { width: 1280, height: 540 } },
  { name: 'shortest film window 900x520', viewport: { width: 900, height: 520 } },
  { name: 'narrow film window 768x1000', viewport: { width: 768, height: 1000 } },
  { name: 'desktop without motion 1440x900', viewport: { width: 1440, height: 900 }, still: true },
  { name: 'small window 720x450', viewport: { width: 720, height: 450 } },
  { name: 'tablet 820x1180', viewport: { width: 820, height: 1180 }, touch: true },
  { name: 'tablet 820x1180 at 150% text', viewport: { width: 820, height: 1180 }, touch: true, fontSize: 24 },
  { name: 'tablet on its side 1180x820', viewport: { width: 1180, height: 820 }, touch: true },
  { name: 'phone 390x844', viewport: { width: 390, height: 844 }, touch: true },
  { name: 'phone 390x844 at 150% text', viewport: { width: 390, height: 844 }, touch: true, fontSize: 24 },
  { name: 'phone 390x844 at 200% text', viewport: { width: 390, height: 844 }, touch: true, fontSize: 32 },
  { name: 'phone 360x740', viewport: { width: 360, height: 740 }, touch: true },
  { name: 'small phone 320x568', viewport: { width: 320, height: 568 }, touch: true },
  { name: 'landscape phone 932x430', viewport: { width: 932, height: 430 }, touch: true },
  { name: 'landscape phone 844x390', viewport: { width: 844, height: 390 }, touch: true },
  { name: 'landscape phone 823x360', viewport: { width: 823, height: 360 }, touch: true },
  { name: 'landscape phone 780x360', viewport: { width: 780, height: 360 }, touch: true },
  { name: 'landscape phone 667x375', viewport: { width: 667, height: 375 }, touch: true },
];

/** a picture of the page at every quarter of a screen of every act: half a minute alone, two on a busy machine */
const WHOLE_PAGE_TIMEOUT_MS = 240_000;

type Rgb = [number, number, number];
interface Run {
  /** which piece of text, and which line of it */
  key: string;
  label: string;
  box: { x: number; y: number; width: number; height: number };
  /** all of it on screen, below the header and clear of the stop control: only then can it be read, and measured */
  inView: boolean;
  color: Rgb;
  alpha: number;
  need: number;
  /** measured against this many px over and under its box, and not what is behind it */
  rim?: number;
}

const channel = (value: number) => {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/** where to stop in an act: the scroll positions its words can be read at, its rest position among them */
const stopsIn = (page: Page, id: string) =>
  page.evaluate(
    ({ act, query, step }) => {
      const section = document.getElementById(act)!;
      const top = section.getBoundingClientRect().top + window.scrollY;
      const last = document.documentElement.scrollHeight - window.innerHeight;
      // the sheet counts in screens of scroll (actStyle in landingStylesheet.ts), and has some sums of them
      const screens = (name: string) => CSSNumericValue.parse(getComputedStyle(section).getPropertyValue(name)).to('number').value;
      const scrollAt = (name: string) => top + (screens(name) - screens('--from')) * window.innerHeight;
      if (window.matchMedia(query).matches) return [scrollAt('--in'), scrollAt('--rest'), Math.min(scrollAt('--out'), last)];
      const stops = [];
      for (let past = 1 - step; past > -section.offsetHeight / window.innerHeight; past -= step) stops.push(top - past * window.innerHeight);
      return stops.filter((y) => y >= 0 && y <= last).concat(top, Math.min(top + section.offsetHeight - window.innerHeight, last));
    },
    { act: id, query: FILM_LAYOUT_QUERY, step: SCROLL_STEP },
  );

async function stopAt(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
  await settle(page);
  // every picture in view is there
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLImageElement>('.act-frame img')].every((img) => {
      const { top, bottom } = img.getBoundingClientRect();
      return bottom <= 0 || top >= window.innerHeight || img.complete;
    }),
  );
}

/** every line of text inside `scope`, with its colour and what it needs */
const runsIn = (page: Page, scope: string): Promise<Run[]> =>
  page.evaluate(
    ({ selector, normal, large, largePx, largeBoldPx, bold }) => {
      const out: Run[] = [];
      const floor = selector.includes('data-act-text') ? document.querySelector('header')!.getBoundingClientRect().bottom : 0;
      const control = document.querySelector('.motion-control')?.getBoundingClientRect();
      const root = document.querySelector(selector)!;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(), at = 0; node; node = walker.nextNode(), at++) {
        const label = node.textContent?.trim();
        const parent = node.parentElement;
        if (!label || !parent) continue;
        // Not read out, but there to be seen: the line about picking a plate, where one can be picked, and the names on a
        // still, which is hidden as a whole.
        const unseen = parent.closest('[aria-hidden="true"]:not(.pick-line), .sr-only, style, script');
        if (unseen && root.contains(unseen)) continue;
        const style = getComputedStyle(parent);
        if (style.visibility !== 'visible' || style.opacity === '0') continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        // one box per line the run wraps onto
        for (const [line, { x, y, width, height }] of [...range.getClientRects()].entries()) {
          if (width < 1 || height < 1) continue;
          const [r, g, b, alpha = 1] = (style.color.match(/[\d.]+/g) ?? []).map(Number);
          const size = parseFloat(style.fontSize);
          const isLarge = size >= largePx || (size >= largeBoldPx && Number(style.fontWeight) >= bold);
          const isCovered = control && x < control.right && x + width > control.left && y < control.bottom && y + height > control.top;
          const inView = y >= floor && y + height <= window.innerHeight && !isCovered;
          out.push({ key: `${at}.${line}`, label, box: { x, y, width, height }, inView, color: [r, g, b], alpha, need: isLarge ? large : normal });
        }
      }
      return out;
    },
    { selector: scope, normal: WCAG_AA_NORMAL_TEXT, large: WCAG_AA_LARGE_TEXT, largePx: LARGE_TEXT_PX, largeBoldPx: LARGE_BOLD_TEXT_PX, bold: BOLD_WEIGHT },
  );

/** the rail's ticks: not text, but all there is of it until it opens */
const ticksOf = (page: Page): Promise<Run[]> =>
  page.locator(`${RAIL} .act-rail-tick`).evaluateAll(
    (ticks, { need, rim }) =>
      ticks.map((tick, at) => {
        const { x, y, width, height } = tick.getBoundingClientRect();
        const [r, g, b, alpha = 1] = (getComputedStyle(tick).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
        return { key: `tick ${at}`, label: `rail tick ${at + 1}`, box: { x, y, width, height }, inView: true, color: [r, g, b] as [number, number, number], alpha, need, rim };
      }),
    { need: WCAG_AA_NON_TEXT, rim: TICK_RIM_PX },
  );

interface Picture {
  width: number;
  height: number;
  /** its pixels to one of the page's */
  scale: number;
  at: (x: number, y: number) => Rgb;
}

/** the page as it looks with these rules on top of its own */
async function pictureWith(page: Page, content: string): Promise<Picture> {
  const rules = await page.addStyleTag({ content });
  const shot = await page.screenshot();
  await rules.evaluate((style) => (style as unknown as HTMLElement).remove());
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number): Rgb => {
    const i = (y * info.width + x) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
  return { width: info.width, height: info.height, scale: info.width / page.viewportSize()!.width, at };
}

/** the runs that miss their ratio against the pixels under them, in one picture of the page without its text */
async function misses(page: Page, where: string, runs: Run[]): Promise<string[]> {
  const behind = await pictureWith(
    page,
    `.act-copy, .act-copy *, header *, ${RAIL} a { color: transparent !important; text-shadow: none !important; } .act-rail-tick { background: transparent !important; }`,
  );
  return missesOver(behind, where, runs);
}

/** The names on a still have the header's shade over them, as the picture has: their colour is read from patches of it where they lie. */
async function missesOnStill(page: Page, where: string, runs: Run[]): Promise<string[]> {
  const noLetters = '-webkit-text-fill-color: transparent !important;';
  const behind = await pictureWith(page, `${STILL_NAMES} * { ${noLetters} }`);
  const patches = await pictureWith(page, `${STILL_NAMES} * { ${noLetters} text-shadow: none !important; background: rgb(from currentColor r g b / 1) !important; }`);
  return missesOver(behind, where, runs, patches);
}

function missesOver(behind: Picture, where: string, runs: Run[], patches?: Picture): string[] {
  return runs.flatMap((run) => {
    const ratios: number[] = [];
    const [left, top, right, bottom] = [run.box.x, run.box.y, run.box.x + run.box.width, run.box.y + run.box.height].map((edge) => Math.round(edge * behind.scale));
    const rim = Math.round((run.rim ?? 0) * behind.scale);
    for (let y = Math.max(0, top - rim); y < Math.min(bottom + rim, behind.height); y++) {
      if (rim > 0 && y >= top && y < bottom) continue;
      for (let x = Math.max(0, left); x < Math.min(right, behind.width); x++) {
        const background = behind.at(x, y);
        const color = patches ? patches.at(x, y) : run.color;
        const text = color.map((c, k) => c * run.alpha + background[k] * (1 - run.alpha)) as Rgb;
        ratios.push(contrast(text, background));
      }
    }
    ratios.sort((a, b) => a - b);
    const ratio = ratios[Math.floor(ratios.length * PERCENTILE)];
    return ratio >= run.need ? [] : [`${where}: "${run.label}" ${ratio?.toFixed(2)}:1 < ${run.need}`];
  });
}

/** opens the page with nothing part way through a fade when it is measured */
async function openStill(page: Page) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.act-still, .act-frame, .act-copy *, header *, .act-rail, .act-rail *, .act-rail::after, .still-names * { transition: none !important; }' });
}

for (const { name, viewport, touch = false, still = false, fontSize } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: touch, hasTouch: touch });
    test.beforeEach(async ({ page }) => {
      test.skip(test.info().project.name !== 'desktop', 'the viewport is set here: one run is enough');
      test.setTimeout(WHOLE_PAGE_TIMEOUT_MS);
      if (still) await page.emulateMedia({ reducedMotion: 'reduce' });
      if (fontSize) await setBrowserFontSize(page, fontSize);
    });

    test('every line of every act, and the header over it, keeps AA wherever it can be read', async ({ page }) => {
      await openStill(page);
      const failures: string[] = [];
      for (const { id } of ACTS) {
        const measured = new Set<string>();
        const lines = new Map<string, string>();
        for (const y of await stopsIn(page, id)) {
          await stopAt(page, y);
          const words = await runsIn(page, `[data-act-text="${id}"]`);
          words.forEach(({ key, label }) => lines.set(key, label));
          const runs = words.filter(({ inView }) => inView);
          runs.forEach(({ key }) => measured.add(key));
          failures.push(...(await misses(page, `${id} at ${Math.round(y)}`, [...runs, ...(await runsIn(page, 'header'))])));
        }
        expect(lines.size, id).toBeGreaterThan(3);
        for (const [key, label] of lines) if (!measured.has(key)) failures.push(`${id}: "${label}" was never whole in view`);
      }
      expect(failures).toEqual([]);
    });

    if (touch) {
      test('every name on the upright still keeps AA, under the header’s shade too', async ({ page }) => {
        await openStill(page);
        test.skip(!(await page.evaluate((query) => window.matchMedia(query).matches, NAMED_STILL_QUERY)), 'no names on it: it is wide, or their type too large');
        // as the act begins: after that its words come up over the lower ones
        await stopAt(page, await page.locator('#gateway').evaluate((act) => act.getBoundingClientRect().top + window.scrollY));
        const names = await runsIn(page, STILL_NAMES);
        expect(names.length).toBeGreaterThan(3);
        expect(names.filter(({ inView }) => !inView).map(({ label }) => label)).toEqual([]);
        expect(await missesOnStill(page, 'gateway', names)).toEqual([]);
      });
    }

    if (!touch && !still && viewport.width >= 1024) {
      test('the rail keeps AA over every act, closed and open', async ({ page }) => {
        await openStill(page);
        const failures: string[] = [];
        for (const { id } of ACTS) {
          const [, rest] = await stopsIn(page, id);
          await stopAt(page, rest);
          await page.mouse.move(viewport.width / 2, viewport.height / 2);
          failures.push(...(await misses(page, `${id}, closed`, await ticksOf(page))));
          await page.mouse.move(viewport.width - 5, viewport.height / 2);
          await expect(page.locator('.act-rail-name').first()).toHaveCSS('opacity', '1');
          const names = await runsIn(page, RAIL);
          expect(names).toHaveLength(ACTS.length);
          failures.push(...(await misses(page, `${id}, open`, [...names, ...(await ticksOf(page))])));
        }
        expect(failures).toEqual([]);
      });
    }
  });
}
