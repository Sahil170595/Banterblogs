import type { ActScene } from './scene';

// The mast unfurls five dishes, one for each channel, as the probe comes in, and
// the probe flies by behind it. The brightest clouds of the galaxy stand beside the
// mast, not behind it, and are dimmed for it (grade.sky).
// The lens leaves past the edge of one dish, on its dark side: the dish sinks,
// comes up again in front of the next place, and lets go of it on its right.
export const echo: ActScene = {
  id: 'echo',
  machine: {
    place: { distance: 25, bearing: 206, height: 0.6 },
    action: [-0.42, 0.42],
    // on stage while the lens looks past it: any sooner, it stands behind a ring of Chimeraforge as a pale scrap
    seen: [-0.265, 1.5],
  },
  // the dish in front, and the one at the top left
  beside: { words: 448, towards: 0.065, away: 0.62 },
  camera: {
    landscape: [
      { k: -0.12, eye: [-14.5, 1.1, 3.5], look: [-4.8, 0.8, -3.55], fov: 45, roll: 0.02, focus: 15, aperture: 1.5 },
      { k: -0.04, eye: [-10.5, 2, 11], look: [-3.8, 0.9, -0.15], fov: 39, roll: 0.03, focus: 15, aperture: 2 },
      { k: 0.1, eye: [-0.6, 2.7, 13.4], look: [0, 0.8, 0], offset: [-0.1, 0], fov: 34, roll: 0.03, aperture: 3, fits: true },
      { k: 0.36, eye: [5.2, 2.5, 12.3], look: [0, 0.75, 0], offset: [-0.24, 0], fov: 32.5, roll: -0.01, aperture: 3, fits: true },
      { k: 0.66, eye: [6, 2.6, 11.6], look: [0, 0.65, 0], offset: [-0.24, 0], fov: 33, roll: -0.03, aperture: 3, fits: true },
      { k: 0.8, eye: [5.6, 2.7, 10.3], look: [0.3, 0.8, 0], offset: [-0.2, 0], fov: 33.5, roll: -0.03, aperture: 3, fits: true },
      {
        k: 0.882,
        eye: [3.9, 2.65, 6.6],
        look: [1.5, 1.7, -0.3],
        offset: [-0.06, 0],
        fov: 34,
        roll: -0.03,
        aperture: 3,
      },
      { k: 0.99, eye: [1, 3.8, 1.55], look: [1.18, 3.12, -1.81], fov: 32.4, roll: 0, aperture: 2 },
    ],
    portrait: [
      { k: -0.1, eye: [-13.2, 1.9, 7], look: [-4.4, 0.4, -3.9], offset: [0, 0.2], fov: 74, roll: 0.02, aperture: 1.5 },
      { k: -0.04, eye: [-11.8, 2.6, 13.8], look: [-4.8, 0.4, 1.7], offset: [0, 0.2], fov: 63, roll: 0.03, aperture: 2 },
      { k: 0.1, eye: [-0.8, 3.4, 18.4], look: [0, 0.4, 0], offset: [0, 0.2], fov: 42, roll: 0.03, aperture: 3 },
      { k: 0.42, eye: [3.4, 3.2, 18.2], look: [0, 0.4, 0], offset: [0.02, 0.22], fov: 40, aperture: 3 },
      { k: 0.64, eye: [4.2, 3.2, 17.6], look: [0, 0.4, 0], offset: [0.02, 0.22], fov: 40, aperture: 3 },
      { k: 0.78, eye: [4.7, 3.1, 14.6], look: [0.3, 0.7, 0], offset: [0, 0.16], fov: 41, roll: -0.02, aperture: 3 },
      { k: 0.882, eye: [3.9, 2.7, 7.4], look: [1.6, 1.7, -0.3], offset: [0, 0.04], fov: 44, roll: -0.03, aperture: 3 },
      { k: 0.99, eye: [0.85, 4.07, 3.85], look: [1.37, 3.91, -1.16], fov: 44.4, roll: 0, aperture: 2 },
    ],
  },
  // the dishes have a lit side and a dark one, and the clouds behind them are no brighter than either
  light: {
    key: [-0.74, 0.44, 0.52],
    keyPower: 11,
    // the back of the dish goes by close to the lens: in the full key it lit up the whole page
    keyShare: [[0.86, 1], [0.94, 0.15]],
    rimPower: 6,
    diskPower: 1.6,
    skyPower: 0.25,
    core: { at: [0, 0, 1], power: 3 },
  },
  grade: { sky: [[0.2, 0.16], [0.7, 0.16]] },
};
