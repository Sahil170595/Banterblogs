import type { CSSProperties } from 'react';
import { compactCss } from '@/lib/compactCss';
import { CAPTION_FADE, CAPTION_RISE, STILL_DISSOLVE, type Act } from './acts';
import { ACT_STYLES } from './actStyles';
import { FILM_LAYOUT_STYLES } from './filmLayoutStyles';
import { OUTPUT_STYLES } from './outputStyles';
import { screensAt } from './pace';

// The landing's own sheet, served inline with the page so the other routes
// never load it. It decides every height and every position; scripts only
// ever change opacity and transform.
//
// Two layouts of one document: a screen per act with the words scrolling over
// its still (actStyles.ts), and, by FILM_LAYOUT_QUERY, acts as long as the
// film's with the words standing still over it (filmLayoutStyles.ts).
//
// Without a script the default layout still works: each still slides up over
// the last with its section, like a page turning.

/** a hundredth of a pixel on any screen */
const PLACES = 5;
const inScreens = (u: number) => Number(screensAt(u).toFixed(PLACES));

/** an act's numbers, in screens of scroll, for the calc()s below */
export function actStyle(act: Act): CSSProperties {
  return {
    '--from': inScreens(act.from),
    '--to': inScreens(act.to),
    '--in': inScreens(act.caption[0]),
    '--out': inScreens(act.caption[1]),
    '--rest': inScreens(act.rest),
    // the core's name sits inside the shadow, so it only fades
    ...(act.captionSide === 'core' ? { '--rise': 0 } : {}),
  } as CSSProperties;
}

export const LANDING_STYLESHEET = `
.landing {
  --fade: ${CAPTION_FADE};
  --rise: ${CAPTION_RISE};
  --dissolve: ${STILL_DISSOLVE};
  /* the acts' titles step under the headline (text-display-96) at every size */
  --type-display-72: min(2.5rem, 11vw);
  position: relative;
  isolation: isolate;
  background: hsl(var(--background));
}

/* no wider than the sky the picture leaves beside its machine */
@media (min-width: 768px) {
  .landing { --type-display-96: min(clamp(3.5rem, 5.6vw, 6rem), 10.5svh); --type-display-72: min(clamp(3.25rem, 4.4vw, 4.5rem), 13svh); }
}

/* the header floats over the picture; this is its backing */
.landing-header-shade {
  position: fixed;
  inset: 0 0 auto;
  z-index: 4;
  /* the header is of one height at every text size; only the mark in it grows */
  height: max(112px, 5.5rem);
  pointer-events: none;
  background: linear-gradient(hsl(var(--background) / 0.92), hsl(var(--background) / 0.78) 42%, hsl(var(--background) / 0.32) 72%, transparent);
}

/* on a phone the words themselves scroll under the mark: it hides them */
@media (max-width: 767px) {
  .landing-header-shade { background: linear-gradient(hsl(var(--background)) 48%, hsl(var(--background) / 0.4) 74%, transparent); }
}

/* the last act flies through lettered plates, and they pass right under it:
   there it is darker. The rail knows the act, at every size. */
.landing-header-shade::before {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(hsl(var(--background) / 0.9) 45%, transparent 80%);
  opacity: 0;
}

/* the canvas, and what lies over its plates: nothing of them outside the film layout */
.landing-stage, .plate-layer, .paint-ahead { display: none; }
${ACT_STYLES}${FILM_LAYOUT_STYLES}${OUTPUT_STYLES}`;

export const LANDING_CSS = compactCss(LANDING_STYLESHEET);
/** React's key for the sheet, and its rank: after Next's linked sheets */
export const LANDING_STYLE_HREF = 'landing-film';
export const LANDING_STYLE_PRECEDENCE = 'component';
