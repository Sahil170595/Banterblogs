import type { ActScene } from './scene';

// The wide shot: the band of the Milky Way across the upper left, the gateway
// half in shadow at the right, clean black at the lower left for the headline.
export const open: ActScene = {
  id: 'open',
  lit: 'banterpacks',
  camera: {
    landscape: [
      { k: 0, about: 'hole', eye: [46, 4, -20.5], offset: [-0.2, 0.27], fov: 25.8, roll: 0.055, focus: 43, aperture: 0 },
      { k: 0.08, about: 'hole', eye: [43, 3.1, -20], offset: [-0.2, 0.275], fov: 26.6, roll: 0.05, focus: 40, aperture: 0.2 },
      { k: 0.24, about: 'hole', eye: [36.4, 1.15, -18.2], offset: [-0.215, 0.29], fov: 29.6, roll: 0.035, focus: 30, aperture: 1.4 },
      { k: 0.62, about: 'hole', eye: [34.6, -0.25, -15.8], offset: [-0.36, 0.2], fov: 34, roll: 0.03, focus: 17, aperture: 2.6 },
    ],
    portrait: [
      { k: 0, about: 'hole', eye: [60, 10.6, -7], offset: [-0.05, 0.46], fov: 44, roll: 0.05, focus: 47, aperture: 0 },
      { k: 0.08, about: 'hole', eye: [56.4, 9.2, -7.3], offset: [-0.05, 0.458], fov: 45, roll: 0.05, focus: 44, aperture: 0.2 },
      { k: 0.24, about: 'hole', eye: [48.6, 6, -8.6], offset: [-0.08, 0.46], fov: 49, roll: 0.04, focus: 36, aperture: 1.2 },
      { k: 0.62, about: 'hole', eye: [43.6, 2.6, -11.4], offset: [-0.24, 0.36], fov: 54, roll: 0.03, focus: 26, aperture: 2 },
    ],
  },
  light: {
    key: [-0.62, 0.42, -0.66],
    keyPower: 11,
    rimPower: 4,
    diskPower: 7,
    skyPower: 0.9,
    core: { at: [0, 0.2, -5.6], power: 14 },
  },
};
