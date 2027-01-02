import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { compactCss } from '@/lib/compactCss';
import { ACTS, CAPTION_FADE, CAPTION_RISE, STILL_DISSOLVE, type Act } from '../acts';
import { screensAt } from '../pace';
import { FILM_LAYOUT_QUERY } from '../filmGate';
import { LANDING_CSS, LANDING_STYLESHEET, actStyle } from '../landingStylesheet';
import { NAMES_FIT, UPRIGHT_STILL } from '../rollCallStyles';
import { CSS, FILM_LAYOUT, TIMELINE_GATE, blockAfter, film, outsideFilm, rule, timelines } from './landingSheet';

// The landing's own sheet, served inline with the page. It decides every
// height, so nothing shifts when the film goes live, and it draws the same
// caption curve from scroll that filmPath.ts gives the film. Forced colours
// and paper are in landingReader.test.ts.

/**
 * Inline in the page, so every visit pays for it again: bytes as brotli. It is also all that a page without the film goes
 * by: in a browser that has none, without a script, and in type of any size.
 */
const MOST_ON_THE_WIRE = 4_700;
/** more scrolling than this without a word, and the page looks as if it were over */
const MOST_WORDLESS_SCREENS = 2;

const REM = 16;
/** the black disc of the upright still, in a view its picture just fills: measured */
const DISC = { radius: 168, view: [390, 788] };
/** phones, and the room the core's words take on them in the usual type: measured */
const PHONES = [
  { view: [320, 568], words: [280, 205] },
  { view: [360, 740], words: [292, 210] },
  { view: [390, 844], words: [292, 210] },
  { view: [430, 932], words: [292, 210] },
];
/** a name's link (min-h-11), and how far down it the letters of the line under the name begin (.roll-role, text-copy-14) */
const NAME_LINK = { height: 44, lineUnderIt: 44 / 2 + 8 + (22.4 - 14) / 2 };

describe('section heights', () => {
  it('are one screen, at least 560px and never shorter than their content, outside the film layout', () => {
    expect(rule(outsideFilm, '.act')).toMatch(/min-height:\s*max\(100svh, 35rem\)/);
    expect(rule(outsideFilm, '.act')).not.toMatch(/(^|[^-])height:/);
  });

  it('are the length of their act in the film layout, the last one plus its final screen', () => {
    expect(rule(film, '.act')).toMatch(/[^-]height:\s*calc\(\(var\(--to\) - var\(--from\)\) \* 100svh\)/);
    expect(rule(film, '.act:last-of-type')).toMatch(/[^-]height:\s*calc\(\(var\(--to\) - var\(--from\) \+ 1\) \* 100svh\)/);
  });

  it('are laid out by the query the film is gated on, and by nothing a script sets', () => {
    // the layout and its timelines; and two blocks for an upright still, which are for all the others
    expect(CSS.split(FILM_LAYOUT_QUERY)).toHaveLength(5);
    // no script-set attribute may size a section
    for (const [, selectors, body] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/\[data-(film|stills|shown|words|away|up|past)/.test(selectors)) continue;
      for (const selector of selectors.split(',')) {
        if (/\.act$/.test(selector.trim())) expect(body, selector).not.toMatch(/height|margin|padding|inset|top/);
      }
    }
  });

  it('come from the act list, as the scroll it takes, in numbers on the section', () => {
    const scroll = (u: number) => expect.closeTo(screensAt(u), 4);
    for (const act of ACTS) {
      const still = act.captionSide === 'core' ? { '--rise': 0 } : {};
      expect(actStyle(act)).toEqual({
        '--from': scroll(act.from),
        '--to': scroll(act.to),
        '--in': scroll(act.caption[0]),
        '--out': scroll(act.caption[1]),
        '--rest': scroll(act.rest),
        ...still,
      });
    }
  });
});

