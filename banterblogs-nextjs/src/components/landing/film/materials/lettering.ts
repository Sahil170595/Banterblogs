import * as THREE from 'three';
import type { ReportFact } from '../facts';
import { atlasLayout } from '../layouts';

// The lettering on the archive's plates: every report's number and title,
// drawn once into one texture, a cell for each.

const NUMBER_FONT = '400 178px Newsreader';
const VERSION_FONT = '500 40px "JetBrains Mono"';
const titleFont = (size: number) => `500 ${size}px Manrope`;
/** Pixels, in a cell of this size; `scale` shrinks the whole atlas. */
const CELL = 512;
/** One that does not go into so many lines is set smaller: under a fifth, a plate that lies aslant has nothing left. */
const TITLE = { left: 30, top: 290, size: 39, leading: 47, width: 448, lines: 4 };
export const LETTERING_FONTS = [NUMBER_FONT, VERSION_FONT, titleFont(TITLE.size)] as const;
const RULE = { left: 32, top: 226, width: 56, height: 5 };
const NUMBER = { left: 26, baseline: 190, width: 460 };
const VERSION = { gap: 34, baseline: 100 };
/** Shares of the height of a cell: how high the letters of a title are, from where down there is nothing else, and its middle. */
export const TITLE_SHARE = { height: TITLE.size / CELL, from: (RULE.top + RULE.height + 4) / CELL, middle: 0.66 } as const;
/** Cells drawn before the page gets a turn. */
const BATCH = 8;

type Pen = OffscreenCanvasRenderingContext2D;

/** A break belongs after a colon and before a bracket: a line that has either in it is this much worse, where 1 is an empty one. */
const PARTS = { in: /: |.\(|\([^)]*$/, cost: 0.3 };
/** A dash stays with the word before it. */
const BETWEEN_WORDS = / (?!—)/;

interface Lines {
  lines: readonly string[];
  /** the less, the better: how empty they are, each squared, so that it is least where they are even */
  cost: number;
}

/** The best way to break the words into exactly so many lines that are no wider than the plate; null if there is none. */
function breakInto(count: number, words: readonly string[], shareOf: (line: string) => number): Lines | null {
  if (count === 0) return words.length ? null : { lines: [], cost: 0 };
  let best: Lines | null = null;
  for (let taken = 1; taken <= words.length; taken++) {
    const line = words.slice(0, taken).join(' ');
    const empty = 1 - shareOf(line);
    if (empty < 0) break;
    const rest = breakInto(count - 1, words.slice(taken), shareOf);
    if (!rest) continue;
    const cost = empty ** 2 + (PARTS.in.test(line) ? PARTS.cost : 0) + rest.cost;
    if (!best || cost < best.cost) best = { lines: [line, ...rest.lines], cost };
  }
  return best;
}

/** A title in as few lines as will hold it, and those as even as they can be: none is left with one short word if it need not be. */
function setTitle(pen: Pen, title: string): { lines: readonly string[]; size: number } {
  const words = title.split(BETWEEN_WORDS);
  for (let size = TITLE.size; ; size--) {
    const shareOf = (line: string) => (pen.measureText(line).width * size) / (TITLE.size * TITLE.width);
    for (let count = 1; count <= TITLE.lines; count++) {
      const set = breakInto(count, words, shareOf);
      if (set) return { lines: set.lines, size };
    }
  }
}

function drawCell(pen: Pen, { number, title }: ReportFact): void {
  const [name, version] = number.split(' ');
  pen.font = `${NUMBER_FONT}, Georgia, serif`;
  pen.letterSpacing = '-6px';
  pen.fillText(name === '0' ? 'Phase 0' : name, NUMBER.left, NUMBER.baseline, NUMBER.width);
  if (version) {
    const { width } = pen.measureText(name);
    pen.font = `${VERSION_FONT}, monospace`;
    pen.letterSpacing = '0px';
    pen.fillText(version, VERSION.gap + width, VERSION.baseline);
  }
  pen.fillRect(RULE.left, RULE.top, RULE.width, RULE.height);
  pen.font = `${titleFont(TITLE.size)}, sans-serif`;
  pen.letterSpacing = '0px';
  const { lines, size } = setTitle(pen, title);
  pen.font = `${titleFont(size)}, sans-serif`;
  const leading = (TITLE.leading * size) / TITLE.size;
  lines.forEach((line, i) => pen.fillText(line, TITLE.left, TITLE.top + i * leading));
}

/** The page's own typefaces. If one does not load, the plates are lettered in its fallback. */
async function loadFonts(): Promise<void> {
  await Promise.all(
    LETTERING_FONTS.map((font) =>
      document.fonts.load(font).catch((error: unknown) => {
        console.warn(`[landing film] ${font} did not load for the archive's plates`, error);
      }),
    ),
  );
}

/** Draws a few cells at a time and awaits pause() between them, so that the page keeps its frame rate. */
export async function drawLettering(
  reports: readonly ReportFact[],
  scale: number,
  pause: () => Promise<unknown>,
): Promise<THREE.Texture> {
  await loadFonts();
  const { columns, rows } = atlasLayout(reports.length);
  const canvas = new OffscreenCanvas(columns * CELL * scale, rows * CELL * scale);
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('the archive has no canvas to letter its plates on');
  pen.scale(scale, scale);
  pen.fillStyle = '#fff';
  pen.textBaseline = 'alphabetic';
  for (const [i, report] of reports.entries()) {
    pen.save();
    pen.translate((i % columns) * CELL, Math.floor(i / columns) * CELL);
    drawCell(pen, report);
    pen.restore();
    if (i % BATCH === BATCH - 1) await pause();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 16;
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}
