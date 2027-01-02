import type { AtlasSize } from './atlas';

// How much of the galaxy each tier of GPU is given to draw.

export interface Size {
  atlas: AtlasSize;
  /** stars in each of the sets about the lens */
  near: number;
  /** stars in the crowd about Sagittarius A* */
  crowd: number;
  /** grains of hot gas that go round it */
  grains: number;
  /** layers that a wall of dust is made of */
  leaves: 3 | 5;
  /** maps that are magnified are read with care */
  crisp: boolean;
  /**
   * Pixels of the picture to one of the glow at best, at rest and while the lens flies; the stars (shaders/apart.ts) and
   * what is solid keep their size. A slow GPU gets a coarser one (GalaxyFrame.glow in galaxy.ts).
   */
  rough: readonly [number, number];
}
export const SIZES: Record<'high' | 'low', Size> = {
  high: {
    atlas: { core: [4096, 2048], round: [8192, 896], octaves: 9, grain: 192, sparse: 320_000, swarm: 300_000 },
    near: 24_000,
    crowd: 260_000,
    grains: 620_000,
    leaves: 5,
    crisp: true,
    rough: [1, 1],
  },
  low: {
    atlas: { core: [2048, 1024], round: [6144, 640], octaves: 8, grain: 96, sparse: 90_000, swarm: 160_000 },
    near: 6000,
    crowd: 120_000,
    grains: 230_000,
    leaves: 3,
    crisp: false,
    rough: [1.7, 2],
  },
};
