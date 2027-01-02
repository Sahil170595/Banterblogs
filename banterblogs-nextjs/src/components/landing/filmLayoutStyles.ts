import { FILM_LAYOUT_QUERY } from './filmGate';
import { PAINT_AHEAD_STYLES } from './PaintAhead';
import { PLATE_LINK_STYLES } from './plateLinkStyles';
import { ROLL_CALL_STYLES } from './rollCallStyles';

// The film layout in the landing's sheet: a section is as tall as its act. Its
// words stand still for their caption window, and its still is pinned from one
// dissolve to the next. Where the browser has scroll timelines both fade with
// the scroll; elsewhere a script does it (filmPage.ts: data-words, data-stills).
//
// Words that are not showing stay laid out in their own act, never pinned to
// the view: find in page and screen readers scroll to where text is laid out.

/** Never on paper, which can be as wide: there the words stand one after the other (outputStyles.ts). */
const ON_SCREEN = `screen and ${FILM_LAYOUT_QUERY}`;

export const FILM_LAYOUT_STYLES = `
@media ${ON_SCREEN} {
  .act {
    display: block;
    min-height: 0;
    height: calc((var(--to) - var(--from)) * 100svh);
    scroll-margin-top: calc((var(--from) - var(--rest)) * 100svh - 5.5rem);
    /* its caption's track, for whoever fades it: the words stand still in it
       for their whole window, and it carries them in and out by the rise */
    --track-top: calc((var(--in) - var(--fade) + var(--rise) - var(--from)) * 100svh);
    --track-height: calc((var(--out) - var(--in) + 2 * (var(--fade) - var(--rise)) + 1) * 100svh);
  }
  .act:last-of-type {
    height: calc((var(--to) - var(--from) + 1) * 100svh);
    --track-height: calc((var(--to) - var(--in) + var(--fade) - var(--rise) + 1) * 100svh);
  }
  /* no film on this visit: the captions that wait for its lens to arrive come with their own stills */
  .landing[data-film="none"] .act:is([data-act="chimera"], [data-act="this-site"]) { --in: calc(var(--from) + var(--dissolve) + var(--fade)) !important; }
  @media (scripting: none) {
    /* nor is there one without a script, which would say so */
    .landing .act:is([data-act="chimera"], [data-act="this-site"]) { --in: calc(var(--from) + var(--dissolve) + var(--fade)) !important; }
    /* nothing to hold the words still, neither timelines nor a script: an act is no longer than they are */
    @supports not (animation-timeline: scroll()) {
      .landing .act { height: auto; scroll-margin-top: -5.5rem; }
    }
  }

  .landing-stage {
    position: sticky;
    top: 0;
    z-index: 1;
    display: block;
    height: 100svh;
    margin-bottom: -100svh;
    overflow: hidden;
    pointer-events: none;
    opacity: 0;
  }
  .landing-stage canvas { display: block; width: 100%; height: 100%; }

  /* dissolved by a script: each holds under the next until that one is in */
  .landing[data-stills="scripted"] .act:not(:last-of-type) .act-still { height: calc(100% + 200svh + 100lvh); }

  .landing:has(.act-rail li:last-child [aria-current]) .landing-header-shade::before { opacity: 1; }
  html[data-motion="on"] .landing-header-shade::before { transition: opacity var(--duration-reveal) var(--ease-standard); }

  /* draws nothing, and is hidden so that it never counts as a shift of the
     layout: two of them move when a film is lost (data-film="none") */
  .act-track { display: block; pointer-events: none; visibility: hidden; }
  /* the script's; the timelines' is below. With neither, the words simply
     scroll with their act: in a track longer than it they would stand over
     the next one's. */
  .landing[data-words] .act-track { position: absolute; inset: var(--track-top) 0 auto; height: var(--track-height); }

  /* one screen, or as tall as its words if larger type makes them taller: then
     it scrolls through before it leaves */
  .act-text { position: sticky; top: 0; min-height: 100svh; visibility: visible; }
  /* pinned, not scrolling: it needs no soft ends. A layer of its own: drawn
     into the fading words' picture, its gradients held a frame for 200 ms the
     first time. Always, because a layer that comes and goes counts as a shift
     of the layout. */
  .act-text .act-shade { --nearby: 0.9; --midway: 0.55; bottom: 0; mask-image: none; will-change: transform; }
  @media (max-height: 720px) {
    /* the first act's name line reaches up to the bright band of the sky here */
    .act-text[data-act-text="open"] .act-shade { --midway: 0.8; }
  }
  /* a small window: its words cover most of the machine they stand beside */
  @media (max-width: 1199px) and (max-height: 720px) {
    .act-text .act-shade { --midway: 0.78; }
  }
  /* and Echo's come while its lit dish goes by behind them: in less than a whole laptop's window they lie on its rim */
  @media (max-width: 1279px) and (max-height: 899px) {
    .act-text[data-act-text="echo"] .act-shade { --midway: 0.78; }
  }
  @media (max-height: 599px) {
    /* in the lowest its heading comes up to the band */
    .act-text[data-act-text="echo"] .act-shade { --nearby: 0.95; }
  }
  /* the first line of the page crosses the band in a low window: a backing of its own, no larger than it */
  .act-text[data-act-text="open"] .act-copy > p:first-child { position: relative; width: fit-content; }
  .act-text[data-act-text="open"] .act-copy > p:first-child::before { content: ""; position: absolute; inset: -0.75rem -2rem; z-index: -1; background: radial-gradient(closest-side, hsl(var(--background) / 0.8) 45%, transparent); }
  .act-copy { pointer-events: auto; }
  .pick-line { display: inline; opacity: 0; }
  .landing[data-plates] .pick-line { opacity: 1; }
  /* the core's never leave the black disc here, and need no backing. That is a share of the view
     (lensKeys.ts, VIEWS): only type that is large for the view outgrows it, and has an oval of its own. */
  .act-text[data-side="core"] .act-copy::before { content: none; }
  @media (max-height: 40rem) { .act-text[data-side="core"] { --type-display-72: 8svh; } }
  @media (max-height: 33rem), (max-width: 22.4rem), (min-aspect-ratio: 3/5) and (max-width: 32rem) {
    .act-text[data-side="core"] .act-copy::before {
      content: "";
      inset: -30% -35%;
      background: radial-gradient(closest-side, hsl(var(--background) / 0.9), hsl(var(--background) / 0.7) 60%, transparent);
    }
  }

  /* words that have gone wait at the head of their track, where those still
     to come do: whichever way a search comes, it finds them in time for their
     caption */
  .landing .act-text[data-past] { position: relative; }
  /* it scrolls to a line, not to an act. Whichever edge of the view it brings
     the line to, these margins bring the page inside the act's caption. A
     heading stands higher than the smaller lines, but not in an upright window,
     which has all of them far down. Over them the page keeps 5.5rem clear for
     its header (globals.css), which a low window has less room for. */
  .act-copy :is(h2, p, li, a) { scroll-margin-block: calc(49svh - 5.5rem) 45svh; }
  @media (min-aspect-ratio: 4/5) { .act-copy h2 { scroll-margin-block: calc(32svh - 5.5rem) 55svh; } }
  /* the first act's are there from the start and the first to go: always to the top of the page */
  .act:first-of-type .act-copy :is(h1, p, a) { scroll-margin-block: 100svh 0; }
  /* the core's stand in the middle of the screen, and do not rise into place */
  .act-text[data-side="core"] .act-copy :is(h2, p, li, a) { scroll-margin-block: 0 80svh; }
  /* the last act's start at the top of the screen, and stand for longer */
  .act:last-of-type .act-copy :is(h2, p, li, a) { scroll-margin-block: -20svh 100svh; }
  /* The keyboard's focus brings its act up by script (filmPage.ts, reveal). A
     link that is on screen already stays where it is: with those margins the
     browser would glide on by half a screen, until its words had faded. */
  .landing .act-copy a:focus-visible { scroll-margin-block: 0; }

  /* the film: just above nothing while it warms up, then over the stills */
  .landing[data-film="loading"] .landing-stage { opacity: var(--scene-loading-opacity); }
  .landing:is([data-film="fading"], [data-film="live"]) .landing-stage { opacity: 1; }
  .landing[data-film="live"] .act-still { visibility: hidden; }
  html[data-motion="on"] .landing:is([data-film="loading"], [data-film="fading"], [data-film="live"]) .landing-stage { transition: opacity var(--duration-scene-crossfade) var(--ease-strong-out); }
  html[data-motion="on"] .landing:is([data-film="loading"], [data-film="fading"]) .landing-stage { will-change: opacity; }

  /* a script has the words: the film's own position, so they never part from
     the picture, or the scroll's where there are no timelines. Pinned to the
     view while they show, wherever the scroll has got to by then. */
  .landing[data-words] .act-text { opacity: var(--shown, 0); }
  .landing[data-words] .act-text[data-up="whole"] {
    position: fixed;
    inset: 0 0 auto;
    transform: translateY(calc(var(--shift, 0) * 100svh));
  }
  .landing[data-words] .act-text[data-away] .act-copy { pointer-events: none; }

${ROLL_CALL_STYLES}${PLATE_LINK_STYLES}${PAINT_AHEAD_STYLES}}

@supports (animation-timeline: scroll()) {
  @media ${ON_SCREEN} {
    /* pinned from the start of its own dissolve to the end of the next */
    .landing .act .act-still {
      top: calc(-1 * var(--dissolve) * 100svh);
      height: calc((var(--to) - var(--from) + 2 * var(--dissolve) + 1) * 100svh);
    }
    .landing .act:first-of-type .act-still { top: 0; height: calc((var(--to) - var(--from) + var(--dissolve) + 1) * 100svh); }
    .landing .act:last-of-type .act-still { height: calc((var(--to) - var(--from) + var(--dissolve) + 1) * 100svh); }

    .landing .act .act-frame {
      animation: act-enter linear both;
      animation-timeline: scroll(root);
      animation-range: calc((var(--from) - var(--dissolve)) * 100svh) calc((var(--from) + var(--dissolve)) * 100svh);
    }
    .landing .act:first-of-type .act-frame { animation: none; }

    /* a slow push into each picture, for as long as it is on screen */
    .act-frame img {
      animation: act-push linear both;
      animation-timeline: scroll(root);
      animation-range: calc((var(--from) - var(--dissolve)) * 100svh) calc((var(--to) + var(--dissolve)) * 100svh);
    }

    .act-track { position: absolute; inset: var(--track-top) 0 auto; height: var(--track-height); }

    /* until the film has them: the words fade with the scroll, in and out
       again, and a faded link takes no click. Two elements, so the fade itself
       stays on the compositor. */
    .landing:not([data-words]) :is(.act-text, .act-copy) {
      animation: act-enter linear both, act-enter linear reverse forwards;
      animation-timeline: scroll(root);
      animation-range: calc((var(--in) - var(--fade)) * 100svh) calc(var(--in) * 100svh), calc(var(--out) * 100svh) calc((var(--out) + var(--fade)) * 100svh);
    }
    .landing:not([data-words]) .act .act-copy { animation-name: act-hit, act-hit; }
    .landing:not([data-words]) .act:first-of-type .act-text { animation-name: none, act-enter; }
    .landing:not([data-words]) .act:first-of-type .act-copy { animation-name: none, act-hit; }
    .landing:not([data-words]) .act:last-of-type .act-text { animation-name: act-enter, none; }
    .landing:not([data-words]) .act:last-of-type .act-copy { animation-name: act-hit, none; }
    /* focus brings an act up by script (filmPage.ts, reveal); without one, a
       link reached by keyboard is at least shown */
    @media (scripting: none) {
      .landing:not([data-words]) .act .act-text:has(:focus-visible) { animation: none; }
    }
  }
}

@keyframes act-push { from { transform: scale(1.01); } to { transform: scale(1.09); } }
@keyframes act-enter { from { opacity: 0; } to { opacity: 1; } }
@keyframes act-hit { from { pointer-events: none; } to { pointer-events: auto; } }
`;
