import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { systemById } from '../actCopy';
import { FILM_LAYOUT_QUERY } from '../filmGate';
import { LANDING_STYLESHEET } from '../landingStylesheet';
import { AROUND, COLUMNS, COLUMN_STYLES, HEADER, HEADING_TYPE, LINES, RAIL, roomIn } from '../rollCallRoom';

// The film fits its machines into the room that the page's words leave them. It
// works that room out, so its numbers have to be the page's own. They are read
// here from the files of the page, which say each of them in their own way.

/** As Chrome lays the page out: the upper left corner of the words, in px. */
const MEASURED = [
  [1024, 700, 584, 469],
  [1024, 768, 584, 513],
  [1100, 800, 660, 545],
  [1180, 820, 740, 565],
  [1280, 540, 744, 399],
  [1280, 720, 744, 511],
  [1366, 625, 830, 476],
  [1366, 768, 830, 526],
  [1440, 900, 904, 650],
  [1536, 730, 1000, 495],
  [1920, 1080, 1384, 813],
  [2560, 1080, 2024, 813],
] as const;
/**
 * The same with a scrollbar beside the page, which its media queries count and the picture does not: how wide the window
 * is for them, the page, and the corner. In the first four the two are on either side of a breakpoint.
 */
const WITH_SCROLLBAR = [
  [1024, 1016, 768, 576, 515],
  [1031, 1023, 768, 583, 515],
  [1280, 1272, 720, 736, 513],
  [1284, 1276, 720, 740, 513],
  [768, 760, 720, 352, 491],
  [1440, 1432, 900, 896, 652],
] as const;
/** Higher than they are wide, but wide for the film: its wide picture begins at 4/5. */
const NEARLY_SQUARE = [
  [800, 792, 810, 384, 557],
  [900, 892, 1000, 484, 747],
  [1100, 1092, 1200, 652, 947],
] as const;
/** px: a line of type is rounded to whole ones */
const EXACT = 3;

/** px to a rem, and to one of Tailwind's steps; and the width at which its xl: begins */
const REM = 16;
const STEP = 4;
const XL = 1280;
/** The gateway's name, and how wide Chrome sets it, in sizes of its type. */
const NAME = { text: 'Banterpacks', wide: 5.8 };

const css = LANDING_STYLESHEET.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const source = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8').replace(/\s+/g, ' ');
const words = source('ActWords.tsx');
/** the numbers that a file has in these places */
function numbersIn(text: string, places: RegExp): number[] {
  const found = text.match(places);
  if (!found) throw new Error(`the page says it another way now: ${places}`);
  return found.slice(1).map(Number);
}

describe('the room of the roll call', () => {
  it.each(MEASURED)('at %i x %i ends where the words begin', (width, height, left, top) => {
    const { words: corner } = roomIn({ width, height });
    expect(corner.left).toBe(left);
    expect(Math.abs(corner.top - top)).toBeLessThanOrEqual(EXACT);
  });

  it.each([...WITH_SCROLLBAR, ...NEARLY_SQUARE])('in a window of %i with a page of %i x %i goes by what the media queries see', (queried, width, height, left, top) => {
    const { words: corner, rail } = roomIn({ width, height, queried });
    expect(corner.left).toBe(left);
    expect(Math.abs(corner.top - top)).toBeLessThanOrEqual(EXACT);
    expect(rail).toBe(queried < RAIL.from ? 0 : RAIL.width);
  });

  it("is worked out with the stylesheet's own numbers", () => {
    expect(css).toContain(`.act-text[data-act-text="gateway"] { --type-display-72: ${HEADING_TYPE}; }`);
    const [under] = numbersIn(css, /@media \(min-width: 768px\) \{ \.act-text \{ padding-inline: 2rem; padding-bottom: ([\d.]+)rem; \}/);
    const [low, underLow] = numbersIn(css, /@media \(min-width: 768px\) and \(max-height: (\d+)px\) \{ \.act-text \{ padding-block: [\d.]+rem ([\d.]+)rem; \}/);
    const [right] = numbersIn(css, /@media \(min-width: 768px\) and \(min-aspect-ratio: 4\/5\) \{ \.act-text \{ padding-right: ([\d.]+)rem; \}/);
    expect(AROUND).toEqual({ under, underLow, low, right });
    expect(css).toContain(COLUMN_STYLES);
    const [space] = numbersIn(words, /className="roll-call-told mt-([\d.]+) text-copy-16 /);
    expect(LINES.space * REM).toBe(space * STEP);
    // the column has one owner: a class of its own would go by another shape of window
    expect(words).toMatch(/data-roll-heading="" className="roll-call-heading max-w-md shrink-0"/);
  });

  it('gives the words their column wherever the film shows its wide picture', () => {
    const rules = [...css.matchAll(/@media \(min-aspect-ratio: 4\/5\) and \(min-width: (\d+)px\) \{ \.roll-call-heading \{ max-width: (\d+)rem; \} \}/g)];
    const columns = rules.map(([, from, width]) => [Number(from), Number(width)]);
    expect(columns).toEqual(COLUMNS.map(({ from, width }) => [from, width]));
    // the later rule wins, so they have to come from the narrowest window to the widest
    expect(columns).toEqual([...columns].sort(([a], [b]) => a - b));
    expect(numbersIn(FILM_LAYOUT_QUERY, /min-width: (\d+)px/)).toEqual([COLUMNS[0].from]);
  });

  it('knows how wide the name of the gateway is set there', () => {
    const [small, large] = numbersIn(words, /className="flex min-h-11 items-center text-copy-(\d+) sm:whitespace-nowrap xl:text-copy-(\d+) /);
    expect(systemById('banterpacks').name).toBe(NAME.text);
    for (const { from, gateway } of COLUMNS) expect(gateway, `from ${from}`).toBe(Math.round(NAME.wide * (from < XL ? small : large)));
  });

  it('leaves the header its own', () => {
    // on the landing, where the bar is not that of the other pages
    expect(numbersIn(source('../Header.tsx'), /isLanding \? 'flex h-\[(\d+)px\] /)).toEqual([HEADER]);
  });

  it('leaves the rail its own where there is one', () => {
    expect(numbersIn(css, /@media \(min-width: (\d+)px\) and \(pointer: fine\) \{ \.act-rail \{ position: fixed; /)).toEqual([RAIL.from]);
    // a tick, and the room on both sides of it that is part of its link
    const [before, tick] = numbersIn(source('ActRail.tsx'), /justify-end pl-(\d+) .*act-rail-tick h-0\.5 w-(\d+) /);
    const [after] = numbersIn(css, /\.act-rail a \{ position: relative; padding-right: ([\d.]+)rem; \}/);
    expect((before + tick) * STEP + after * REM).toBe(RAIL.width);
    expect(roomIn({ width: RAIL.from, height: 768 }).rail).toBe(RAIL.width);
    expect(roomIn({ width: RAIL.from - 1, height: 768 }).rail).toBe(0);
  });
});
