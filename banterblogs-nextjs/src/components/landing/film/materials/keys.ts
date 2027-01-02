// Every surface by name. build() says what a part is made of with one of
// these; the page keeps one set of materials per machine under the same names.

/** The film's own surfaces (recipes.ts): any machine may use them. */
export type SurfaceKey =
  'hull' | 'dark' | 'steel' | 'copper' | 'black' | 'glassy' | 'ember' | 'dish' | 'page' | 'plate' | 'slab';

/** Lights that are drawn, not lit: small windows and warm seams. */
export type LampKey = 'lamp' | 'seam';

/** The hot ends of rods, coloured one by one through setColorAt. */
export type TipKey = 'tip';

/** Surfaces a rig adds to its own set before it takes any parts (addSurface). */
export type ExtraKey =
  | 'forged'
  | 'machined'
  | 'ceramic'
  | 'deck'
  | 'leaf'
  | 'graphite'
  | 'chip'
  | 'circuit'
  | 'pane'
  | 'skin'
  | 'paint'
  | 'cloth';

export type MaterialKey = SurfaceKey | LampKey | TipKey | ExtraKey;

export const isLamp = (key: string): key is LampKey => key === 'lamp' || key === 'seam';
/** Lamps and tips shine of themselves: they cast no shadow and take no part in the occlusion. */
export const isLight = (key: string): key is LampKey | TipKey => isLamp(key) || key === 'tip';
