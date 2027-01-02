// What the page lays over the roll call, in px of the window. The film keeps its
// machines clear of all of it (film/engine/fit.ts), rollCallStyles.ts sizes the
// words by it, and filmRollCall.ts puts the names between them.

/** How high the header is. */
export const HEADER = 72;
/** The rail (ActRail.tsx), in windows at least so wide. */
export const RAIL = { from: 1024, width: 56 };
/** px of the right side that it takes, where the page's media queries see a window so wide. */
export const railIn = (queried: number) => (queried < RAIL.from ? 0 : RAIL.width);

/** The part of a window that the page fills, in px. */
export interface PageWindow {
  width: number;
  height: number;
  /** The width that the page's media queries go by. They count the scrollbar, which the page stands beside. */
  queried?: number;
}

/** Length of the line from a machine to its name, and the gap between the two. */
export const LEAD = 18;
export const GAP = 7;
/** How far the second line, what the machine is in the sentence, hangs below the middle of the name. */
export const ROLE_BELOW = 28;
/** What a name needs around it. */
export const CLEAR = 14;

/** The page's text size, unless the reader has set another. */
const REM = 16;
/** The heading's type: so many hundredths of the window's width, between two sizes in rem, and no more than a low window has room for. */
const TYPE = { least: 3.25, vw: 4.4, most: 4.5, svh: 10, less: 1.1 };
export const HEADING_TYPE = `min(clamp(${TYPE.least}rem, ${TYPE.vw}vw, ${TYPE.most}rem), ${TYPE.svh}svh - ${TYPE.less}rem)`;

/** Around the words, in rem: under them, less of it in a window no higher than this, and to their right. */
export const AROUND = { under: 3.5, underLow: 2, low: 720, right: 5.5 };
/** Heights: a line of the heading, of its size, and in rem the space under it and a line of the text. */
export const LINES = { heading: 0.95, space: 1.25, text: 1.625 };
/** Of its size, what the heading takes to stand on one line, as it does in a very low window. */
const ON_ONE_LINE = 9;

/** Their column in windows from so wide on: its width in rem, the lines of the text in it, and the width of the gateway's name in px. */
export const COLUMNS = [
  { from: 768, width: 20, text: 3, gateway: 81 },
  { from: 1024, width: 22, text: 3, gateway: 81 },
  { from: 1280, width: 28, text: 2, gateway: 93 },
] as const;
/** In the landing's sheet, where the film's wide picture is: that begins at 4/5, and not where a window is as wide as it is high. */
export const COLUMN_STYLES = COLUMNS.map(({ from, width }) => `@media (min-aspect-ratio: 4/5) and (min-width: ${from}px) { .roll-call-heading { max-width: ${width}rem; } }`).join(' ');

export interface Room {
  /** the upper left corner of the words, which stand in the lower right one of the window */
  words: { left: number; top: number };
  /** how much of the right side the rail takes */
  rail: number;
  /** how far the gateway's name reaches from the machine to the right, and below the end of its line */
  name: { right: number; below: number };
}

/** What there is of all that in a wide window of this size. */
export function roomIn({ width, height, queried = width }: PageWindow): Room {
  const column = COLUMNS.findLast(({ from }) => queried >= from) ?? COLUMNS[0];
  const wide = Math.max(TYPE.least * REM, Math.min((TYPE.vw * queried) / 100, TYPE.most * REM));
  const type = Math.min(wide, (TYPE.svh * height) / 100 - TYPE.less * REM);
  const under = height > AROUND.low ? AROUND.under : AROUND.underLow;
  const heading = LINES.heading * type * (type * ON_ONE_LINE > column.width * REM ? 2 : 1);
  return {
    words: {
      left: width - (AROUND.right + column.width) * REM,
      top: height - heading - (under + LINES.space + column.text * LINES.text) * REM,
    },
    rail: railIn(queried),
    name: { right: LEAD + GAP + column.gateway, below: ROLE_BELOW },
  };
}
