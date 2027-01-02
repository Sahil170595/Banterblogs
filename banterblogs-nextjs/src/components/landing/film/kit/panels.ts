import { rng, type Rng } from './maths';

// Relief maps drawn as pixels in a worker: the plating of a hull, and the
// engraved page on the archive's plates. One recursive layout gives the
// normals, the crevices, a tone for every panel and the lit windows, so the
// windows sit on real panels.

const { abs, floor, hypot, max, min, round, sin } = Math;

/** A square map that tiles: `size` units of surface to `res` pixels. */
export interface PanelMap {
  size: number;
  res: number;
  /** rg normal, b height against its surroundings (128 = level), a tone */
  relief: Uint8Array;
  /** the lit windows, rgb */
  windows: Uint8Array;
}

export interface PanelOptions {
  size?: number;
  res?: number;
  seed?: number;
  /** the smallest panel */
  min?: number;
  /** width of the joint between two panels */
  seam?: number;
  /** the share of panels with windows in them, and of those windows that are lit */
  windows?: number;
  lit?: number;
}

type Paint = (pixel: number) => void;
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a panel's bolts, vents and windows are drawn into. Coordinates are in units, and wrap round. */
class PanelCanvas {
  readonly height: Float32Array;
  readonly tone: Float32Array;
  readonly windows: Uint8Array;
  readonly scale: number;

  constructor(
    readonly size: number,
    readonly res: number,
  ) {
    this.scale = res / size;
    this.height = new Float32Array(res * res);
    this.tone = new Float32Array(res * res).fill(0.5);
    this.windows = new Uint8Array(res * res * 4);
  }

  wrap(i: number): number {
    return ((i % this.res) + this.res) % this.res;
  }

  fill(x: number, y: number, w: number, h: number, paint: Paint): void {
    const x0 = round(x * this.scale);
    const y0 = round(y * this.scale);
    const x1 = round((x + w) * this.scale);
    const y1 = round((y + h) * this.scale);
    for (let j = y0; j < y1; j++) {
      const row = this.wrap(j) * this.res;
      for (let i = x0; i < x1; i++) paint(row + this.wrap(i));
    }
  }

  raise(x: number, y: number, w: number, h: number, by: number): void {
    this.fill(x, y, w, h, (i) => {
      this.height[i] += by;
    });
  }
}

const WINDOW = { pitchX: 0.026, pitchY: 0.034, width: 0.016, height: 0.0105, depth: 0.003, tone: 0.06 };
/** Light colours of the rooms behind the windows, and the share of rooms up to which each is used. */
const ROOM_LIGHTS = [
  { upTo: 0.72, rgb: [1, 0.8, 0.56] },
  { upTo: 0.9, rgb: [1, 0.6, 0.3] },
  { upTo: Infinity, rgb: [1, 0.93, 0.8] },
];

/** Decks of windows, lit in runs so that they read as rooms. */
function drawWindows(canvas: PanelCanvas, { x, y, w, h }: Rect, lit: number, random: Rng): void {
  const rows = floor((h - 0.05) / WINDOW.pitchY);
  const columns = floor((w - 0.05) / WINDOW.pitchX);
  const left = x + (w - columns * WINDOW.pitchX) / 2;
  const top = y + (h - rows * WINDOW.pitchY) / 2;
  if (rows < 1) return;
  for (let row = 0; row < rows; row++) {
    let on = random() < lit;
    let warmth = random();
    if (random() < 0.16) continue;
    for (let column = 0; column < columns; column++) {
      if (random() < 0.3) {
        on = random() < lit;
        warmth = random();
      }
      const level = on ? random.range(0.45, 1) : 0;
      const rgb = (ROOM_LIGHTS.find(({ upTo }) => warmth < upTo) ?? ROOM_LIGHTS[ROOM_LIGHTS.length - 1]).rgb;
      const px = left + column * WINDOW.pitchX + 0.005;
      const py = top + row * WINDOW.pitchY + 0.009;
      canvas.fill(px, py, WINDOW.width, WINDOW.height, (i) => {
        canvas.height[i] -= WINDOW.depth;
        canvas.tone[i] = WINDOW.tone;
        for (let c = 0; c < 3; c++) canvas.windows[i * 4 + c] = 255 * level * rgb[c];
      });
    }
  }
}

function drawVents(canvas: PanelCanvas, { x, y, w, h }: Rect): void {
  const PITCH = 0.022;
  const upright = w < h;
  const count = floor(((upright ? h : w) - 0.06) / PITCH);
  const length = (upright ? w : h) * 0.62;
  for (let i = 0; i < count; i++) {
    const offset = 0.03 + i * PITCH;
    if (upright) canvas.raise(x + (w - length) / 2, y + offset, length, 0.011, -0.007);
    else canvas.raise(x + offset, y + (h - length) / 2, 0.011, length, -0.007);
  }
}

