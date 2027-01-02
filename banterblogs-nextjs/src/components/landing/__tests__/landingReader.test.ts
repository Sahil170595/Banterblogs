import { describe, expect, it } from 'vitest';
import { FILM_LAYOUT_QUERY } from '../filmGate';
import { CSS, blockAfter, outsideFilm, rule } from './landingSheet';

// The landing's sheet as its reader may have it: in the system's own colours,
// and on paper. In a browser it is e2e/landingReader.spec.ts.

describe('the reader’s own colours', () => {
  it('draw the rail’s ticks, which are a background and nothing else, and tell the current one', () => {
    const forced = blockAfter(CSS, '@media (forced-colors: active)');
    expect(rule(forced, '.act-rail-tick')).toMatch(/forced-color-adjust:\s*none;\s*background:\s*CanvasText;\s*outline:\s*1px solid Canvas/);
    expect(rule(forced, '.act-rail a[aria-current] .act-rail-tick')).toMatch(/background:\s*Highlight/);
  });
});

describe('the page on paper', () => {
  const print = blockAfter(CSS, '@media print');

  it('is black on white, whether the reader has backgrounds printed or not', () => {
    // everything here takes its background from the one colour
    expect(rule(print, 'html:has(.landing)')).toMatch(/--background:\s*0 0% 100%;\s*color-scheme:\s*light/);
    for (const words of ['body:has(.landing) header *', '.landing .act-copy *']) expect(rule(print, words), words).toMatch(/color:\s*black;[^}]*transition:\s*none/);
    expect(rule(print, 'main:has(.landing)::after')).toMatch(/display:\s*none/);
  });

  it('has nothing of the film’s: no name away from its list, no sentence half told', () => {
    expect(CSS).not.toContain(`@media ${FILM_LAYOUT_QUERY}`);
    for (const state of ['data-told', 'data-words', 'data-named']) expect(outsideFilm, state).not.toContain(state);
  });
});
