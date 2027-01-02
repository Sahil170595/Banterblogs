// The roll call's part of the landing's sheet: over its still, and inside the
// film layout.
//
// The list and the heading stand in opposite corners: the gateway and those who
// call it are on the left of the picture. Once the film has the words each name
// moves to its own machine, out of a list that keeps its room, and brings a short
// line back to it, a dark edge to its letters, and the part it plays in the sentence.
// filmRollCall.ts sets every variable here.

import { FILM_LAYOUT_QUERY, PORTRAIT_QUERY } from './filmGate';
import { COLUMN_STYLES, HEADING_TYPE } from './rollCallRoom';
import { STILL_WINDOW, STORY_ENDS } from './rollCallStill';

const LIVE = '.landing[data-words="film"]';
/** Dark round every letter, a few px wide: near ones on top of each other, for no star may shine through between two letters. */
const LETTERS_IN_THE_DARK = ['0 0 1px', '0 0 2px', '0 0 3px', '0 0 3px', '0 0 5px', '0 0 5px', '0 0 8px', '0 0 12px'].map((blur) => `${blur} hsl(var(--background))`).join(', ');

/** Where the still is the upright one, and no film is ever laid over it. */
export const UPRIGHT_STILL = `${PORTRAIT_QUERY} and (not (${FILM_LAYOUT_QUERY}))`;
/**
 * Where the names fit on that. They stand at fixed shares of the picture, and their type grows with the browser's own text
 * size, as a rem does here: in less, the longest run into each other and off the edge.
 */
export const NAMES_FIT = '(min-width: 22rem)';
/** How wide the still is for its height. It fills the view, from its top (actStyles.ts). */
const STILL_SHAPE = (STILL_WINDOW.width / STILL_WINDOW.height).toFixed(5);

/**
 * An upright still names the story itself: each name lies on the picture, where the machine is in every window, and is the
 * link. The words begin under it all, so a low view scrolls to the last of them. Where the names do not fit, all nine are
 * in the list.
 */
const STORY_STYLES = `
.still-names { display: none; }
@media ${UPRIGHT_STILL} {
  .act[data-act="gateway"] { --still: max(100vw, 100lvh * ${STILL_SHAPE}); }
  /* a sheet of paper is upright too, and has no still */
  @media screen and ${NAMES_FIT} {
    .still-names { display: block; left: calc(50% - var(--still) / 2); width: var(--still); aspect-ratio: ${STILL_SHAPE}; text-shadow: ${LETTERS_IN_THE_DARK}; }
    /* for the keyboard and a screen reader, which the picture's names are not there for */
    .roll-call [data-in-still]:not(:focus-within) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  }
  /* the last act's still is over them, and lets a tap through */
  .act[data-act="gateway"]:has(+ .act [data-shown="true"]) .still-names a { pointer-events: none; }

  .act[data-act="gateway"] .act-track { pointer-events: none; }
  .act[data-act="gateway"] .act-copy { pointer-events: auto; }
  .act-text[data-act-text="gateway"] { padding-top: calc(var(--still) * ${STORY_ENDS}); }
  /* no shade on the gateway's feet, nor on the lowest name; the second is the backing where the type has little room (actStyles.ts) */
  .act-text[data-act-text="gateway"] .act-shade { top: calc(var(--still) * ${STORY_ENDS} - 2rem); background: linear-gradient(transparent, hsl(var(--background)) 3rem); }
  .act[data-act="gateway"] .act-text .act-copy::before { top: -2rem; }

  /* the others in a line or two */
  .roll-call { display: flex; flex-wrap: wrap; column-gap: 1rem; border-top: 1px solid hsl(var(--foreground) / 0.2); }
  .roll-call li { border: 0; }
}
`;

/** Over a wide still: one shade for heading and list would lie over the gateway, the phone and the dishes too. */
export const ROLL_CALL_STILL_STYLES = `
.roll-call { position: relative; }
${STORY_STYLES}
/* the list's own backing */
.roll-call::before { content: ""; position: absolute; z-index: -1; }

/* the heading above the list, at the left */
@media (min-aspect-ratio: 4/5) and (max-width: 1023px) {
  /* clip: the list's backing goes on to the edge of the view, and past it on a phone */
  .act-text[data-act-text="gateway"] { overflow-x: clip; }
  .roll-call::before { inset: -2rem -5.5rem -5rem -2rem; background: linear-gradient(to top, hsl(var(--background) / 0.88) 80%, transparent); }
}
@media (min-aspect-ratio: 4/5) and (min-width: 768px) and (min-height: 520px) {
  .act-text[data-act-text="gateway"] .act-shade { inset: auto auto -12svh 0; width: 40rem; height: calc(36rem + 12svh); background: radial-gradient(100% 100% at 0 100%, hsl(var(--background) / 0.92) 50%, transparent); }
}
/* side by side: a corner each, as in the film; the heading's is larger, for it scrolls over the next still's bright sky */
@media (min-aspect-ratio: 4/5) and (min-width: 1024px) {
  .act-text[data-act-text="gateway"] { justify-content: flex-end; }
  .act-text[data-act-text="gateway"] .act-shade { inset: auto 0 -12svh auto; width: 54rem; height: calc(34rem + 12svh); background: radial-gradient(100% 100% at 100% 100%, hsl(var(--background) / 0.92) 42%, transparent); }
  .roll-call::before { inset: -11rem -20rem -3.5rem -2rem; background: radial-gradient(100% 100% at 0 100%, hsl(var(--background) / 0.92) 78%, transparent); }
}
${COLUMN_STYLES}
`;