function drawHatch(canvas: PanelCanvas, { x, y, w, h }: Rect, random: Rng): void {
  const rim = min(w, h) * 0.14;
  const lid = [x + rim + 0.008, y + rim + 0.008, w - 2 * rim - 0.016, h - 2 * rim - 0.016] as const;
  canvas.raise(x + rim, y + rim, w - 2 * rim, h - 2 * rim, -0.005);
  canvas.raise(...lid, 0.004);
  const tone = random.range(0.2, 0.75);
  canvas.fill(...lid, (i) => {
    canvas.tone[i] = tone;
  });
}

function drawEquipment(canvas: PanelCanvas, { x, y, w, h }: Rect, floorLevel: number, random: Rng): void {
  const BOXES = 7;
  for (let k = 0; k < BOXES; k++) {
    const bw = random.range(0.02, 0.09);
    const bh = random.range(0.015, 0.06);
    const tone = random.range(0.15, 0.7);
    const bx = x + random.range(0.02, max(0.021, w - bw - 0.02));
    const by = y + random.range(0.02, max(0.021, h - bh - 0.02));
    if (bw > w * 0.7 || bh > h * 0.7) continue;
    canvas.fill(bx, by, bw, bh, (i) => {
      canvas.height[i] = floorLevel + 0.007;
      canvas.tone[i] = tone;
    });
  }
}

function drawScrews(canvas: PanelCanvas, { x, y, w, h }: Rect): void {
  const IN = 0.014;
  const SIZE = 0.007;
  for (const [sx, sy] of [
    [IN, IN],
    [w - IN, IN],
    [IN, h - IN],
    [w - IN, h - IN],
  ]) {
    canvas.raise(x + sx - SIZE / 2, y + sy - SIZE / 2, SIZE, SIZE, -0.004);
  }
}

/** One panel: plain, or with windows, vents, a hatch or equipment on it. */
function drawPanel(canvas: PanelCanvas, lot: Rect, seam: number, windows: number, lit: number, random: Rng): void {
  const gap = seam / 2;
  const face = { x: lot.x + gap, y: lot.y + gap, w: lot.w - seam, h: lot.h - seam };
  const kind = random();
  // now and then a panel that is much darker, or a pale ceramic one
  const tone = random() < 0.12 ? random.range(0.0, 0.25) : random() < 0.07 ? 0.95 : random.range(0.36, 0.68);
  const level = random.pick([0.004, 0.004, 0.0055, 0.0085]);
  canvas.fill(face.x, face.y, face.w, face.h, (i) => {
    canvas.height[i] = level;
    canvas.tone[i] = tone;
  });
  if (face.w < 0.09 || face.h < 0.07) return;
  if (kind < windows && face.w > 0.16) return drawWindows(canvas, face, lit, random);
  if (kind < windows + 0.16) return drawVents(canvas, face);
  if (kind < windows + 0.32) drawHatch(canvas, face, random);
  else if (kind < windows + 0.46) drawEquipment(canvas, face, level, random);
  drawScrews(canvas, face);
}

/** Box blur over a map that wraps round. */
function blur(source: Float32Array, size: number, radius: number, wrap: (i: number) => number): Float32Array {
  const across = new Float32Array(size * size);
  const out = new Float32Array(size * size);
  const count = 2 * radius + 1;
  for (let y = 0; y < size; y++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += source[y * size + wrap(k)];
    for (let x = 0; x < size; x++) {
      across[y * size + x] = sum / count;
      sum += source[y * size + wrap(x + radius + 1)] - source[y * size + wrap(x - radius)];
    }
  }
  for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += across[wrap(k) * size + x];
    for (let y = 0; y < size; y++) {
      out[y * size + x] = sum / count;
      sum += across[wrap(y + radius + 1) * size + x] - across[wrap(y - radius) * size + x];
    }
  }
  return out;
}

/** Writes a normal from two slopes, as bytes. */
function writeNormal(out: Uint8Array, at: number, dx: number, dy: number): void {
  const length = 1 / hypot(dx, dy, 1);
  out[at] = 127.5 - dx * length * 127;
  out[at + 1] = 127.5 - dy * length * 127;
}
const byte = (value: number) => max(0, min(255, value));

