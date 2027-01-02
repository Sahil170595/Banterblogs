import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filmFacts } from '../../../filmFacts';
import type { ReportFact } from '../../facts';
import { packAssemblies, setDetail, unpackParts } from '../../kit';
import { isInstanced } from '../../kit/flags';
import { MACHINES } from '../../machines';
import { rig as archiveRig } from '../../machines/archive';
import { drawLettering } from '../lettering';
import { standInMaterials } from '../standIns';

// Every real title, lettered with Manrope's own widths, on the plate it is cut
// into. In the tunnel a plate lies aslant under its lettering, which stays
// upright: what fits the square the letters are drawn in may still run over the
// edge of the plate.

/** Manrope 500, widths in em, measured in Chromium at 100 px. Added up they come to no less than the line: kerning only draws it in. */
const ADVANCE_EM: Record<string, number> = {
  ' ': 0.2, '&': 0.657, '(': 0.435, ')': 0.435, '-': 0.42, '/': 0.403, ':': 0.313, '—': 0.78,
  '1': 0.406, '2': 0.578, '3': 0.563, '6': 0.621, '8': 0.591,
  A: 0.646, B: 0.619, C: 0.723, D: 0.681, E: 0.575, F: 0.51, G: 0.714, I: 0.249, J: 0.476, K: 0.611, L: 0.518, M: 0.846, N: 0.696,
  O: 0.732, P: 0.615, Q: 0.732, R: 0.641, S: 0.63, T: 0.6, U: 0.708, V: 0.616, W: 0.949,
  a: 0.563, b: 0.6, c: 0.561, d: 0.6, e: 0.59, f: 0.362, g: 0.6, h: 0.604, i: 0.249, j: 0.263, k: 0.51, l: 0.249, m: 0.865,
  n: 0.604, o: 0.6, p: 0.6, q: 0.6, r: 0.373, s: 0.53, t: 0.411, u: 0.604, v: 0.523, w: 0.779, x: 0.536, y: 0.538, z: 0.531,
};
/** how far its letters reach below the line they stand on, in em */
const DESCENT_EM = 0.21;
/** pixels: the cell of the atlas a plate has, and how wide a line may be in it */
const CELL = 512;
const WIDEST = 448;
/** the line that the fourth of four lines stands on, at the full size */
const LOWEST = 431;
/** a word with fewer letters than this looks left over when it has a line to itself */
const SHORT_WORD = 8;
/** pixels: smaller than this, a title is not read on a plate */
const SMALLEST = 30;

const sizeIn = (font: string) => Number.parseFloat(/([\d.]+)px/.exec(font)?.[1] ?? '');
const widthOf = (text: string, size: number) =>
  [...text].reduce((sum, letter) => {
    const advance = ADVANCE_EM[letter];
    if (advance === undefined) throw new Error(`the width of ${JSON.stringify(letter)} is not in the table: measure it`);
    return sum + advance;
  }, 0) * size;

interface Line {
  text: string;
  left: number;
  base: number;
  size: number;
}

/** What is written in Manrope in each cell. */
async function titlesOf(reports: readonly ReportFact[]): Promise<Line[][]> {
  const cells: Line[][] = [];
  class Canvas {
    getContext() {
      const pen = {
        font: '',
        scale: () => {},
        save: () => cells.push([]),
        restore: () => {},
        translate: () => {},
        fillRect: () => {},
        measureText: (text: string) => ({ width: pen.font.includes('Manrope') ? widthOf(text, sizeIn(pen.font)) : 0 }),
        fillText: (text: string, left: number, base: number) => {
          if (pen.font.includes('Manrope')) cells[cells.length - 1].push({ text, left, base, size: sizeIn(pen.font) });
        },
      };
      return pen;
    }
  }
  vi.stubGlobal('OffscreenCanvas', Canvas);
  await drawLettering(reports, 1, async () => {});
  return cells;
}

const named = ({ number, title }: ReportFact) => `${number} ${title}`;

describe('the lettering of the plates', () => {
  const { reports, measurements } = filmFacts();

  beforeEach(() => {
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'fonts');
  });

  it('has every title whole, no wider than its plate and no lower than four lines of it', async () => {
    const cells = await titlesOf(reports);
    expect(cells).toHaveLength(reports.length);
    const misfits = cells.flatMap((lines, i) => {
      expect(lines.map(({ text }) => text).join(' ')).toBe(reports[i].title);
      const fits = lines.every(({ text, base, size }) => widthOf(text, size) <= WIDEST && base <= LOWEST && size >= SMALLEST);
      return fits ? [] : [named(reports[i])];
    });
    expect(misfits).toEqual([]);
  });

  it('leaves no short word alone on a line, and no dash at the head of one', async () => {
    const cells = await titlesOf(reports);
    const poor = cells.filter((lines) =>
      lines.some(({ text }) => text.startsWith('—') || (!text.includes(' ') && text.length < SHORT_WORD)),
    );
    expect(poor.map((lines) => lines.map(({ text }) => text).join(' / '))).toEqual([]);
  });

  it('cuts nothing off at the edge of a plate, in the tunnel or on the floor', async () => {
    const cells = await titlesOf(reports);
    setDetail(0.5);
    const counts = { reports: reports.length, measurements };
    const parts = unpackParts(packAssemblies(MACHINES.archive.build({ detail: 0.5, counts })));
    const rig = archiveRig(parts, standInMaterials(), { counts, letters: null });
    const copies: THREE.InstancedMesh[] = [];
    rig.root.traverse((object) => {
      if (isInstanced(object)) copies.push(object);
    });
    const lettering = copies.find(({ geometry }) => geometry.hasAttribute('cell'));
    if (!lettering) throw new Error('the archive has no lettering');
    lettering.geometry.computeBoundingBox();
    const square = lettering.geometry.boundingBox ?? new THREE.Box3();
    const edge = new THREE.Box3().setFromPoints([...rig.plates.corners]);
    const [letters, plate, point] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Vector3()];
    // from above the nearest of the rows the lens flies through before it is at the archive's own
    const run = { lens: 100, light: 0, sunk: 0, embers: { power: 0, beyond: 0 } };
    for (const unrolled of [0, 1]) {
      rig.update(unrolled, 12, 0, undefined, unrolled ? null : run);
      const over = Array.from({ length: lettering.count }, (_, copy) => copy).filter((copy) => {
        lettering.getMatrixAt(copy, letters);
        letters.premultiply(rig.plates.matrixAt(copy, plate).invert());
        return cells[copy % cells.length].some(({ text, left, base, size }) =>
          [left, left + widthOf(text, size)].some((x) => {
            const across = square.min.x + (x / CELL) * (square.max.x - square.min.x);
            const along = square.min.z + ((base + DESCENT_EM * size) / CELL) * (square.max.z - square.min.z);
            point.set(across, 0, along).applyMatrix4(letters).setY(0);
            return !edge.containsPoint(point);
          }),
        );
      });
      const names = over.map((copy) => named(reports[copy % reports.length]));
      expect(names, unrolled ? 'on the floor' : 'in the tunnel').toEqual([]);
    }
  });
});
