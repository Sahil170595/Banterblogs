import type { ActScene } from './scene';

// The handset stands shut before dim clouds of stars; it turns to the lens and
// comes apart, and they are seen between its layers. Then the lens goes in
// between the chassis and the board and out on the far side, where the pad is
// already in sight. The machine turns and opens by itself (its rig).
export const chimeradroid: ActScene = {
  id: 'chimeradroid',
  machine: {
    place: { distance: 18.5, bearing: 223, height: 0 },
    action: [-0.1, 1],
    // It comes on stage wholly behind Echo's dish, in every shape of window, and stays there until `wakes`. It is
    // seen through the gaps between the panels at every moment of that, and lit at once it would flash up in them
    seen: [-0.031, 1.03],
    wakes: 0.0095,
  },
  camera: {
    landscape: [
      { k: 0.1, eye: [-3.87, 3.73, 9.16], look: [-0.6, 0.6, 0], offset: [0.1, 0], fov: 34, roll: 0.02, aperture: 3 },
      { k: 0.205, eye: [-0.6, -0.3, 9.9], look: [0, 0, 0], offset: [0.3, 0], fov: 34, roll: 0.02, aperture: 4 },
      { k: 0.3, eye: [0, -0.35, 9.5], look: [0, 0, 0], offset: [0.3, 0], fov: 34, roll: 0.01, aperture: 4 },
      { k: 0.456, eye: [-0.7, 0.6, 9.7], look: [0, 0.05, 0], offset: [0.27, 0], fov: 35, roll: 0.01, aperture: 4 },
      { k: 0.61, eye: [-1.3, 1.1, 9.3], look: [0, 0.1, 0], offset: [0.22, 0], fov: 36, roll: 0.01, aperture: 4 },
      { k: 0.71, eye: [-1.3, 1, 6.2], look: [0.5, 0.35, 0.6], offset: [0.1, 0], fov: 42, roll: 0, aperture: 2 },
      { k: 0.8, eye: [-0.35, 0.55, 1.9], look: [6, 0.3, -3.4], fov: 55, roll: -0.01, focus: 6, aperture: 1.5 },
      {
        k: 0.862,
        eye: [0.95, 0.6, 0.45],
        look: [18, 0.2, -5.6],
        offset: [0.36, 0],
        fov: 47,
        roll: -0.02,
        focus: 14,
        aperture: 1.5,
      },
    ],
    portrait: [
      { k: 0.1, eye: [-5.53, 2.96, 8.77], look: [-0.3, 0.4, 0], offset: [0, 0.06], fov: 50, roll: 0.02, aperture: 3 },
      { k: 0.21, eye: [-0.6, -0.3, 11.6], look: [0, -0.2, 0], offset: [0, 0.2], fov: 46, roll: 0.02, aperture: 4 },
      { k: 0.3, eye: [0, -0.35, 11.2], look: [0, -0.2, 0], offset: [0, 0.2], fov: 46, roll: 0.01, aperture: 4 },
      { k: 0.456, eye: [-0.8, 0.7, 12.6], look: [0, -0.1, 0], offset: [0, 0.2], fov: 47, roll: 0.01, aperture: 4 },
      { k: 0.61, eye: [-1.5, 1.4, 12.4], look: [0, 0, 0], offset: [0, 0.2], fov: 48, roll: 0.01, aperture: 4 },
      { k: 0.71, eye: [-1.4, 1.1, 7.2], look: [0.4, 0.35, 0.6], offset: [0, 0.06], fov: 54, roll: 0, aperture: 2 },
      { k: 0.8, eye: [-0.35, 0.55, 1.9], look: [6, 0.3, -3.4], fov: 64, roll: -0.01, focus: 6, aperture: 1.5 },
      {
        k: 0.862,
        eye: [0.95, 0.6, 0.45],
        look: [18, 0.2, -5.6],
        offset: [0.1, 0.06],
        fov: 56,
        roll: -0.02,
        focus: 14,
        aperture: 1.5,
      },
    ],
  },
  // the key from the front left, high enough for the glass not to mirror it; the rim is on the left edge of every layer
  light: {
    key: [-0.22, 0.78, 0.85],
    keyPower: 13,
    // it comes up once Echo's dish has gone by
    keyShare: [[0.075, 0.15], [0.14, 1]],
    rim: [-0.92, 0.12, -0.35],
    rimPower: 3,
    diskPower: 3,
    skyPower: 0.6,
    core: { at: [0.9, 0.3, 1], power: 6 },
  },
  grade: { sky: [[0.2, 0.22], [0.8, 0.22]] },
};
