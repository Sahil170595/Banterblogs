import type { ActScene } from './scene';

// A probe runs the five gates. The camera falls in behind it, goes through every
// gate at its heels and comes out before the open band of the galaxy, under which
// the probe then flies off.
export const chimeraforge: ActScene = {
  id: 'chimeraforge',
  machine: {
    place: { distance: 24, bearing: 160, height: -0.4 },
    turn: 1.047,
    action: [0.02, 1.26],
    // it starts behind a screen of the bridge: sooner it sticks out into the roof glass, later into the window
    seen: [-0.126, 1.3],
    leave: { from: 0.94, by: 1.1 },
  },
  camera: {
    landscape: [
      { k: 0.14, eye: [-9.31, 1.1, 10.07], look: [-1.8, 0, 0.6], fov: 49, roll: 0.03, focus: 9, aperture: 2 },
      { k: 0.24, eye: [-7.06, 0.72, 8.51], look: [-1.5, 0, 0.9], fov: 49, roll: 0.02, focus: 6, aperture: 2 },
      { k: 0.34, eye: [-4.9, 0.34, 7.1], look: [-1.2, 0, 1.2], fov: 50, focus: 3.5, aperture: 3 },
      { k: 0.44, eye: [-2.9, 0.12, 4.8], look: [0, 0, 0], fov: 60, roll: 0.03, focus: 3, aperture: 2 },
      { k: 0.66, eye: [0.5, 0.08, -0.87], look: [4.1, 0.05, -7.9], fov: 64, roll: -0.03, focus: 3, aperture: 2 },
      { k: 0.81, eye: [3.1, 0.2, -5.4], look: [4.95, 0.1, -17.25], fov: 49, roll: -0.02, focus: 5, aperture: 2 },
      { k: 0.85, eye: [6.76, 0.85, -1.4], look: [8.2, 0.4, -16.5], fov: 47, roll: 0.01, focus: 9, aperture: 1.5 },
    ],
    portrait: [
      { k: 0.14, eye: [-9.17, 1.25, 10.11], look: [-2.2, 0.2, 0.8], fov: 64, roll: 0.03, focus: 9, aperture: 2 },
      { k: 0.24, eye: [-6.56, 1.05, 8.77], look: [-1.6, 0.3, 0.5], fov: 64, roll: 0.02, focus: 6, aperture: 2 },
      { k: 0.34, eye: [-4.1, 0.9, 7.8], look: [-1.36, 0.35, 0.28], fov: 64, focus: 3.5, aperture: 3 },
      { k: 0.44, eye: [-2.9, 0.15, 5], look: [0, 0, 0], fov: 72, roll: 0.03, focus: 3, aperture: 2 },
      { k: 0.66, eye: [0.4, 0.08, -0.7], look: [4.1, 0.05, -7.9], fov: 76, roll: -0.03, focus: 3, aperture: 2 },
      { k: 0.81, eye: [3.1, 0.4, -5.4], look: [2.6, 0.2, -17.4], offset: [0, 0.24], fov: 66, focus: 5, aperture: 2 },
      { k: 0.86, eye: [7.0, 1.3, -1.3], look: [4.6, 0.7, -15], offset: [0, 0.22], fov: 69, focus: 9, aperture: 1.5 },
    ],
  },
  light: {
    key: [-0.45, 0.75, 0.6],
    keyPower: 4.6,
    rimPower: 2,
    diskPower: 3,
    skyPower: 0.45,
    core: { at: [0, 0, 0], power: 5 },
  },
};