describe('jumps', () => {
  it('land on the composed frame of an act, clear of the site-wide scroll padding', () => {
    // html { scroll-padding-top: 5.5rem } holds anchored headings off the header; the acts are full screens
    expect(rule(outsideFilm, '.act')).toMatch(/scroll-margin-top:\s*-5\.5rem/);
    expect(rule(film, '.act')).toMatch(/scroll-margin-top:\s*calc\(\(var\(--from\) - var\(--rest\)\) \* 100svh - 5\.5rem\)/);
  });

  it('land on an act’s own words where neither a script nor the timelines hold them still: each act is then as tall as they are', () => {
    const neither = blockAfter(blockAfter(film, '@media (scripting: none)'), '@supports not (animation-timeline: scroll())');
    // as strong as the last act's own height, and after it
    expect(rule(neither, '.landing .act')).toMatch(/height:\s*auto;\s*scroll-margin-top:\s*-5\.5rem/);
    expect(film.indexOf('@supports not')).toBeGreaterThan(film.indexOf('.act:last-of-type {'));
  });
});

describe('a visit without the film', () => {
  it('brings the two captions that wait for the camera in with their own stills, and moves no act', () => {
    const early = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes('[data-film="none"]'));
    expect(early.map(([, selector, body]) => [selector.trim(), body.trim()])).toEqual([
      // over the number on the section itself
      ['.landing[data-film="none"] .act:is([data-act="chimera"], [data-act="this-site"])', '--in: calc(var(--from) + var(--dissolve) + var(--fade)) !important;'],
    ]);
    expect(film).toContain('[data-film="none"]');
    // without a script there is none either, and nothing to say so
    expect(rule(blockAfter(film, '@media (scripting: none)'), early[0][1].trim().replace('[data-film="none"]', '')).trim()).toBe(early[0][2].trim());
    const wordless = (comesIn: (act: Act) => number) =>
      ACTS.slice(1).filter((act, before) => comesIn(act) - screensAt(ACTS[before].caption[1]) > MOST_WORDLESS_SCREENS).map(({ id }) => id);
    const byFilm = ({ caption }: Act) => screensAt(caption[0]);
    expect(wordless(byFilm)).toEqual(['chimera', 'this-site']);
    expect(wordless((act) => (early[0][1].includes(act.id) ? screensAt(act.from) + STILL_DISSOLVE + CAPTION_FADE : byFilm(act)))).toEqual([]);
    // and nothing that is there for a film takes this for one
    expect(CSS).not.toContain('[data-film]');
  });
});

