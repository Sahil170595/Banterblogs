import { describe, expect, it } from 'vitest';
import { FURNACE_HALF_HEIGHT, atlasLayout, pinLayout, plateLayout, towerLayout } from '../layouts';

const TAU = Math.PI * 2;

describe('pinLayout: one pin for every thousand measurements', () => {
  it('lays 1,463 pins out as 19 rows of 77, every other row half a step round', () => {
    const { rows, pitch, pins } = pinLayout(1_463_000);
    expect(rows).toBe(19);
    expect(pitch).toBe(0.166);
    expect(FURNACE_HALF_HEIGHT).toBe((19 * 0.166) / 2);
    expect(pins).toHaveLength(1463);
    // the exact arithmetic of the picture: 77 round, lowest row first
    expect(pins).toEqual(
      Array.from({ length: 1463 }, (_, i) => {
        const row = Math.floor(i / 77);
        const column = i % 77;
        return { row, column, angle: ((column + 0.5 * (row % 2)) / 77) * TAU, y: (row - 9) * 0.166 };
      }),
    );
  });

  it.each([1_000, 76_000, 77_500, 1_464_000, 1_500_999, 2_100_000])(
    'has exactly one pin per thousand of %i',
    (measurements) => {
      const { rows, pins } = pinLayout(measurements);
      expect(pins).toHaveLength(Math.floor(measurements / 1000));
      const perRow = Array.from({ length: rows }, (_, row) => pins.filter((pin) => pin.row === row).length);
      // no row looks half empty: they differ by one pin at most
      expect(Math.max(...perRow) - Math.min(...perRow)).toBeLessThanOrEqual(1);
    },
  );

  it('keeps every row inside the furnace, however many there are', () => {
    for (const measurements of [400_000, 1_463_000, 3_000_000]) {
      const heights = pinLayout(measurements).pins.map(({ y }) => Math.abs(y));
      expect(Math.max(...heights)).toBeLessThan(FURNACE_HALF_HEIGHT);
    }
  });
});

describe('plateLayout: one plate for every report', () => {
  it('lays 55 plates out as five full rows of eleven, the first report furthest away', () => {
    const { rows, stagger, plates } = plateLayout(55);
    expect(rows).toBe(5);
    expect(stagger).toBe(0.07);
    expect(plates).toEqual(Array.from({ length: 55 }, (_, i) => ({ row: 4 - Math.floor(i / 11), column: i % 11 })));
  });

  it.each([1, 11, 54, 56, 61, 80])('has exactly %i plates, and the nearest row is always full', (count) => {
    const { rows, plates } = plateLayout(count);
    expect(plates).toHaveLength(count);
    expect(rows).toBe(Math.ceil(count / 11));
    expect(new Set(plates.map(({ row, column }) => `${row} ${column}`)).size).toBe(count);
    if (count >= 11) expect(plates.filter(({ row }) => row === 0)).toHaveLength(11);
  });

  it('centres a row that is not full', () => {
    const far = plateLayout(58).plates.slice(0, 3);
    expect(far.map(({ row, column }) => [row, column])).toEqual([
      [5, 4],
      [5, 5],
      [5, 6],
    ]);
  });

  it('has the last row flat by the end of the unrolling, however many rows there are', () => {
    for (const count of [5, 55, 90]) {
      const { rows, stagger } = plateLayout(count);
      expect((rows - 1) * stagger).toBeLessThanOrEqual(0.28);
    }
  });
});

describe('atlasLayout: where each plate finds its lettering', () => {
  it('is 8 across and 7 down for 55 reports', () => {
    expect(atlasLayout(55)).toEqual({ columns: 8, rows: 7 });
  });
  it('grows by whole rows', () => {
    expect(atlasLayout(56).rows).toBe(7);
    expect(atlasLayout(57).rows).toBe(8);
  });
});

describe('towerLayout: the same plates standing, eleven round', () => {
  it('is five rows high for 55 reports', () => {
    expect(towerLayout(55)).toEqual({ rows: 5, squeeze: 1 });
  });
  it('keeps its height: more rows are lower rows', () => {
    for (const count of [10, 56, 100]) {
      const { rows, squeeze } = towerLayout(count);
      expect(rows).toBe(Math.ceil(count / 11));
      expect(rows * squeeze).toBeCloseTo(5);
    }
  });
});
