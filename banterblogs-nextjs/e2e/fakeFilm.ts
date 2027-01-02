import { expect, type Page } from '@playwright/test';
import { ACTS, FILM_LENGTH } from '../src/components/landing/acts';
import { thisSite } from '../src/components/landing/film/acts/thisSite';
import type { GpuAnswer } from '../src/components/landing/film/engine/wake';
import type { FilmLabel, FilmOptions, FilmPlate } from '../src/components/landing/film/types';
import { uAtScreens } from '../src/components/landing/pace';
import { PAST_A_RESET, scrollToU, settle } from './landing';

// The landing's film, stood in for by one that needs no GPU: it keeps the
// createFilm contract (film/types.ts), eases after the scroll and waits for its
// machines as the real one does, and fills its canvas with one colour. The page around it is the real
// production page, so what is tested is its stylesheet and its script. It is
// put in place of the engine's own chunk, in the shape Turbopack gives one.

const CHUNKS = '**/_next/static/chunks/*.js*';
/** where a module starts in a built chunk: its id, and what it calls its own scope */
const MODULE_START = /(\d{3,}),(\w+)=>\{/g;
const ENGINE_EXPORT = /\b(\w+)\.s\(\["createFilm"/;
/** The id of the module that exports createFilm, if it is in this chunk: the last one to start before that. */
function engineModule(chunk: string): string | undefined {
  const exported = ENGINE_EXPORT.exec(chunk);
  if (!exported) return undefined;
  const starts = [...chunk.slice(0, exported.index).matchAll(MODULE_START)];
  return starts.filter(([, , scope]) => scope === exported[1]).at(-1)?.[1];
}
const fakeChunk = (id: string) =>
  `(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push([document.currentScript,${id},m=>{m.s(["createFilm",0,options=>window.makeFakeFilm(options)])}]);`;

/**
 * The page gives an idle moment, steady frames and the fade two seconds each at most (afterLoad.ts, filmWarmup.ts,
 * filmRun.ts): longer than an expectation waits, and on a busy machine the full browser takes most of it.
 */
const LIVE_WITHIN_MS = 10_000;

/** flat, and not a colour of the page */
export const FAKE_FILM_COLOR = 'rgb(32, 48, 64)';

export interface FakeFilm {
  /** the position its last frame showed */
  u: number;
  /** settable: how far its machines are in */
  through: number;
  size: [width: number, height: number, density: number];
  /** the last position it was sent to at once */
  jumped: number | null;
  /** settable: the roll call's names, and the plate under the pointer once the archive answers it */
  labels: readonly FilmLabel[];
  plate: FilmPlate | null;
  /** what the page has told it of the pointer and of clicks, in order */
  told: [what: 'pointAt' | 'flyAt' | 'light', value: unknown][];
  /** it stops for good, whatever the reason */
  stop(): void;
}

type FakeWindow = Window & {
  fakeFilm?: FakeFilm;
  makeFakeFilm?: (options: FilmOptions) => unknown;
  /** what the canvas says when it is asked */
  isContextLost?: boolean;
};

/** where the fake's nine machines stand in the roll call: three rows of three, clear of the edges */
export const FAKE_LABELS: readonly FilmLabel[] = ACTS.flatMap(({ system }) => system ?? []).map((id, index) => ({
  id,
  x: 0.2 + 0.3 * (index % 3),
  y: 0.25 + 0.16 * Math.floor(index / 3),
  opacity: 1,
}));

/** a plate of the archive, with room under it for its label */
export const FAKE_PLATE: FilmPlate = {
  index: 47,
  corners: [
    { x: 0.55, y: 0.6 },
    { x: 0.65, y: 0.6 },
    { x: 0.66, y: 0.75 },
    { x: 0.54, y: 0.75 },
  ],
};
const ON_THE_PLATE = { x: 0.6, y: 0.7 };

/** where the film waits once everything up to `to` is in: with that act's words up (film/engine/readiness.ts) */
const WAITS: readonly (readonly [to: number, u: number])[] = ACTS.map(({ caption: [shown, gone], to }) => [to, shown <= 0 ? 0 : (shown + Math.min(gone, to)) / 2]);

/** Serves the fake for this page's film; call it before the page is opened. */
export async function serveFakeFilm(page: Page): Promise<void> {
  await page.route(CHUNKS, async (route) => {
    const response = await route.fetch(PAST_A_RESET);
    const id = engineModule(await response.text());
    await route.fulfill(id ? { contentType: 'application/javascript', body: fakeChunk(id) } : { response });
  });
  await page.addInitScript(
    ({ labels, length, color, waits, rollCall: [rollFrom, rollTo], archive: [archiveFrom] }) => {
      const page = window as FakeWindow;
      // the page asks for a GPU and a capable machine; CI has neither. A worker asks first (film/engine/wake.ts), and the
      // canvas says whether it has lost its context
      const answer: GpuAnswer = 'ready';
      window.Worker = class {
        onmessage: ((event: MessageEvent) => void) | null = null;
        constructor() {
          queueMicrotask(() => this.onmessage?.(new MessageEvent('message', { data: answer })));
        }
        terminate() {}
      } as unknown as typeof Worker;
      const getContext = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, options?: unknown) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
        return kind === 'webgl2' ? { isContextLost: () => page.isContextLost === true } : getContext.call(this, kind, options);
      } as typeof HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
      Object.defineProperty(navigator, 'deviceMemory', { value: 8 });

      const EASE = 0.25;
      const ARRIVED = 1e-4;
      /** frames after which a film that is told to hold still has nothing more to draw */
      const STANDS = 25;
      page.makeFakeFilm = async ({ canvas, onReady, onContextLost, onFrame }) => {
        const brush = canvas.getContext('2d')!;
        let target = 0;
        let drawing = true;
        let paused = false;
        let stood = 0;
        let disposed = false;
        const film: FakeFilm = { u: 0, through: length, size: [0, 0, 0], jumped: null, labels, plate: null, told: [], stop: onContextLost };
        page.fakeFilm = film;
        const limit = () => (film.through >= length ? length : (waits.findLast(([to]) => to <= film.through)?.[1] ?? 0));
        const draw = () => {
          if (disposed) return;
          requestAnimationFrame(draw);
          const goal = Math.min(target, limit());
          stood = film.u === goal ? stood + 1 : 0;
          if (!drawing || (paused && stood > STANDS)) return;
          film.u += (goal - film.u) * EASE;
          if (Math.abs(goal - film.u) < ARRIVED) film.u = goal;
          brush.fillStyle = color;
          brush.fillRect(0, 0, canvas.width, canvas.height);
          onFrame({
            u: film.u,
            labels: film.u >= rollFrom && film.u < rollTo ? film.labels : [],
            plate: film.u >= archiveFrom ? film.plate : undefined,
          });
        };
        requestAnimationFrame(draw);
        queueMicrotask(() => onReady({ through: film.through }));
        return {
          setTarget: (u: number) => void (target = u),
          jump: (u: number) => {
            target = film.jumped = u;
            film.u = Math.min(u, limit());
            stood = 0;
          },
          setPaused: (isPaused: boolean) => {
            paused = isPaused;
            stood = 0;
          },
          setPointer: () => undefined,
          pointAt: (point: unknown) => void film.told.push(['pointAt', point]),
          flyAt: (plate: unknown) => void film.told.push(['flyAt', plate]),
          light: (id: unknown) => void film.told.push(['light', id]),
          resize: (width: number, height: number, density: number) => {
            film.size = [width, height, density];
            stood = 0;
            canvas.width = width * density;
            canvas.height = height * density;
          },
          pause: () => void (drawing = false),
          resume: () => void (drawing = true),
          dispose: () => void (disposed = true),
          readyThrough: () => film.through,
        };
      };
    },
    {
      labels: FAKE_LABELS,
      length: FILM_LENGTH,
      color: FAKE_FILM_COLOR,
      waits: WAITS,
      rollCall: ACTS.filter(({ id }) => id === 'gateway').map(({ from, to }) => [from, to] as const)[0],
      // the plates can be picked once the floor lies flat, a little before the last act comes to rest
      archive: ACTS.filter(({ id }) => id === 'this-site').map(({ from, to }) => [from + thisSite.hall.live[1] * (to - from)] as const)[0],
    },
  );
}

export const film = {
  /** the film is over the stills and its fade has ended */
  live: (page: Page) => expect(page.locator('[data-landing]'), 'the film never went live: is e2e/fakeFilm.ts still in the shape of a built chunk?').toHaveAttribute('data-film', 'live', { timeout: LIVE_WITHIN_MS }),
  /** the film shows where the page is scrolled to */
  settled: (page: Page) =>
    expect
      .poll(async () => {
        const { u, screens } = await page.evaluate(() => ({ u: (window as FakeWindow).fakeFilm!.u, screens: window.scrollY / window.innerHeight }));
        return Math.abs(u - uAtScreens(screens));
      })
      .toBeLessThan(0.005),
  read: (page: Page) => page.evaluate(() => ({ ...(window as FakeWindow).fakeFilm! })),
  /**
   * How far its machines are in: less than the act on screen hands the page back to the stills. The page asks when it
   * moves, so it is told that it has.
   */
  reaches: (page: Page, through: number) =>
    page.evaluate((u) => {
      (window as FakeWindow).fakeFilm!.through = u;
      window.dispatchEvent(new Event('scroll'));
    }, through),
  names: (page: Page, labels: readonly FilmLabel[]) => page.evaluate((next) => void ((window as FakeWindow).fakeFilm!.labels = next), labels),
  picks: (page: Page, plate: FilmPlate | null) => page.evaluate((next) => void ((window as FakeWindow).fakeFilm!.plate = next), plate),
  /** it stops with its context in hand, so there is none on this visit any more */
  fails: (page: Page) => page.evaluate(() => (window as FakeWindow).fakeFilm!.stop()),
  /** the browser takes the graphics context away */
  losesContext: (page: Page) =>
    page.evaluate(() => {
      const page = window as FakeWindow;
      page.isContextLost = true;
      page.fakeFilm!.stop();
    }),
  /** and gives it back, for another film on the same canvas */
  getsContextBack: (page: Page) =>
    page.evaluate(() => {
      (window as FakeWindow).isContextLost = false;
      document.querySelector('.landing-stage canvas')!.dispatchEvent(new Event('webglcontextrestored'));
    }),
};

/** brings the page and the film over it to u */
export async function goTo(page: Page, u: number): Promise<void> {
  await scrollToU(page, u);
  await settle(page);
  await film.settled(page);
  await settle(page);
}

/** Puts the pointer on the archive's floor, where the film then finds FAKE_PLATE. Returns the plate's link, and how to click it. */
export async function pointAtPlate(page: Page) {
  const { width, height } = page.viewportSize()!;
  const [x, y] = [ON_THE_PLATE.x * width, ON_THE_PLATE.y * height];
  await film.picks(page, null);
  await settle(page);
  await page.mouse.move(x, y);
  await film.picks(page, FAKE_PLATE);
  const link = page.locator('[data-plate-link][data-picked] a');
  await expect(link).toHaveAttribute('href', /^\/reports\//);
  return { point: ON_THE_PLATE, href: (await link.getAttribute('href'))!, click: () => page.mouse.click(x, y) };
}