describe('scroll-driven movement', () => {
  it('runs only in the film layout, which requires that motion is allowed, and where the browser has scroll timelines', () => {
    expect(FILM_LAYOUT_QUERY).toContain('(prefers-reduced-motion: no-preference)');
    expect(CSS).toContain(`${TIMELINE_GATE}`);
    expect(blockAfter(timelines, FILM_LAYOUT)).not.toBe('');
    const inside = [...timelines.matchAll(/(?<=[{;]\s*)animation-timeline\s*:/g)].length;
    const everywhere = [...CSS.matchAll(/(?<=[{;]\s*)animation-timeline\s*:/g)].length;
    expect(inside).toBeGreaterThan(0);
    expect(everywhere).toBe(inside);
    // scroll position only: no view timelines (motion.test.ts)
    expect(CSS).not.toMatch(/view-timeline|animation-timeline:\s*view\(/);
  });

  it('draws the caption curve filmPath.ts gives the film: the same fade, rise and dissolve', () => {
    const root = rule(CSS, '.landing');
    expect(root).toContain(`--fade: ${CAPTION_FADE}`);
    expect(root).toContain(`--rise: ${CAPTION_RISE}`);
    expect(root).toContain(`--dissolve: ${STILL_DISSOLVE}`);
    expect(timelines).toMatch(/calc\(\(var\(--in\) - var\(--fade\)\) \* 100svh\) calc\(var\(--in\) \* 100svh\)/);
    expect(timelines).toMatch(/calc\(var\(--out\) \* 100svh\) calc\(\(var\(--out\) \+ var\(--fade\)\) \* 100svh\)/);
    expect(timelines).toMatch(/calc\(\(var\(--from\) - var\(--dissolve\)\) \* 100svh\) calc\(\(var\(--from\) \+ var\(--dissolve\)\) \* 100svh\)/);
  });

  it('animates opacity, transform and pointer-events, never layout, and keeps the fade on the compositor', () => {
    const frames = [...CSS.matchAll(/@keyframes [\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)].map(([, body]) => body);
    expect(frames.length).toBeGreaterThan(0);
    for (const body of frames) {
      for (const [, property] of body.matchAll(/([\w-]+)\s*:/g)) expect(['opacity', 'transform', 'pointer-events']).toContain(property);
    }
    // an animation that also changes hit-testing cannot run off the main thread
    for (const body of frames) expect(/opacity|transform/.test(body) && /pointer-events/.test(body)).toBe(false);
  });

  it('keeps faded links in the tab order', () => {
    // visibility: hidden would take a faded act's links out of the tab order
    for (const selector of ['.act-text', '.act-copy']) expect(rule(CSS, selector), selector).not.toMatch(/visibility:\s*hidden|display:\s*none/);
    expect(rule(CSS, '.act-track')).not.toMatch(/display:\s*none/);
  });

  it('never counts the empty tracks as a shift of the layout, and shows the words in them', () => {
    // Chrome leaves out what is hidden, and words at no opacity, but not a box for having nothing in it to see
    expect(rule(film, '.act-track')).toMatch(/visibility:\s*hidden/);
    expect(rule(film, '.act-text')).toMatch(/visibility:\s*visible/);
    expect(rule(outsideFilm, '.act-track')).not.toMatch(/visibility/);
  });
});

describe('the words', () => {
  it('are placed by one thing at a time: the scroll timelines, or the script', () => {
    expect(rule(film, '.landing[data-words] .act-text')).toMatch(/opacity:\s*var\(--shown, 0\)/);
    const animated = [...timelines.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => /\.act-(text|copy)/.test(selector) && /animation/.test(body));
    expect(animated.length).toBeGreaterThan(0);
    for (const [, selector] of animated) expect(selector).toContain(':not([data-words])');
  });

  it('never draw a box on the disc that the core’s stand in, which has the page’s own colour', () => {
    const backings = [...CSS.matchAll(/\.act-text\[data-side="core"\] \.act-copy::before[^{}]*\{([^{}]*gradient[^{}]*)\}/g)];
    expect(backings.length).toBeGreaterThan(0);
    for (const [, body] of backings) expect(/background:[^;]*/.exec(body)![0].replaceAll('hsl(var(--background)', '')).not.toMatch(/rgb|hsl|black/);
  });

  it('leave the ring round the disc its light on a phone: the core’s backing is round, and dark no further than the disc', () => {
    const backing = rule(outsideFilm, '.act-text[data-side="core"] .act-copy::before');
    expect(backing).not.toMatch(/linear-gradient|mask/);
    const shape = /inset:\s*max\(-(\d+)rem, -(\d+)vw\);[^}]*radial-gradient\((\d+)% (\d+)%, hsl[^;]* (\d+)%, transparent\)/.exec(backing);
    expect(shape).not.toBeNull();
    const [rem, vw, across, down, dark] = shape!.slice(1).map(Number);
    for (const { view, words } of PHONES) {
      const out = Math.min(rem * REM, (vw / 100) * view[0]);
      const disc = DISC.radius * Math.max(view[0] / DISC.view[0], view[1] / DISC.view[1]);
      for (const [share, side] of [[across, words[0]], [down, words[1]]]) {
        expect((dark / 100) * (share / 100) * (side + 2 * out), `${view}`).toBeLessThanOrEqual(disc);
      }
    }
  });

  it('keep their backing on a layer of its own, whatever state the page is in', () => {
    expect(rule(film, '.act-text .act-shade')).toMatch(/will-change:\s*transform/);
    // switched on and off, it would count as a shift of the layout; and a phone has no memory for twelve of them
    const layered = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => /\.act-shade/.test(selector) && /will-change/.test(body));
    expect(layered.map(([, selector]) => selector.replace(/\/\*[\s\S]*?\*\//g, '').trim())).toEqual(['.act-text .act-shade']);
    expect(rule(outsideFilm, '.act-text .act-shade')).toBe('');
  });

  it('simply scroll with their act where neither is there to place them', () => {
    // a track longer than its act would leave its words standing over the next one's
    expect(rule(film, '.act-track')).not.toMatch(/position:\s*absolute/);
    const [byScript, byTimelines] = [rule(film, '.landing[data-words] .act-track'), rule(blockAfter(timelines, FILM_LAYOUT), '.act-track')];
    expect(byTimelines).toMatch(/position:\s*absolute/);
    // the same track for either, so handing the words over moves nothing
    expect(byScript.trim()).toBe(byTimelines.trim());
  });

  it('are pinned to the view only while they show: found by a search, they are where they are laid out', () => {
    // find in page and scrollIntoView do nothing for an element that is position: fixed
    const fixed = [...CSS.matchAll(/([^{}]+)\{([^{}]*position:\s*fixed[^{}]*)\}/g)].map(([, selector]) => selector.trim()).filter((selector) => /\.act-(text|copy|track)/.test(selector));
    expect(fixed).toEqual(['.landing[data-words] .act-text[data-up="whole"]']);
    expect(rule(film, '.act-text')).toMatch(/position:\s*sticky/);
    // and may be taller than the view: larger type is scrolled through, not cut off
    expect(rule(film, '.act-text')).toMatch(/min-height:\s*100svh/);
    expect(rule(film, '.act-text')).not.toMatch(/(^|[^-])height:/);
  });

  it('are held up by focus only where no script brings their act up', () => {
    const holds = [...CSS.matchAll(/([^{}]+)\{[^{}]*\}/g)].map(([, selector]) => selector.trim()).filter((selector) => selector.includes('.act-text:has(:focus-visible)'));
    expect(holds).toHaveLength(1);
    expect(rule(blockAfter(timelines, '@media (scripting: none)'), holds[0])).toMatch(/animation:\s*none/);
  });

  it('are never what a browser holds a restored position to', () => {
    expect(rule(outsideFilm, '.act > *')).toMatch(/overflow-anchor:\s*none/);
    // the section itself is, and is all that is left to it
    expect(rule(CSS, '.act') + rule(CSS, '.landing')).not.toMatch(/overflow-anchor/);
  });

  it('are found by a search inside their caption, but do not take the page along when the keyboard comes to a link', () => {
    const margins = [...CSS.matchAll(/([^{}]+)\{([^{}]*scroll-margin-block[^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body.trim()]);
    expect(margins.length).toBeGreaterThan(1);
    // the last of them, and as strong as any before it
    expect(margins.at(-1)).toEqual(['.landing .act-copy a:focus-visible', 'scroll-margin-block: 0;']);
    // The first screen's are never scrolled past, and the core's stand in the middle: the browser may only come to them from above.
    const byWords = new Map(margins.map(([selector, body]) => [selector, body] as const));
    expect(byWords.get('.act:first-of-type .act-copy :is(h1, p, a)')).toBe('scroll-margin-block: 100svh 0;');
    expect(byWords.get('.act-text[data-side="core"] .act-copy :is(h2, p, li, a)')).toBe('scroll-margin-block: 0 80svh;');
    // what the page keeps clear over every jump is as much in a low window as in a high one: counted in, not added
    const clear = /scroll-padding-top:\s*([^;]+);/.exec(readFileSync(join(__dirname, '../../../app/globals.css'), 'utf8'))![1];
    for (const lines of ['.act-copy :is(h2, p, li, a)', '.act-copy h2']) expect(byWords.get(lines), lines).toContain(`svh - ${clear})`);
    // a heading's own are for a wide window: in an upright one it is as far down as the smaller lines
    expect(rule(blockAfter(film, '@media (min-aspect-ratio: 4/5)', film.indexOf('[data-past]')), '.act-copy h2')).toMatch(/scroll-margin-block/);
  });
});

describe('the roll call', () => {
  it('moves its names by transform alone, out of a list that keeps its room', () => {
    const live = [...film.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes('[data-words="film"]'));
    expect(live.length).toBeGreaterThan(0);
    for (const [, selector, body] of live) {
      expect(selector).toContain('.roll-call');
      // out of the flow altogether: the part of a link that lies over its machine, its line to that, and the frame round its name
      if (/(\.roll-hit|\ba(:focus-visible)?::(before|after))$/.test(selector.trim())) {
        expect(body).toMatch(/position:\s*absolute/);
        continue;
      }
      const moveNothing = ['border-color', 'color', 'width', 'transform', 'opacity', 'pointer-events', 'z-index', 'outline', 'box-shadow'];
      for (const [, property] of body.matchAll(/(?<=[{;]|^)\s*([\w-]+)\s*:/g)) expect(moveNothing, selector).toContain(property);
    }
    expect(rule(film, '.landing[data-words="film"] .roll-call a')).toMatch(/transform:\s*translate\(var\(--x, 0px\), var\(--y, 0px\)\)/);
  });

  it('frames a name alone for the keyboard, and not the line under it, which is wider', () => {
    const focused = '.landing[data-words="film"] .roll-call a:focus-visible';
    // the site's own frame goes round the whole link
    expect(rule(film, focused)).toMatch(/outline:\s*none;\s*box-shadow:\s*none/);
    const frame = /inset:\s*(\d+)% -\d+px;\s*outline:\s*(\d+)px solid/.exec(rule(film, `${focused}::after`));
    expect(frame).not.toBeNull();
    const [inset, line] = frame!.slice(1).map(Number);
    expect(NAME_LINK.height * (1 - inset / 100) + line).toBeLessThanOrEqual(NAME_LINK.lineUnderIt);
  });

  it('has its heading at the left in an upright window, clear of the stop control', () => {
    // the markup puts it at the end of its row, which is the right where it stands over the list
    const [, upright] = /\.roll-call-words \{([^}]*column-reverse[^}]*)\}/.exec(film)!;
    expect(upright).toMatch(/align-items:\s*stretch/);
  });

  it('has dark round the letters of its names, and no patch of it over the stars about them', () => {
    for (const name of ['.roll-call a', '.roll-role', '.roll-call-core']) expect(rule(film, name), name).toMatch(/text-shadow:/);
    for (const [, selector, body] of film.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/\.roll-call (li.* )?a|\.roll-call-core|\.roll-role/.test(selector)) expect(body, selector).not.toMatch(/gradient/);
    }
  });

  it('leaves the gateway and its callers their light between list and heading, over the still as in the film', () => {
    const wide = blockAfter(outsideFilm, '@media (min-aspect-ratio: 4/5) and (min-width: 1024px)');
    const [heading, list] = ['.act-text[data-act-text="gateway"] .act-shade', '.roll-call::before'].map((selector) => rule(wide, selector));
    // a corner each, by a width of its own: across the whole view they would meet over the machines
    expect(heading).toMatch(/inset:\s*auto 0 [^;]*auto;[^;]*width:\s*\d+rem/);
    for (const shade of [heading, list]) {
      expect(shade).toMatch(/radial-gradient\(100% 100% at (0|100%) 100%/);
      expect(shade).not.toMatch(/linear-gradient/);
    }
  });

  it('takes a click only on a name that is seen, not on the row it left in the list', () => {
    expect(rule(film, '.landing[data-words="film"] .roll-call li')).toMatch(/pointer-events:\s*none/);
    const pressable = [...film.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => selector.includes('.roll-call') && /pointer-events:\s*auto/.test(body));
    expect(pressable.map(([, selector]) => selector.trim())).toEqual(['.landing[data-words="film"] .act-text:not([data-away]) .roll-call [data-named] a']);
  });

  it('lights a name only while it stands beside its machine: on the still it is one of a list', () => {
    const lit = [...film.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => selector.includes('[data-lit]') && /(^|[;\s])color:/.test(body));
    expect(lit.length).toBeGreaterThan(0);
    for (const [, selector] of lit) expect(selector).toContain('[data-words="film"]');
  });
});

describe('the names on the roll call’s upright still', () => {
  const upright = blockAfter(outsideFilm, `@media ${UPRIGHT_STILL}`, outsideFilm.indexOf('.still-names'));
  // and not on paper, which is upright too, and has the list alone
  const fits = blockAfter(upright, `@media screen and ${NAMES_FIT}`);

  it('are there only where their type fits, in step with the browser’s text size; elsewhere the list has all nine', () => {
    expect(NAMES_FIT).toMatch(/^\(min-width: \d+rem\)$/);
    expect(rule(outsideFilm.replace(fits, ''), '.still-names')).toMatch(/^\s*display:\s*none;?\s*$/);
    expect(rule(fits, '.still-names')).toMatch(/display:\s*block/);
    // the one without the other would leave a name out, or say it twice
    expect(rule(fits, '.roll-call [data-in-still]:not(:focus-within)')).toMatch(/clip-path/);
    expect(outsideFilm.split('[data-in-still]')).toHaveLength(2);
  });

  it('do not show through the words that scroll over them: the shade of those is as dark as the page', () => {
    expect(rule(upright, '.act-text[data-act-text="gateway"] .act-shade')).toMatch(/linear-gradient\(transparent, hsl\(var\(--background\)\) \d+rem\)/);
  });

  it('take no tap once the last act’s still covers them', () => {
    expect(rule(upright, '.act[data-act="gateway"]:has(+ .act [data-shown="true"]) .still-names a')).toMatch(/pointer-events:\s*none/);
  });
});

describe('the stills a script dissolves', () => {
  it('are hidden whole until they are shown: one that moves unseen must not count as a layout shift', () => {
    expect(rule(outsideFilm, '.landing[data-stills="scripted"] .act-still:not([data-shown="true"])')).toMatch(/visibility:\s*hidden/);
  });
});

describe('the stills a script dissolves in the film layout', () => {
  it('hold under the next until it is in, rather than slide out from under its fade', () => {
    const outside = rule(outsideFilm, '.landing[data-stills="scripted"] .act-still');
    expect(outside).toMatch(/height:\s*calc\(100% \+ 100svh \+ 100lvh\)/);
    // a whole screen of scroll longer than the act itself
    expect(rule(film, '.landing[data-stills="scripted"] .act:not(:last-of-type) .act-still')).toMatch(/height:\s*calc\(100% \+ 200svh \+ 100lvh\)/);
  });
});

describe('the shade behind the words', () => {
  it('is dark in their corner only: the machine beside them keeps its light', () => {
    const wide = blockAfter(outsideFilm, '@media (min-width: 768px) and (min-aspect-ratio: 4/5)');
    const shade = rule(wide, '.act-text:is([data-side="left"], [data-side="right"]) .act-shade');
    const [, share] = shade.match(/radial-gradient\(max\((\d+)vw, \d+rem\)/)!;
    const [, end] = shade.match(/transparent (\d+)%\)/)!;
    // from 6 % in, it is over before two thirds of the way across
    expect(6 + (Number(share) * Number(end)) / 100).toBeLessThan(66);
    expect(shade).not.toMatch(/linear-gradient/);
    // half gone by the middle beside the film, where the words stand still; darker where they scroll over the picture
    const midway = (body: string) => Number(/--midway[:,]\s*([\d.]+)/.exec(body)![1]);
    expect(midway(rule(film, '.act-text .act-shade'))).toBeLessThan(0.6);
    expect(midway(shade)).toBeGreaterThan(0.8);
    // Echo's words come over the rim of its lit dish in any window smaller than this
    expect(midway(rule(blockAfter(film, '@media (max-width: 1279px) and (max-height: 899px)'), '.act-text[data-act-text="echo"] .act-shade') || '--midway: 0')).toBeGreaterThanOrEqual(0.78);
  });
});

describe('the rail', () => {
  it('has a backing only while its names are out, and at rest none over the band of stars', () => {
    const wide = blockAfter(CSS, '@media (min-width: 1024px) and (pointer: fine)');
    const backing = rule(wide, '.act-rail::after');
    expect(backing).toMatch(/opacity:\s*0;/);
    expect(backing).toMatch(/pointer-events:\s*none/);
    expect(rule(wide, '.act-rail:is(:hover, :focus-within)::after')).toMatch(/opacity:\s*1/);
    expect(CSS).not.toMatch(/\.landing::after/);
  });

  it('takes the pointer all the way to the edge of the screen', () => {
    const wide = blockAfter(CSS, '@media (min-width: 1024px) and (pointer: fine)');
    expect(rule(wide, '.act-rail')).toMatch(/right:\s*0/);
    expect(rule(wide, '.act-rail')).not.toMatch(/padding/);
    expect(rule(wide, '.act-rail a')).toMatch(/padding-right:\s*1\.5rem/);
  });

  it('opens without moving or resizing anything', () => {
    const wide = blockAfter(CSS, '@media (min-width: 1024px) and (pointer: fine)');
    const states = [...wide.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => /:hover|:focus|aria-current/.test(selector));
    expect(states.length).toBeGreaterThan(0);
    for (const [, selector, body] of states) {
      for (const [, property] of body.matchAll(/([\w-]+)\s*:/g)) expect(['opacity', 'transform', 'pointer-events'], selector).toContain(property);
    }
  });

  it('lets clicks through its names to the words behind them until they show', () => {
    const wide = blockAfter(CSS, '@media (min-width: 1024px) and (pointer: fine)');
    const names = rule(wide, '.act-rail-name');
    // out of the link's own box, so the link is its tick alone
    expect(names).toMatch(/position:\s*absolute/);
    expect(names).toMatch(/pointer-events:\s*none/);
    expect(rule(wide, '.act-rail:is(:hover, :focus-within) .act-rail-name')).toMatch(/pointer-events:\s*auto/);
  });
});

describe('the crossfades', () => {
  it('take their durations from the tokens', () => {
    expect(CSS).not.toMatch(/(?<![\w-])\d*\.?\d+m?s(?![\w-])/);
    expect(CSS).toMatch(/transition:\s*opacity var\(--duration-scene-crossfade\) var\(--ease-strong-out\)/);
  });

  it('bring the canvas in from just above nothing, only where motion is armed', () => {
    expect(rule(film, '.landing[data-film="loading"] .landing-stage')).toMatch(/opacity:\s*var\(--scene-loading-opacity\)/);
    const armed = [...film.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /transition:/.test(body));
    expect(armed.length).toBeGreaterThan(0);
    for (const [, selectors] of armed) expect(selectors).toMatch(/html\[data-motion="on"\]/);
  });

  it('take the stills away only once the film is live over them', () => {
    const hidden = [...film.matchAll(/([^{}]+)\{([^{}]*visibility:\s*hidden[^{}]*)\}/g)].map(([, selector]) => selector.trim());
    expect(hidden.filter((selector) => selector !== '.act-track')).toEqual(['.landing[data-film="live"] .act-still']);
  });
});

describe('the sheet', () => {
  it('is served without its comments, small enough to travel with the page', () => {
    expect(LANDING_CSS).toBe(compactCss(LANDING_STYLESHEET));
    expect(brotliCompressSync(LANDING_CSS).length).toBeLessThan(MOST_ON_THE_WIRE);
  });

  it('backs the header with a soft dark gradient that takes no clicks', () => {
    const shade = rule(CSS, '.landing-header-shade');
    expect(shade).toMatch(/linear-gradient\(hsl\(var\(--background\)/);
    expect(shade).toMatch(/pointer-events:\s*none/);
  });

  it('hides the words that scroll under the mark on a phone, all the way down the bar', () => {
    const shade = rule(blockAfter(CSS, '@media (max-width: 767px)'), '.landing-header-shade');
    // the mark ends 52px down, of a shade 112px high: until there it is as dark as the page, or light words show through
    expect(Number(/linear-gradient\(hsl\(var\(--background\)\) (\d+)%/.exec(shade)?.[1])).toBeGreaterThanOrEqual((52 / 112) * 100);
  });

  it('backs the header with more of it only in the last act of the film, where lettered plates pass under it', () => {
    expect(rule(CSS, '.landing-header-shade::before')).toMatch(/opacity:\s*0/);
    const last = '.landing:has(.act-rail li:last-child [aria-current]) .landing-header-shade::before';
    expect(rule(film, last)).toMatch(/opacity:\s*1/);
    expect(rule(outsideFilm, last)).toBe('');
  });
});

describe('the close', () => {
  it('asks for a plate to be picked only where the film lets one be, in room kept for the words', () => {
    expect(rule(outsideFilm, '.pick-line')).toMatch(/display:\s*none/);
    expect(rule(film, '.pick-line')).toMatch(/display:\s*inline;\s*opacity:\s*0/);
    expect(rule(film, '.landing[data-plates] .pick-line')).toMatch(/^\s*opacity:\s*1;\s*$/);
  });

  it('leaves the picture its light on the side away from the words, and under them where the screen is upright', () => {
    const shades = [...CSS.matchAll(/\.act-text\[data-act-text="this-site"\] \.act-shade \{([^}]*)\}/g)].map(([, body]) => body);
    expect(shades).toHaveLength(3);
    const [wide, upright] = shades;
    // it goes with the heading, beside which the brightest of the band begins
    expect(wide).toMatch(/to right, hsl[^;]*transparent calc\(var\(--words, 29rem\) \+ 5rem\)\);/);
    expect(wide).not.toMatch(/to top/);
    expect(upright).toMatch(/linear-gradient\(hsl[^;]*transparent calc\(var\(--dark-to, 9rem\) \+ 4\.5rem\)\), linear-gradient\(to top, hsl[^;]*transparent 19rem\);/);
  });

  it('has the lower dark go with the small line where the words scroll, for that stands higher in larger type', () => {
    const scrolling = blockAfter(outsideFilm, `@media ${UPRIGHT_STILL}`);
    const fixed = '.act-text[data-act-text="this-site"]';
    // the one of the screen's height goes, and the other is no longer than the page
    expect(rule(scrolling, `${fixed} .act-shade`)).toMatch(/background-size:\s*auto, 0;/);
    expect(rule(scrolling, fixed)).toMatch(/overflow:\s*clip/);
    const dark = rule(scrolling, '.act-archive::before');
    expect(dark).toMatch(/top:\s*var\(--dusk, -[\d.]+rem\);[^}]*transparent, hsl[^;]*0\.88\) 6rem/);
    // between the heading and that line, which is pushed down by it and not by a margin of its own, and as if it were not there
    expect(rule(scrolling, '.act-archive h2')).toMatch(/order:\s*-1/);
    expect(rule(scrolling, '.act-archive > p')).toMatch(/margin-top:\s*0/);
    const [, room, given] = /flex:\s*0 0 ([\d.]+rem);\s*margin:\s*auto -2rem -([\d.]+rem)/.exec(dark)!;
    expect(given).toBe(room);
    // it would be a patch on paper
    expect(rule(blockAfter(CSS, '@media print'), '.landing :is(.act-copy, .act-archive, .roll-call)::before')).toMatch(/display:\s*none/);
  });

  it('has the small line down by the ways out where the screen is upright, and not across the band', () => {
    const upright = blockAfter(CSS, '@media (max-aspect-ratio: 4/5)', CSS.indexOf('.act-ways'));
    expect(rule(upright, '.act-archive > p')).toMatch(/margin-top:\s*auto/);
    expect(rule(outsideFilm, '.act-ways')).toMatch(/margin-top:\s*1\.5rem/);
  });
});