export const ROLL_CALL_STYLES = `
  /* a name stays in the view, but its line goes on to its machine: once the
     words are not pinned to the view any more, that would make the page wider */
  .act-text[data-act-text="gateway"] { overflow-x: clip; }
  .roll-call :is(li, a) { position: relative; }
  /* until its names have left it */
  .roll-call::before { inset: -5rem -2rem -24rem; background: linear-gradient(to top, hsl(var(--background) / 0.88) 80%, transparent); }
  ${LIVE} .roll-call::before { opacity: 0; }
  ${LIVE} .roll-call a {
    width: fit-content;
    transform: translate(var(--x, 0px), var(--y, 0px));
    opacity: var(--named, 0);
  }
  /* the frame goes round the name alone: the line under it is close, and wider */
  ${LIVE} .roll-call a:focus-visible { opacity: 1; outline: none; box-shadow: none; }
  ${LIVE} .roll-call a:focus-visible::after { content: ""; position: absolute; inset: 27% -4px; outline: 2px solid hsl(var(--primary)); }

  /* Stars stand behind some of the names. The dark follows the letters and goes no further: a patch
     of it would wipe out the stars, and look like a thumb mark. */
  .roll-call a, .roll-role, .roll-call-core { text-shadow: ${LETTERS_IN_THE_DARK}; }
  ${LIVE} .roll-call a::before { content: ""; position: absolute; top: 50%; left: 50%; width: 1px; height: 1px; background: currentColor; opacity: 0.6; pointer-events: none; transform-origin: 0 50%; transform: translate(var(--lead-x, 0px), var(--lead-y, 0px)) rotate(var(--lead-turn, 0rad)) scaleX(var(--lead, 0)); }
  ${LIVE} .roll-call [data-lit] a { color: hsl(var(--primary)); }

  /* A row keeps its place in the list, so it lets the pointer through: only a
     name that can be seen is pressed, where it is seen. The machine that is
     pointed at is part of its link, under every other name. */
  ${LIVE} .roll-call li { border-color: transparent; pointer-events: none; }
  ${LIVE} .act-text:not([data-away]) .roll-call [data-named] a { pointer-events: auto; }
  ${LIVE} .roll-call li:not([data-lit]) a { z-index: 1; }
  ${LIVE} .roll-call [data-lit] .roll-hit {
    position: absolute;
    top: 50%;
    left: 50%;
    width: var(--hit, 0px);
    height: var(--hit, 0px);
    border-radius: 50%;
    transform: translate(var(--hit-x, 0px), var(--hit-y, 0px)) translate(-50%, -50%);
  }

  .roll-role { display: block; position: absolute; z-index: 1; top: 50%; left: 0; margin-top: 0.5rem; white-space: nowrap; opacity: 0; pointer-events: none; }
  ${LIVE} .roll-call .roll-role { opacity: var(--named, 0); transform: translate(calc(var(--x, 0px) + var(--role-x, 0px)), var(--y, 0px)); }
  .roll-call-core { display: block; position: absolute; z-index: 2; top: 0; left: 0; text-align: center; white-space: nowrap; opacity: 0; pointer-events: none; }
  /* in the black disc, which has nothing else in it */
  ${LIVE} .roll-call-core { opacity: var(--named, 0); transform: translate(var(--x, 0px), var(--y, 0px)) translate(-50%, -50%); }
  /* in the lowest window that has room for one line */
  @media (min-aspect-ratio: 4/5) and (max-height: 36rem) { .roll-call-core span { display: none; } }

  /* what the film has not told yet waits, still easy to read */
  ${LIVE} .roll-call-told [data-told="false"] { opacity: 0.5; }
  html[data-motion="on"] .roll-call-told span { transition: opacity var(--duration-reveal) var(--ease-standard); }

  /* in an upright window the heading goes to the bottom, and the list's room above it */
  .roll-call-words { flex-flow: column-reverse; align-items: stretch; }
  .roll-call-heading { position: relative; z-index: 2; }
  .act-text[data-act-text="gateway"] .act-shade { inset: auto 0 0; height: 24rem; background: linear-gradient(to top, hsl(var(--background) / 0.88) 30%, transparent); }
  @media (min-aspect-ratio: 4/5) {
    /* a short window's heading leaves the machines their room */
    .act-text[data-act-text="gateway"] { --type-display-72: ${HEADING_TYPE}; }
    .roll-call-words { flex-flow: row-reverse; justify-content: space-between; align-items: end; }
    .act-text[data-act-text="gateway"] .act-shade { inset: auto 0 0 auto; width: 48rem; height: 34rem; background: radial-gradient(100% 100% at 100% 100%, hsl(var(--background) / 0.92) 30%, transparent); }
    .roll-call::before { inset: -11rem -20rem -3.5rem -2rem; background: radial-gradient(100% 100% at 0 100%, hsl(var(--background) / 0.92) 78%, transparent); }
  }
`;
