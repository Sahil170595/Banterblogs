import {
  Y_TO_Z,
  box,
  filleted,
  lathe,
  outline,
  rod,
  roundRect,
  translate,
  type Assembly,
  type Outline,
  type Vec2,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';

// The handset's measures, and the pieces every layer has. It faces +Z, with its
// long side along Y; each layer is modelled about its own z = 0.

export const WIDTH = 1.62;
export const HEIGHT = 3.4;
export const CORNER = 0.27;
export const SCREEN = { width: 1.45, height: 3.23, corner: 0.2 };

/** The four guide rods, just inside the corners. */
export const RODS: readonly Vec2[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
].map(([x, y]) => [x * (WIDTH / 2 - 0.105), y * (HEIGHT / 2 - 0.105)] as const);

/** A rectangle on the board, about its middle. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Parts on the board that need shielding: tracks run round them, and a can stands over the first two. */
export const CANS: readonly Area[] = [
  { x: -0.24, y: 0.52, w: 0.72, h: 0.6 },
  { x: -0.36, y: 1.24, w: 0.62, h: 0.54 },
  { x: 0.44, y: 0.51, w: 0.44, h: 0.5 },
];

export const LENSES = [
  { x: 0.27, y: 1.37, r: 0.13 },
  { x: 0.58, y: 1.37, r: 0.13 },
  { x: 0.42, y: 1.04, r: 0.165 },
] as const;

/** The handset's outline, `grow` wider and higher. */
export const bodyOutline = (grow: number, { support }: { support?: number } = {}): Outline =>
  roundRect(WIDTH + grow, HEIGHT + grow, CORNER + grow / 2, { seg: 5, support });

/** Section of a flat ribbon, by half its thickness and half its width. */
export const ribbonSection = (thick: number, wide: number): Outline =>
  outline(
    [
      [-thick, -wide],
      [thick, -wide],
      [thick, wide],
      [-thick, wide],
    ],
    { r: 0.001, seg: 2 },
  );

/** A box standing on z, about (x, y). */
export function addBox(
  assembly: Assembly,
  [x, y]: Vec2,
  [w, h, d]: readonly [number, number, number],
  material: MaterialKey,
  z = 0,
  chamfer?: number,
): void {
  assembly.add(box(w, h, d, chamfer), material, translate(x, y, z + d / 2));
}

/** What a layer slides on a guide rod with, about the rod. */
export function addBushing(bushing: Assembly): void {
  const section = filleted(
    [
      [0.017, -0.02],
      [0.034, -0.02],
      [0.034, 0.02],
      [0.017, 0.02],
    ],
    0.004,
  );
  bushing.add(lathe(section, { seg: 14, closed: true, support: 0, fseg: 2 }), 'copper', Y_TO_Z);
}

/** The slim post a part stands on that does not reach down to its carriage, from the carriage up to `top`. */
export function addPost(assembly: Assembly, x: number, top: number, z = 0): void {
  const foot = -HEIGHT / 2 - 0.02;
  assembly.add(rod([x, foot, z], [x, top, z], 0.014, 8), 'steel');
  assembly.add(rod([x, top - 0.06, z], [x, top, z], 0.022, 10), 'copper');
}
