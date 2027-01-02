import type { ActScene } from './scene';

// The lens comes in low and half way round the pad, until the band of the galaxy
// stands behind it, in an upright window below it. The quad-rotor unfolds, spins
// up and lifts off over its crew; it turns its tail to the lens and leads the way
// out over the band, and the lens is still following when it peels off. The last
// keys belong to the dive to the core.
export const projectWyvern: ActScene = {
  id: 'project-wyvern',
  machine: {
    place: { distance: 24.5, bearing: 285, height: 0.2 },
    action: [0.02, 1.2],
    seen: [-0.37, Infinity],
  },
  // the edge of the pad, which the name reaches to, and the rotor on the right, each where it is farthest out while the words
  // are there
  beside: { words: 272, name: [328, 472], towards: 0.312, away: 0.76 },
  camera: {
    landscape: [
      { k: -0.065, eye: [-11.9, 0.95, -6.2], look: [0, 0, 0], offset: [0.36, 0], fov: 37, roll: -0.02, aperture: 2 },
      { k: 0.03, eye: [-9.2, 1.4, 1.2], look: [0, -0.1, 0], offset: [0.27, -0.05], fov: 36, roll: 0, aperture: 3 },
      { k: 0.14, eye: [-3.4, 1.7, 8.6], look: [0, -0.1, 0], offset: [0.39, -0.09], fov: 43.5, roll: 0.02, aperture: 4, fits: true },
      { k: 0.24, eye: [-2.4, 1.6, 8.5], look: [0, -0.1, 0], offset: [0.345, -0.09], fov: 44.6, roll: 0.02, aperture: 5, fits: true },
      { k: 0.46, eye: [-2, 1.15, 8.4], look: [0, 0.05, 0], offset: [0.237, -0.07], fov: 46.2, roll: 0.01, aperture: 5, fits: true },
      { k: 0.58, eye: [-1.7, 1.55, 8.4], look: [0, 0.5, 0], offset: [0.191, 0], fov: 47.3, roll: 0, aperture: 5, fits: true },
      { k: 0.69, eye: [-1.2, 1.9, 8.2], look: [0, 0.8, -0.6], offset: [0.209, 0.036], fov: 46.7, roll: -0.01, aperture: 5, fits: true },
      // the words have only just gone
      { k: 0.8, eye: [-0.2, 2.5, 7.2], look: [0.3, 0.8, -4], offset: [0.155, 0], fov: 46.2, roll: -0.03, aperture: 4, fits: true },
      { k: 0.9, eye: [1, 3, 5.2], look: [0.2, 0.7, -6], fov: 43.5, roll: -0.06, focus: 14, aperture: 3 },
      { k: 1, eye: [2.42, 3.73, 2.03], look: [-0.13, 0.28, -7.65], fov: 43.36, roll: -0.0786, focus: 14, aperture: 3 },
      {
        k: 1.05,
        eye: [3.54, 4.63, -1.74],
        look: [-0.03, -1.33, -16.82],
        fov: 42.57,
        roll: -0.0937,
        focus: 14,
        aperture: 2.45,
      },
    ],
    portrait: [
      { k: -0.065, eye: [-14.4, 1.5, -7.2], look: [0, 0, 0], offset: [0.04, 0.1], fov: 48, roll: -0.02, aperture: 2 },
      { k: 0.03, eye: [-12.6, 2.2, 2.4], look: [0, -0.1, 0], offset: [0.03, 0.12], fov: 49, roll: 0, aperture: 3 },
      { k: 0.14, eye: [-4.2, 2.5, 13.8], look: [0, -0.1, 0], offset: [0.02, 0.14], fov: 50, roll: 0.02, aperture: 4 },
      { k: 0.24, eye: [-2.9, 2.2, 13.8], look: [0, -0.1, 0], offset: [0, 0.14], fov: 50, roll: 0.02, aperture: 5 },
      { k: 0.46, eye: [-2.2, 1.6, 13.8], look: [0, 0.05, 0], offset: [0, 0.14], fov: 50, roll: 0.01, aperture: 5 },
      { k: 0.6, eye: [-1.7, 1.9, 13.5], look: [0, 0.5, 0], offset: [0, 0.2], fov: 50, roll: 0, aperture: 5 },
      { k: 0.72, eye: [-1, 2.3, 12.4], look: [0, 0.8, -1.5], offset: [0, 0.16], fov: 51, roll: -0.01, aperture: 5 },
      { k: 0.83, eye: [0.1, 2.8, 10.6], look: [0.2, 0.6, -4], offset: [0, 0.06], fov: 52.5, roll: -0.03, aperture: 4 },
      { k: 0.92, eye: [1.2, 3.4, 8.2], look: [0.2, 0.2, -6.2], fov: 54, roll: -0.05, focus: 14, aperture: 3 },
      { k: 1, eye: [2.48, 4.13, 4.96], look: [0.18, -0.14, -7.68], fov: 54.7, roll: -0.06, focus: 14, aperture: 3 },
      {
        k: 1.05,
        eye: [3.61, 5.15, 0.64],
        look: [0.35, -2.01, -16.9],
        fov: 55.2,
        roll: -0.0677,
        focus: 14,
        aperture: 2.45,
      },
    ],
  },
  light: {
    key: [-0.5, 0.75, 0.55],
    keyPower: 5.5,
    // from behind on the left: from its usual side the whole deck mirrored it at once as the lens came round
    rim: [-0.45, 0.35, -0.8],
    rimPower: 2.4,
    diskPower: 3,
    skyPower: 0.5,
    core: { at: [0, -0.75, 0], power: 5 },
  },
};
