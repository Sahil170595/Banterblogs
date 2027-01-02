import type { ActScene } from './scene';

export interface ChimeraScene extends ActScene {
  /** between these two (k) the machines behind the camera's back sink away, so that none hangs in front of the core */
  clear: readonly [from: number, to: number];
}

// The first dive, into the core of the galaxy. It ends before the hole in the middle of
// it, whose black disc is in the middle of the picture, with the words inside. It holds.
// How near the lens comes, and so how wide the disc is, is in engine/lensKeys.ts.
export const chimera: ChimeraScene = {
  id: 'chimera',
  lit: 'project-wyvern',
  clear: [0, 0.15],
  camera: {
    landscape: [
      {
        k: 0.1,
        about: 'hole',
        eye: [21, 5.4, 299],
        offset: [0.08, 0.34],
        fov: 42,
        roll: -0.12,
        focus: 14,
        aperture: 2,
      },
      {
        k: 0.24,
        about: 'hole',
        eye: [16, 2.1, 314],
        offset: [0.44, 0.28],
        fov: 56,
        roll: -0.27,
        focus: 5,
        aperture: 3,
      },
      {
        k: 0.36,
        about: 'hole',
        eye: [13.4, 0.8, 328],
        offset: [0.62, 0.24],
        fov: 66,
        roll: -0.24,
        focus: 1.7,
        aperture: 1.3,
      },
      {
        k: 0.5,
        about: 'hole',
        eye: [11.4, 0.66, 347],
        offset: [0.3, 0.08],
        fov: 66,
        roll: -0.1,
        focus: 1.8,
        aperture: 1.4,
      },
      { k: 0.6, about: 'hole', eye: [9.6, 0.74, 361], offset: [0.1, 0.5], fov: 53, roll: 0, focus: 7, aperture: 0 },
      { k: 0.92, about: 'hole', eye: [9.2, 0.78, 372], offset: [0.06, 0.52], fov: 51, roll: 0, focus: 7, aperture: 0 },
    ],
    portrait: [
      { k: 0.1, about: 'hole', eye: [21, 6, 298], offset: [0, 0.3], fov: 56, roll: -0.08, focus: 14, aperture: 2 },
      {
        k: 0.27,
        about: 'hole',
        eye: [14.6, 1.8, 316],
        offset: [0.2, 0.22],
        fov: 62,
        roll: -0.16,
        focus: 5,
        aperture: 3,
      },
      {
        k: 0.4,
        about: 'hole',
        eye: [12, 0.56, 330],
        offset: [0.22, 0.26],
        fov: 68,
        roll: -0.2,
        focus: 1.8,
        aperture: 1.3,
      },
      {
        k: 0.52,
        about: 'hole',
        eye: [10.4, 0.5, 346],
        offset: [0.1, 0.04],
        fov: 70,
        roll: -0.1,
        focus: 1.9,
        aperture: 1.4,
      },
      { k: 0.64, about: 'hole', eye: [12.6, 2.6, 361], offset: [0.02, 0.63], fov: 70, roll: 0, focus: 9, aperture: 0 },
      { k: 0.92, about: 'hole', eye: [12.2, 2.7, 372], offset: [0, 0.65], fov: 70, roll: 0, focus: 9, aperture: 0 },
    ],
  },
  grade: {
    exposure: [
      [0.1, 0.95],
      [0.6, 0.78],
      [0.94, 0.78],
    ],
  },
  light: {
    key: [-0.5, 0.75, 0.55],
    keyPower: 0.5,
    rimPower: 0.5,
    diskPower: 3,
    skyPower: 0.3,
    core: { at: [0, 0, 0], power: 0 },
  },
};
