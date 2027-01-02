import { FILM_LAYOUT_QUERY } from '../filmGate';
import { LANDING_STYLESHEET } from '../landingStylesheet';

// The landing's sheet for the tests that read it: without its comments, and in
// the three parts that tell the layouts apart.

export const CSS = LANDING_STYLESHEET.replace(/\/\*[\s\S]*?\*\//g, '');

/** the body of the block whose prelude is `prelude`, from `at` on */
export function blockAfter(css: string, prelude: string, at = 0): string {
  const start = css.indexOf(prelude, at);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  return '';
}

/** declarations of every rule whose selector list names `selector` */
export const rule = (css: string, selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(/,(?![^(]*\))/).some((s) => s.trim() === selector))
    .map(([, , body]) => body)
    .join(';');

export const TIMELINE_GATE = '@supports (animation-timeline: scroll())';
/** never on paper: a wide sheet fits the query as well */
export const FILM_LAYOUT = `@media screen and ${FILM_LAYOUT_QUERY}`;
export const film = blockAfter(CSS, FILM_LAYOUT);
export const timelines = blockAfter(CSS, TIMELINE_GATE);
export const outsideFilm = CSS.replace(film, '').replace(timelines, '');
