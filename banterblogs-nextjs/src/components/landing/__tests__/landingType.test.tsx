import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LandingFilm } from '../LandingFilm';
import { LANDING_STYLESHEET } from '../landingStylesheet';

// The landing speaks in the site's type roles: display-96 for the headline,
// display-72 for the acts, the copy and label roles for the rest. No size,
// tracking or family of its own, and nothing under the 12px floor.

const DIR = path.join(process.cwd(), 'src', 'components', 'landing');
const sources = fs.readdirSync(DIR).filter((name) => name.endsWith('.tsx')).map((name) => [name, fs.readFileSync(path.join(DIR, name), 'utf8')] as const);
const page = document.createElement('div');
page.innerHTML = renderToStaticMarkup(<LandingFilm />);

describe('landing type', () => {
  it('sets the headline in the largest title role and every act in the next', () => {
    expect(page.querySelector('h1')!.className).toMatch(/\btext-display-96\b/);
    for (const heading of page.querySelectorAll('h2')) expect(heading.className, heading.textContent ?? '').toMatch(/\btext-display-72\b/);
  });

  it('uses roles only: no arbitrary size, weight, tracking or family', () => {
    for (const [name, source] of sources) {
      expect(source, name).not.toMatch(/(?<![\w-])(?:text-\[[\d.]+|tracking-|font-(?:display|bold|semibold|light|\[)|text-(?:xs|sm|base|lg|[2-9]?xl)(?![\w-]))/);
    }
    expect(LANDING_STYLESHEET.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/font-(?:size|family|weight)|letter-spacing/);
  });

  it('sets only roles at or above 12px', () => {
    const roles = new Set([...page.innerHTML.matchAll(/(?<![\w-])text-((?:display|heading|copy|label)-[\w-]+)/g)].map(([, role]) => role));
    expect(roles.size).toBeGreaterThan(3);
    for (const role of roles) expect(Number(/\d+/.exec(role)![0]), role).toBeGreaterThanOrEqual(12);
  });

  it('puts no gauge, coordinate or tracking label on the picture', () => {
    expect(page.textContent).not.toMatch(/\b(?:atlas \d|orbits?:|doppler|RA |DEC |lat|lon)\b/i);
  });
});
