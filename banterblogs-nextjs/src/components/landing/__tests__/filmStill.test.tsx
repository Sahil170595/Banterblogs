import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { ACTS } from '../acts';
import { FilmStill } from '../FilmStill';
import { PORTRAIT_QUERY } from '../filmGate';
import manifest from '../media.manifest.json';

// The stills are what every phone, crawler preview and reduced-motion visitor
// sees, and what everyone sees first. Ported from the old poster's test: the
// files are real, hashed and within budget, the markup is art-directed, and
// the first one is the LCP image.

const PUBLIC = path.join(process.cwd(), 'public');
const SRC = path.join(process.cwd(), 'src');
const LANDING = path.join(SRC, 'components', 'landing');
const HASH = /\.([0-9a-f]{8})\.(avif|webp)$/;
// Made for quality: with less, the clouds of the Milky Way are smudged and the gas about the hole is mud. The first act's
// still paints first on every visit
const LCP_BUDGET_BYTES = 400_000;
const STILL_BUDGET_BYTES = 600_000;
// only browsers without AVIF take these
const FALLBACK_BUDGET_BYTES = 900_000;
// a still narrower than this is soft: on a phone with three pixels to a CSS pixel, on a laptop with two
const MIN_LARGEST_WIDTH = { portrait: 1170, landscape: 2160 };
// what a phone with two pixels to a CSS pixel, and a window of a laptop with one, need no more than: the largest would cost them twice as much
const MIDDLE_WIDTH = { portrait: 780, landscape: 1440 };

type StillFile = { src: string; width: number; height: number; bytes: number };
type Still = { avif: StillFile[]; webp: StillFile[] };
type Clips = Partial<Record<'portrait' | 'landscape', { sources: { src: string }[] }>>;
type Entry = { rest: number; stills: Record<'portrait' | 'landscape', Still>; clip: Clips | null };
const acts = manifest.acts as unknown as Record<string, Entry>;
const files = Object.values(acts).flatMap(({ stills }) => Object.values(stills).flatMap(({ avif, webp }) => [...avif, ...webp]));

// what a module takes from another as more than a type: over several lines too, and what it loads later
const IMPORTED = /^(?:import|export)\s+(?!type\b)[^;'"]*?\bfrom '([^']+)'|\bimport\('([^']+)'\)/gm;

/** Every module of the site that the landing's client components bring to the browser, and which one asked for it. */
function clientModules(): Map<string, string> {
  const find = (base: string) => ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => base + end).find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  const found = new Map<string, string>();
  for (const name of fs.readdirSync(LANDING)) {
    const file = path.join(LANDING, name);
    if (/\.tsx?$/.test(name) && /^'use client';/.test(fs.readFileSync(file, 'utf8'))) found.set(file, 'the page');
  }
  // a Map also goes through what is added on the way
  for (const [file] of found) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const [, from, later] of fs.readFileSync(file, 'utf8').matchAll(IMPORTED)) {
      const name = from ?? later;
      const base = name.startsWith('@/') ? path.join(SRC, name.slice(2)) : name.startsWith('.') ? path.join(path.dirname(file), name) : null;
      const target = base && find(base);
      if (target && !found.has(target)) found.set(target, file);
    }
  }
  return found;
}

describe('the manifest', () => {
  it('holds pictures of the film, taken where each act rests now', () => {
    // when this fails: node scripts/render-landing-stills.mjs
    expect(manifest.provisional).toBe(false);
    for (const { id, rest } of ACTS) expect(acts[id].rest, id).toBe(rest);
  });

  it('draws the line between portrait and landscape where the script does', () => {
    // the client has its own copy of the query, so it does not have to load this file
    expect(manifest.orientations.portrait.media).toBe(PORTRAIT_QUERY);
  });

  it('stays on the server', () => {
    const modules = clientModules();
    // it does go through the client's modules, and to those that are loaded later
    for (const name of ['useFilm.ts', 'ClipPlayer.tsx', 'clipPlayback.ts']) expect([...modules.keys()]).toContain(path.join(LANDING, name));
    for (const name of ['media.ts', 'media.manifest.json']) expect(modules.get(path.join(LANDING, name)), name).toBeUndefined();
  });

  it('has a landscape and a portrait still for every act, and nothing else', () => {
    expect(Object.keys(acts)).toEqual(ACTS.map(({ id }) => id));
    for (const [id, { stills }] of Object.entries(acts)) {
      for (const [orientation, minWidth] of Object.entries(MIN_LARGEST_WIDTH)) {
        const still = stills[orientation as 'portrait' | 'landscape'];
        for (const format of ['avif', 'webp'] as const) {
          expect(still[format].at(-1)!.width, `${id} ${orientation} ${format}`).toBeGreaterThanOrEqual(minWidth);
          expect(still[format].map(({ width }) => width)).toContain(MIDDLE_WIDTH[orientation as 'portrait' | 'landscape']);
          expect(still[format].every(({ width, height }) => (orientation === 'portrait' ? height > width : width > height))).toBe(true);
        }
      }
    }
  });

  it('lists exactly the files that are served, and nothing else is left in their folder', () => {
    const clips = Object.values(acts).flatMap(({ clip }) => Object.values(clip ?? {}).flatMap(({ sources }) => sources));
    const served = fs.readdirSync(path.join(PUBLIC, 'landing', 'film'));
    expect([...files, ...clips].map(({ src }) => path.posix.basename(src)).sort()).toEqual(served.sort());
  });
});