export function makePanelMap({
  size = 2.4,
  res = 1024,
  seed = 1,
  min: least = 0.2,
  seam = 0.007,
  windows = 0.4,
  lit = 0.36,
}: PanelOptions = {}): PanelMap {
  const MOST_CUTS = 9;
  const LEAST_CUTS = 2;
  const canvas = new PanelCanvas(size, res);
  const random = rng(seed);
  // every draw from `random` is part of the look: their order must not change
  const divide = (x: number, y: number, w: number, h: number, level: number) => {
    const large = w > least * 2 || h > least * 2 || level < LEAST_CUTS;
    if (!large || level >= MOST_CUTS || (level > LEAST_CUTS && random() < 0.13)) {
      drawPanel(canvas, { x, y, w, h }, seam, windows, lit, random);
      return;
    }
    const upright = w > h * random.range(0.7, 1.3);
    const share = random.pick([0.3, 0.42, 0.5, 0.5, 0.61, 0.7]);
    if (upright) {
      divide(x, y, w * share, h, level + 1);
      divide(x + w * share, y, w * (1 - share), h, level + 1);
    } else {
      divide(x, y, w, h * share, level + 1);
      divide(x, y + h * share, w, h * (1 - share), level + 1);
    }
  };
  divide(0, 0, size, size, 0);

  // the narrow blur turns pixel steps into bevels; the wide one is only what the crevices are measured against
  const CREVICE_BLUR = 0.012;
  const CREVICE_GAIN = 16000;
  const wrap = (i: number) => canvas.wrap(i);
  const wide = round(CREVICE_BLUR * canvas.scale);
  const height = blur(canvas.height, res, 1, wrap);
  const level = blur(blur(canvas.height, res, wide, wrap), res, wide, wrap);
  const relief = new Uint8Array(res * res * 4);
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      const dx = (height[y * res + wrap(x + 1)] - height[y * res + wrap(x - 1)]) * canvas.scale * 0.5;
      const dy = (height[wrap(y + 1) * res + x] - height[wrap(y - 1) * res + x]) * canvas.scale * 0.5;
      writeNormal(relief, i * 4, dx, dy);
      relief[i * 4 + 2] = byte(128 + (height[i] - level[i]) * CREVICE_GAIN);
      relief[i * 4 + 3] = 255 * canvas.tone[i];
      canvas.windows[i * 4 + 3] = 255;
    }
  }
  return { size, res, relief, windows: canvas.windows };
}

/** One page of relief, `res` pixels across and down. */
export interface PageMap {
  res: readonly [width: number, height: number];
  relief: Uint8Array;
}

/** The face of an archive plate: ruled lines, columns and a figure, with nothing to read. */
export function makePageMap({ width: w, height: h, res }: { width: number; height: number; res: number }): PageMap {
  const SEED = 5;
  const COLUMNS = 3;
  const BARS = 9;
  const columns = res;
  const rows = round((res * h) / w);
  const scale = columns / w;
  const height = new Float32Array(columns * rows);
  const random = rng(SEED);
  const raise = (x: number, y: number, width: number, tall: number, by: number) => {
    for (let j = max(0, round(y * scale)); j < min(rows, round((y + tall) * scale)); j++) {
      for (let i = max(0, round(x * scale)); i < min(columns, round((x + width) * scale)); i++)
        height[j * columns + i] += by;
    }
  };
  raise(0.05, 0.05, w - 0.1, h - 0.1, -0.003);
  raise(0.06, 0.06, w - 0.12, h - 0.12, 0.003);
  raise(0.12, h - 0.2, w * 0.5, 0.055, -0.006);
  raise(0.12, h - 0.26, w * 0.3, 0.022, -0.005);
  const columnWidth = (w - 0.24) / COLUMNS - 0.07;
  for (let c = 0; c < COLUMNS; c++) {
    const x = 0.12 + (c * (w - 0.24)) / COLUMNS;
    for (let y = 0.12; y < h - 0.32; y += 0.032) {
      // the figure takes the lower half of the last column
      if (c === COLUMNS - 1 && y > 0.12 && y < h * 0.5) continue;
      if (random() < 0.1) continue;
      raise(x, y, columnWidth * (random() < 0.2 ? random.range(0.3, 0.7) : 1), 0.011, -0.005);
    }
  }
  const figureX = 0.12 + ((COLUMNS - 1) * (w - 0.24)) / COLUMNS;
  raise(figureX, 0.12, columnWidth, h * 0.5 - 0.14, -0.004);
  for (let i = 0; i < BARS; i++) {
    const x = figureX + 0.02 + (i * (columnWidth - 0.04)) / BARS;
    const tall = (h * 0.5 - 0.2) * (0.3 + 0.7 * abs(sin(i * 1.3 + 0.6)));
    raise(x, 0.14, (columnWidth - 0.04) / BARS - 0.012, tall, 0.006);
  }
  const relief = new Uint8Array(columns * rows * 4);
  const at = (x: number, y: number) => height[max(0, min(rows - 1, y)) * columns + max(0, min(columns - 1, x))];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const o = (y * columns + x) * 4;
      const dx = (at(x + 1, y) - at(x - 1, y)) * scale * 0.5;
      const dy = (at(x, y + 1) - at(x, y - 1)) * scale * 0.5;
      const level = height[y * columns + x];
      writeNormal(relief, o, dx, dy);
      relief[o + 2] = byte(128 + level * 14000);
      relief[o + 3] = byte(128 + level * 9000);
    }
  }
  return { res: [columns, rows], relief };
}
