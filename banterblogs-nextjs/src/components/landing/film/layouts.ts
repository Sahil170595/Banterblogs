import type { LetteringAtlas } from './materials/machineMaterials';

// How the site's numbers are laid out in the picture: a pin in the furnace for
// every thousand measurements, a plate in the archive for every report. The
// counts grow with the site, so the layouts follow them.

const TAU = Math.PI * 2;

const MEASUREMENTS_PER_PIN = 1000;
/** Pins round the core in a row, as near as the count allows. */
const PINS_AROUND = 77;
/** The furnace was built for this many rows this far apart. Its height stays; other counts share it out anew. */
const FURNACE_ROWS = 19;
const FURNACE_PITCH = 0.166;
export const FURNACE_HALF_HEIGHT = (FURNACE_ROWS * FURNACE_PITCH) / 2;

export interface Pin {
  row: number;
  column: number;
  /** round the core, radians */
  angle: number;
  /** above the middle of the core */
  y: number;
}
export interface PinLayout {
  rows: number;
  pitch: number;
  /** lowest row first */
  pins: readonly Pin[];
}

export function pinLayout(measurements: number): PinLayout {
  const count = Math.floor(measurements / MEASUREMENTS_PER_PIN);
  const rows = Math.max(1, Math.round(count / PINS_AROUND));
  const pitch = FURNACE_PITCH * (FURNACE_ROWS / rows);
  const least = Math.floor(count / rows);
  const over = count % rows;
  const pins = Array.from({ length: rows }, (_, row) => {
    const inRow = least + (row < over ? 1 : 0);
    return Array.from({ length: inRow }, (__, column): Pin => ({
      row,
      column,
      angle: ((column + 0.5 * (row % 2)) / inRow) * TAU,
      y: (row - (rows - 1) / 2) * pitch,
    }));
  }).flat();
  return { rows, pitch, pins };
}

/** Plates round the tunnel, and side by side once it lies flat. */
export const PLATES_AROUND = 11;
/** Rows of the tunnel before the archive's own five. The lens flies through them, and they are left behind. */
export const APPROACH_ROWS = 16;
/** How much later each row starts to unroll than the one behind it, and the most the nearest may be late: it still has to lie flat at the end. */
const ROW_STAGGER = 0.07;
const LATEST = 0.28;

export interface Plate {
  /** 0 is the nearest to the viewer */
  row: number;
  /** 0 to PLATES_AROUND - 1; halves in a row that is not full */
  column: number;
}
export interface PlateLayout {
  rows: number;
  stagger: number;
  /** in the order of the reports: the first is the furthest away */
  plates: readonly Plate[];
}

export function plateLayout(reports: number): PlateLayout {
  const rows = Math.max(1, Math.ceil(reports / PLATES_AROUND));
  // the furthest row takes what is left over, where a gap shows least
  const inFurthest = reports - (rows - 1) * PLATES_AROUND;
  const margin = (PLATES_AROUND - inFurthest) / 2;
  const plates = Array.from({ length: reports }, (_, i): Plate => {
    if (i < inFurthest) return { row: rows - 1, column: margin + i };
    const after = i - inFurthest;
    return { row: rows - 2 - Math.floor(after / PLATES_AROUND), column: after % PLATES_AROUND };
  });
  return { rows, stagger: rows > 1 ? Math.min(ROW_STAGGER, LATEST / (rows - 1)) : 0, plates };
}

/** The tower was built for this many rows. Its height stays; other counts share it out anew. */
export const TOWER_ROWS = 5;

/** The same plates standing in a tower, PLATES_AROUND to a row, filled from the bottom. squeeze: a row's height against that of five. */
export function towerLayout(reports: number): { rows: number; squeeze: number } {
  const rows = Math.max(1, Math.ceil(reports / PLATES_AROUND));
  return { rows, squeeze: TOWER_ROWS / rows };
}

const ATLAS_COLUMNS = 8;

/** One cell of lettering for each report, in order. */
export const atlasLayout = (reports: number): LetteringAtlas => ({
  columns: ATLAS_COLUMNS,
  rows: Math.max(1, Math.ceil(reports / ATLAS_COLUMNS)),
});
