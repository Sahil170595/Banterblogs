import { ACT_RAIL_STYLES } from './actRailStyles';
import { ROLL_CALL_STILL_STYLES, UPRIGHT_STILL } from './rollCallStyles';

// The acts in the landing's sheet as they are by default: a section is one
// screen, or its content if that is taller. Its still is pinned behind it and
// its words scroll over that, on a shade of their own. What the film layout
// changes of it is in filmLayoutStyles.ts.

export const ACT_STYLES = `
/* the negative margin cancels html's scroll-padding, which keeps anchored
   headings off the header: an act is a full screen */
.act {
  position: relative;
  display: grid;
  min-height: max(100svh, 35rem);
  scroll-margin-top: -5.5rem;
}

/* A browser restores a position by the element it was at. A section never
   moves in the page; a still does, as a script wakes it, and so do pinned
   words: held to either, a reload landed up to a screen away. (Held to none,
   it glides there from the top: html scrolls smoothly.) */
.act > * { overflow-anchor: none; }

.act-still {
  position: absolute;
  inset: 0 0 auto;
  height: calc(100% + 100lvh);
  pointer-events: none;
}

.act:last-of-type .act-still { height: 100%; }

/* lvh: a phone's collapsing toolbar uncovers no gap under the picture */
.act-frame {
  position: sticky;
  top: 0;
  height: 100lvh;
  overflow: hidden;
  background: hsl(var(--background));
}

.act-frame :is(img, video) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* cut from below; but the core's words stand in the black disc in the middle
   of its picture, and that stays in the middle of the view */
@media (max-aspect-ratio: 4/5) {
  .act-still:not([data-still="chimera"]) .act-frame :is(img, video) { object-position: 50% 0; }
}

/* once a script dissolves them, a still is pinned a screen early and comes in
   as its section arrives */
.landing[data-stills="scripted"] .act-still {
  top: -100svh;
  height: calc(100% + 100svh + 100lvh);
}

.landing[data-stills="scripted"] .act:first-of-type .act-still { top: 0; height: calc(100% + 100lvh); }
.landing[data-stills="scripted"] .act:last-of-type .act-still { height: calc(100% + 100svh); }
/* hidden whole, not only transparent: a still that moves unseen is not a layout shift */
.landing[data-stills="scripted"] .act-still:not([data-shown="true"]) { visibility: hidden; }
.landing[data-stills="scripted"] .act-still:not([data-shown="true"]) .act-frame { opacity: 0; }

/* only a still that has been on screen fades: none fades out as the page opens */
html[data-motion="on"] .landing[data-stills="scripted"] .act-still[data-shown] .act-frame {
  transition: opacity var(--duration-reveal) var(--ease-move);
}
html[data-motion="on"] .landing[data-stills="scripted"] .act-still[data-shown] { transition: visibility var(--duration-reveal); }

.act-track {
  position: relative;
  z-index: 2;
  display: grid;
  min-width: 0;
}

.act-text {
  position: relative;
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: flex-end;
  padding: 7rem 1.25rem max(2.25rem, env(safe-area-inset-bottom) + 1.25rem);
}

/* the stop control, in the corner the words leave free */
.motion-control {
  position: fixed;
  right: 1rem;
  bottom: max(1rem, env(safe-area-inset-bottom));
  z-index: 30;
  width: 2.75rem;
  height: 2.75rem;
}

/* the words carry their own darkness as they scroll over the picture; it
   fades out above and below them, so no edge of it is ever seen */
.act-shade {
  position: absolute;
  /* as far up as an act's words reach, so a tall screen keeps its picture */
  inset: calc(100% - 30rem) 0 -12svh;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(transparent, hsl(var(--background) / 0.62) 26%, hsl(var(--background) / 0.86) 46%);
  mask-image: linear-gradient(transparent, black 12%, black 82%, transparent);
}

/* on the narrowest phones, and in large type on a tablet, the first act's words wrap up over the band of the sky */
@media (max-width: 359px), (min-width: 641px) and (max-width: 40rem) {
  .act-text[data-act-text="open"] .act-shade { top: calc(100% - 38rem); }
}

/* the roll call is the tallest, and the gateway stands just over its heading: its shade begins there and is dark at once */
.act-text[data-act-text="gateway"] .act-shade {
  top: calc(100% - 34rem);
  background: linear-gradient(transparent, hsl(var(--background) / 0.62) 6rem, hsl(var(--background) / 0.86) 10rem);
}

/* in the middle of the view, where the black disc of the hole is */
/* clip: on a narrow phone its shade is wider than the screen */
.act-text[data-side="core"] { align-items: center; justify-content: center; text-align: center; padding-block: 0; overflow-x: clip; }
/* four lines of about one length: with the name over them and the link under
   them that is as near to a circle as words come */
.act-text[data-side="core"] .act-copy > p { max-width: 18.25rem; }
/* dark already, until they scroll out over its rim. Theirs is an oval about
   them, and in the usual type it is round and ends where the disc does: the
   ring keeps its light. The disc is of the page's own colour: in any other this
   is a second one on it. */
.act-text[data-side="core"] .act-shade { display: none; }
.act-text[data-side="core"] .act-copy { position: relative; }
.act-text[data-side="core"] .act-copy::before {
  content: "";
  position: absolute;
  inset: max(-5rem, -20vw);
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(36% 44%, hsl(var(--background) / 0.88) 88%, transparent);
}

/* the archive: its words keep to the sky at the side, and the floor of plates
   goes dark where it comes near them. Upright screens have the heading over
   the sky and the ways out over the near end of the floor, which is dark
   there; the plates are clear between them. */
.act-text[data-act-text="this-site"] .act-copy { display: flex; flex: 1; }
.act-archive { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.act-ways { margin-top: 1.5rem; }
.act-text[data-act-text="this-site"] .act-shade {
  inset: 0;
  /* it ends with the heading: the brightest of the band begins there */
  background: linear-gradient(to right, hsl(var(--background) / 0.96), hsl(var(--background) / 0.9) calc(var(--words, 29rem) - 13rem), hsl(var(--background) / 0.68) calc(var(--words, 29rem) - 3rem), hsl(var(--background) / 0.24) calc(var(--words, 29rem) + 1.5rem), transparent calc(var(--words, 29rem) + 5rem));
  /* as far down as the words reach; below them the plates have their light */
  mask-image: linear-gradient(black 31rem, rgb(0 0 0 / 0.3) 45rem);
}
/* only where the film lets a reader pick one */
.pick-line { display: none; }

@media (max-aspect-ratio: 4/5) {
  /* the small line goes down to the ways out, under the floor: in the sky it would cross the brightest of the band */
  .act-archive > p { margin-top: auto; }
  .act-ways { margin-top: 1rem; }
  .act-text[data-act-text="this-site"] .act-shade {
    /* above it is there for the heading alone, and ends with that; the band under it keeps its light */
    background: linear-gradient(hsl(var(--background) / 0.72) var(--dark-to, 9rem), hsl(var(--background) / 0.5) calc(var(--dark-to, 9rem) + 2rem), transparent calc(var(--dark-to, 9rem) + 4.5rem)), linear-gradient(to top, hsl(var(--background) / 0.95), hsl(var(--background) / 0.88) 13rem, transparent 19rem);
    mask-image: none;
  }
}
@media (max-aspect-ratio: 4/5) and (min-width: 640px) {
  /* the heading is larger here, and ends lower */
  .act-text[data-act-text="this-site"] { --dark-to: 12.5rem; }
}
/* Where the words scroll, the lower dark goes with the small line: it comes up
   with it in larger type, and goes down under the ways out to the end of the
   page. In the usual type it lies just where the other would. It takes no room
   in the column, and is no part of that line: as a link is followed the line
   recedes (navRecede.ts), and its dark would come to lie over the link. */
@media ${UPRIGHT_STILL} {
  .act-text[data-act-text="this-site"] { overflow: clip; }
  .act-text[data-act-text="this-site"] .act-shade { background-size: auto, 0; }
  .act-archive h2 { order: -1; }
  .act-archive > p { margin-top: 0; }
  .act-archive::before {
    content: "";
    position: relative;
    top: var(--dusk, -4.7rem);
    z-index: -1;
    flex: 0 0 50rem;
    margin: auto -2rem -50rem;
    background: linear-gradient(transparent, hsl(var(--background) / 0.88) 6rem, hsl(var(--background) / 0.95) 19rem);
  }
}

.act-link { position: relative; }
.act-link::after {
  content: "";
  position: absolute;
  inset: auto 0 0.55rem;
  height: 1px;
  background: currentColor;
  opacity: 0.4;
  transition: opacity var(--duration-fast) var(--ease-standard);
}
.act-link:hover::after { opacity: 1; }
${ACT_RAIL_STYLES}

@media (min-width: 768px) {
  .act-text { padding-inline: 2rem; padding-bottom: 3.5rem; }
  /* with that much more under the words, their dusk begins nearer to them */
  .act-archive { --dusk: -3.45rem; }
  .motion-control { right: 1.5rem; }
}

/* Little room across for the type: the smallest phones, and larger ones at a
   larger text size (rem here is the browser's own setting). The words reach
   further up over the picture, so their backing is as tall as they are, and
   the last of them end above the stop control. */
@media (max-width: 22.4rem) {
  .landing { --type-display-96: min(max(2.25rem, 11.6vw), 13vw); }
  .act-text:not([data-side="core"]) { padding-bottom: max(4.75rem, env(safe-area-inset-bottom) + 3.75rem); }
  .act-text:not([data-side="core"], [data-act-text="this-site"]) .act-shade { display: none; }
  .act-text:not([data-side="core"], [data-act-text="this-site"]) .act-copy { position: relative; }
  .act-text:not([data-side="core"], [data-act-text="this-site"]) .act-copy::before {
    content: "";
    position: absolute;
    inset: -5rem -1.25rem calc(-12svh - 4.75rem);
    z-index: -1;
    pointer-events: none;
    background: linear-gradient(transparent, hsl(var(--background) / 0.82) 5rem, hsl(var(--background) / 0.9) 12rem);
    mask-image: linear-gradient(black calc(100% - 12svh), transparent);
  }
}

/* wide screens: the words on the side the picture leaves them, clear of the
   rail. Only their corner of it is dark, and only as dark as they need: the
   machine beside them keeps its light. */
@media (min-width: 768px) and (min-aspect-ratio: 4/5) {
  .act-text { padding-right: 5.5rem; }
  .act-text[data-side="core"] { padding-right: 2rem; }
  .act-text:is([data-side="left"], [data-side="right"]) .act-shade {
    inset: 0 0 -12svh;
    /* a share of the view, but never smaller than the words need. In units of
       the view: Chrome takes no percentage inside max() here. Darker than
       that where they scroll over the brightest of the picture. */
    background: radial-gradient(max(75vw, 62rem) max(95svh, 44rem) at var(--corner, 6%) 88%, hsl(var(--background) / var(--nearby, 0.95)), hsl(var(--background) / var(--midway, 0.88)) 45%, transparent 74%);
  }
  .act-text:is([data-side="left"], [data-side="right"]) .act-copy { text-shadow: 0 0 1.75rem hsl(var(--background) / 0.85), 0 1px 3px hsl(var(--background) / 0.7); }
  .act-text[data-side="right"] .act-shade { --corner: 94%; }
}

/* also on a phone on its side, which is narrower */
@media (min-width: 768px) and (min-aspect-ratio: 4/5), (max-height: 519px) and (min-aspect-ratio: 4/5) {
  .act-text[data-side="right"] .act-shade { --toward: left; }
  .act-text[data-side="right"] .act-copy { margin-left: auto; width: fit-content; max-width: 48vw; }
}

/* a short window: the words still clear the header */
@media (min-width: 768px) and (max-height: 720px) {
  .act-text { padding-block: 5.5rem 2rem; }
  .landing-header-shade { height: 6rem; }
  /* and the last act's words start at the top, below the header's shade */
  .act-text[data-act-text="this-site"] { --words: 33rem; padding-top: 6.5rem; }
  /* the last of its ways out goes beside the button: on a line of its own it would be down among the plates */
  .act-ways { position: relative; margin-top: 1rem; }
  .act-ways > a { position: absolute; top: 0.125rem; left: 14.25rem; }
}

/* a phone on its side: an act is taller than the view, so the words start
   under the header, beside the machine rather than below it, and are all in it.
   The shade ends where the widest of them do: the machine keeps its light. */
@media (max-height: 519px) and (min-aspect-ratio: 4/5) {
  /* no further than the header: a button that passes under it keeps its contrast */
  .landing-header-shade { height: 5rem; }
  .act-text:not([data-side="core"]) { justify-content: flex-start; padding-top: 5.5rem; }
  .act-text:not([data-side="core"], [data-act-text="this-site"]) .act-shade {
    inset: 0 0 -12svh;
    background: linear-gradient(to var(--toward, right), hsl(var(--background) / 0.94), hsl(var(--background) / 0.86) var(--dark-across, 54%), hsl(var(--background) / 0.46) 64%, transparent 78%);
    mask-image: linear-gradient(transparent, black 10%, black 82%, transparent);
  }
}
/* the narrowest with room kept at the right: words on that side begin further in */
@media (max-height: 519px) and (min-width: 768px) and (max-width: 843px) {
  .act-text[data-side="right"] { --dark-across: 58%; }
}
/* there, but wide: the header's links stand on the bright band of the sky */
@media (max-height: 519px) and (min-width: 1024px) {
  .landing-header-shade::before { opacity: 0.6; }
}
${ROLL_CALL_STILL_STYLES}`;