describe('the files', () => {
  it('are named after their content, so they can be cached for good', () => {
    for (const { src, bytes } of files) {
      const data = fs.readFileSync(path.join(PUBLIC, src));
      expect(data.length, src).toBe(bytes);
      expect(HASH.exec(src)?.[1], src).toBe(createHash('sha256').update(data).digest('hex').slice(0, 8));
    }
  });

  it('are the pictures the manifest describes', async () => {
    for (const { src, width, height } of files) {
      const meta = await sharp(path.join(PUBLIC, src)).metadata();
      expect([meta.width, meta.height], src).toEqual([width, height]);
      expect(meta.hasAlpha, src).toBe(false);
    }
  });

  it('stay inside their budgets', () => {
    for (const [id, { stills }] of Object.entries(acts)) {
      for (const { avif, webp } of Object.values(stills)) {
        for (const { src, bytes } of avif) expect(bytes, src).toBeLessThanOrEqual(id === 'open' ? LCP_BUDGET_BYTES : STILL_BUDGET_BYTES);
        for (const { src, bytes } of webp) expect(bytes, src).toBeLessThanOrEqual(FALLBACK_BUDGET_BYTES);
      }
    }
  });
});

describe('the markup', () => {
  const dom = (id: string, first = false) => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<FilmStill act={id as never} first={first} />);
    return host;
  };
  let still: HTMLElement;
  beforeAll(() => {
    still = dom('echo');
  });

  it('offers portrait then landscape, AVIF then WebP, each file by its width', () => {
    const sources = [...still.querySelectorAll('source')].map((source) => [source.media || null, source.type]);
    expect(sources).toEqual([
      [manifest.orientations.portrait.media, 'image/avif'],
      [manifest.orientations.portrait.media, 'image/webp'],
      [null, 'image/avif'],
    ]);
    const img = still.querySelector('img')!;
    expect(img.getAttribute('srcset')).toBe(acts.echo.stills.landscape.webp.map(({ src, width }) => `${src} ${width}w`).join(', '));
    for (const el of still.querySelectorAll('source, img')) {
      // as wide as the view, or wider where covering its height takes more
      const covers = Math.ceil((Number(el.getAttribute('width')) / Number(el.getAttribute('height'))) * 100);
      expect(el.getAttribute('sizes')).toBe(`max(100vw, ${covers}vh)`);
      expect(Number(el.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(el.getAttribute('height'))).toBeGreaterThan(0);
    }
  });

  it('is decoration: the words are in the section', () => {
    expect(still.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
    expect(still.querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('loads later acts only when the reader nears them, behind everything else', () => {
    const img = still.querySelector('img')!;
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('fetchpriority')).toBe('low');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(still.querySelector('link')).toBeNull();
  });

  it('loads the first act at once and preloads the file its viewport shows, with high priority', () => {
    const first = dom('open', true);
    const img = first.querySelector('img')!;
    expect(img.getAttribute('loading')).not.toBe('lazy');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    // a synchronous decode held first paint back 24-40 ms
    expect(img.getAttribute('decoding')).toBe('async');
    const preloads = [...first.querySelectorAll('link[rel="preload"]')];
    expect(preloads.map((link) => [link.getAttribute('as'), link.getAttribute('type'), link.getAttribute('fetchpriority')])).toEqual([
      ['image', 'image/avif', 'high'],
      ['image', 'image/avif', 'high'],
    ]);
    const [portrait, landscape] = preloads.map((link) => link.getAttribute('media'));
    expect(portrait).toBe(manifest.orientations.portrait.media);
    // the two never both match, so one file is preloaded, not two
    expect(landscape).toBe(`not all and ${manifest.orientations.portrait.media}`);
    for (const [index, orientation] of (['portrait', 'landscape'] as const).entries()) {
      expect(preloads[index].getAttribute('imagesrcset')).toBe(acts.open.stills[orientation].avif.map(({ src, width }) => `${src} ${width}w`).join(', '));
      // another size could pick another file, and both would download
      const source = [...first.querySelectorAll('source[type="image/avif"]')].find((one) => Boolean((one as HTMLSourceElement).media) === (orientation === 'portrait'))!;
      expect(preloads[index].getAttribute('imagesizes')).toBe(source.getAttribute('sizes'));
    }
  });
});
