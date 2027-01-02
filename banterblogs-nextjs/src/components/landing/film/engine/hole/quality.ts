import type { FilmTier } from '../../types';
import type { Vec2, Vec3 } from '../../kit/maths';

// Everything about the picture that can be set, and what each class of GPU can carry.

export const DEFAULTS = {
  // the sky
  /** how finely the light between the stars is worked out, 0 to 1, against the best this GPU gets (galaxy.ts, resolution.ts) */
  glow: 1,
  background: [0.002, 0.0029, 0.0047] as Vec3,

  // the lens. Blur in pixels of its buffer is aperture * |1 / focus - 1 / distance|; aperture 0 leaves it out
  focus: 20,
  aperture: 0,
  maxBlur: 18,
  dofScale: 0.5,
  dofStep: 1.25,
  /** blur of the shutter towards a point of the picture */
  rush: 0,
  rushTaps: 16,
  rushCentre: [0.5, 0.5] as Vec2,

  // the grade
  exposure: 1,
  bloom: 0.15,
  bloomSpread: 0.62,
  /** the share of the bloom that lies over what is black, and over the sky */
  shadowVeil: 0.012,
  vignette: 0.4,
  white: [1, 0.965, 0.9] as Vec3,
  grain: 0.035,
  fringe: 0.003,
  streak: 0.12,
};
export type HoleParams = typeof DEFAULTS;

export const QUALITY: Record<FilmTier, Partial<HoleParams>> = {
  high: { dofScale: 0.5, dofStep: 1.25, maxBlur: 18, rushTaps: 14 },
  low: { dofScale: 0.34, dofStep: 1.7, maxBlur: 11, rushTaps: 7 },
};
