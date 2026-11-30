import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LandingPage from '@/app/page';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { ACCEPTED, PUBLIC_PREPRINTS } from '@/lib/papers';
import { LandingClose } from '../LandingClose';
import { TRACK_ATTRIBUTE } from '../scrollPath';
import { STAR_SYSTEMS } from '../systems';

// The landing ends in a short, quiet section that leads into the site, after
// the scroll tour (or the one-screen poster), closed the way the interior
// pages close (OnwardLinks).

const DESTINATIONS = ['/reports', '/papers', '/platform', '/projects', '/work'];
const ROOT = process.cwd();
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('landing close', () => {
  const close = doc(renderToStaticMarkup(<LandingClose />));
  const section = close.querySelector('section')!;
  const text = section.textContent ?? '';

  it('is a labelled section with a heading, leading to the archive, papers, platform, projects and work', () => {
    const heading = section.querySelector('h2')!;
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    const links = [...section.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(links).toEqual(DESTINATIONS);
  });

  // the landing's header is transparent: over this section its nav had nothing behind it
  it('carries the header a surface: a bar the height of the header that sticks under it while the section is on screen', () => {
    const bar = section.firstElementChild!;
    expect(bar.className).toContain('landing-close-bar');
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.textContent).toBe('');
    const css = fs.readFileSync(path.join(ROOT, 'src', 'app', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.landing-close-bar \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/position:\s*sticky/);
    expect(rule).toMatch(/top:\s*0/);
    expect(rule).toMatch(/height:\s*var\(--landing-header-height\)/);
    // near-opaque, and no in-flow blur (the backdrop ratchet in designTokens.test.ts)
    expect(Number(/background:\s*hsl\(var\(--background\) \/ ([\d.]+)\)/.exec(rule)?.[1])).toBeGreaterThanOrEqual(0.9);
    expect(rule).not.toMatch(/backdrop-filter/);
    // under the header (z-50), over the section's own content
    expect(Number(/z-index:\s*(\d+)/.exec(rule)?.[1])).toBeLessThan(50);
  });

  it('links through IntentLink, never a viewport-prefetching Link', () => {
    const source = fs.readFileSync(path.join(ROOT, 'src', 'components', 'galactic', 'LandingClose.tsx'), 'utf8');
    expect(source).toMatch(/OnwardLinks|<IntentLink\b/);
    expect(source).not.toMatch(/from ['"]next\/link['"]/);
  });

  it('reads the live counts, never typed numbers', () => {
    // longest first, so a short count never eats part of a long one; two
    // counts may read the same
    const counts = new Set([MEASUREMENTS.DISPLAY, REPORTS.DISPLAY, String(ACCEPTED.length), String(PUBLIC_PREPRINTS.length), String(STAR_SYSTEMS.length)]);
    let rest = text;
    for (const count of counts) {
      expect(rest).toContain(count);
      rest = rest.split(count).join('');
    }
    // every figure the section prints is one of them
    expect(rest).not.toMatch(/\d/);
  });

  it('keeps plain sentence-case copy: no em-dash labels, no exclamations', () => {
    expect(text).not.toMatch(/[—!]/);
    const titles = [...section.querySelectorAll('a')].map((link) => link.textContent?.trim() ?? '');
    for (const title of titles) expect(title.slice(1), title).toBe(title.slice(1).toLowerCase());
    const heading = section.querySelector('h2')!.textContent ?? '';
    expect(heading.slice(1)).toBe(heading.slice(1).toLowerCase());
  });
});

describe('landing page', () => {
  it('ends in the close, after the hero’s scroll track', () => {
    const page = doc(renderToStaticMarkup(<LandingPage />));
    const track = page.querySelector(`[${TRACK_ATTRIBUTE}]`)!;
    const close = page.querySelector('section[aria-labelledby]')!;
    expect(track).not.toBeNull();
    expect(close).not.toBeNull();
    expect(track.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(track.contains(close)).toBe(false);
  });

  it('no longer describes itself as a page without scroll', () => {
    const source = fs.readFileSync(path.join(ROOT, 'src', 'app', 'page.tsx'), 'utf8');
    expect(source).not.toMatch(/no scroll/i);
  });
});
