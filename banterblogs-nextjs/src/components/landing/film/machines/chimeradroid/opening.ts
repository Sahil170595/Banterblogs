import { clamp01, ease, lerp, span, track, type Key } from '../../kit';
import { LEAF } from './dock';

// How the handset comes apart, as a function of the action alone: every layer
// lets go in its turn, glides out on the rods and comes to rest with a little
// give. Later the front half moves on, and leaves room for the lens to go
// through.

/**
 * Where each layer lies when the handset is shut, how far it travels, when it leaves (as a share of the opening), and
 * how far it moves on to make way. Outer layers leave first. From front to back, which is the order of the carriages.
 */
const LAYERS = {
  glass: { shut: 0.103, travel: 2.8, leaves: 0, yields: 0.3 },
  display: { shut: 0.092, travel: 2.16, leaves: 0.1, yields: 0.3 },
  frame: { shut: 0, travel: 1.5, leaves: 0.2, yields: 0.3 },
  shield: { shut: -0.052, travel: 0.58, leaves: 0.34, yields: -0.12 },
  board: { shut: -0.07, travel: -0.1, leaves: 0.3, yields: -0.12 },
  battery: { shut: -0.034, travel: -0.84, leaves: 0.24, yields: -0.12 },
  optics: { shut: -0.03, travel: -1.24, leaves: 0.18, yields: -0.12 },
  coil: { shut: -0.088, travel: -1.84, leaves: 0.09, yields: -0.12 },
  back: { shut: -0.104, travel: -2.5, leaves: 0, yields: -0.12 },
};
export type Layer = keyof typeof LAYERS;
export const LAYER_NAMES = Object.keys(LAYERS) as Layer[];

/** The handset opens between these actions, and one layer takes this share of the opening. */
const OPENS = { from: 0.33, to: 0.62 };
const ONE_LAYER = 0.62;
/** Between these it makes way for the lens. */
const YIELDS = [0.66, 0.8] as const;
/** A layer runs this share of its way too far before it settles, and gets there at this share of its time. */
const GIVE = 0.012;
const ARRIVES = 0.84;

/** Radians it is turned against the action: once round towards the lens as it comes by, then open to the side it goes through. */
const FACING: readonly Key<number>[] = [
  [0, -1.02],
  [0.1, -0.95],
  [0.24, -0.27],
  [0.35, 0.05],
  [0.5, 0.42],
  [0.65, 0.62],
  [0.82, 0.7],
  [1, 0.72],
];
export const facingAt = track(FACING);

/** 0 to 1, a little past it, and back to rest. */
function glide(x: number): number {
  if (x <= 0 || x >= 1) return clamp01(x);
  const way = ease.inOut(clamp01(x / ARRIVES));
  const after = clamp01((x / ARRIVES - 0.62) / (1 / ARRIVES - 0.62));
  return way + GIVE * Math.sin(after * Math.PI) ** 2;
}

/** How far something that leaves at this share of the opening has gone, 0 to 1. */
export function apart(action: number, leaves: number): number {
  const at = (share: number) => lerp(OPENS.from, OPENS.to, share);
  return glide(clamp01((action - at(leaves)) / (at(leaves + ONE_LAYER) - at(leaves))));
}

/** Where a layer is along the rods. */
export function layerAt(name: Layer, action: number): number {
  const { shut, travel, leaves, yields } = LAYERS[name];
  return shut + travel * apart(action, leaves) + yields * span(action, ...YIELDS, ease.inOut);
}

export const isShut = (action: number): boolean => action <= OPENS.from;

/** Off the middle of its layer, so that shut, the carriages stand side by side. */
export function carriageOffset(name: Layer): number {
  const middle = (LAYER_NAMES.length - 1) / 2;
  return (middle - LAYER_NAMES.indexOf(name)) * LEAF - LAYERS[name].shut;
}
