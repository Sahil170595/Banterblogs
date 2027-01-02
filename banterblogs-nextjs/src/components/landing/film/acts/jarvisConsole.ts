import { WHEEL_PLACE } from '../machines/chimeraMultiAgent/flight';
import { ROOM } from '../machines/jarvisConsole/room';
import type { ActScene } from './scene';

// The camera draws back from the wheel, and a round window closes about the picture:
// it was the view from this bridge all along. One person stands at the rail, the
// screens light, the wheel slides away and leaves the Milky Way in the window. The
// long still of the first half. Then out through the same window, past the person,
// towards the accelerator that has come up at its right edge.
export const jarvisConsole: ActScene = {
  id: 'jarvis-console',
  machine: {
    // straight behind the wheel, which then stands in its window
    place: { distance: ROOM.hole, bearing: WHEEL_PLACE.bearing, height: 0.2 },
    action: [-0.08, 0.4],
    // from while the lens is just outside its window until it is outside again
    seen: [-0.17, 1.16],
    // it stays where it is while the camera leaves it
    leave: { from: 1.1, by: 0 },
  },
  camera: {
    landscape: [
      { k: -0.17, eye: [0, 0.44, -3.2], look: [0, 0.35, -14.5], offset: [0.26, -0.05], fov: 43, aperture: 3 },
      { k: -0.06, eye: [0, 0.58, -1.15], look: [0, 0.35, -14.5], offset: [0.12, -0.03], fov: 37.5, focus: 12, aperture: 1.5 },
      { k: 0.07, eye: [0, 0.6, 1], look: [0, 0.35, -10], offset: [0.06, -0.03], fov: 34.5, focus: 9, aperture: 1.5 },
      { k: 0.19, eye: [0, 0.57, 3.2], look: [0, 0.35, -4], offset: [0.05, -0.03], fov: 32, focus: 7, aperture: 2 },
      { k: 0.35, eye: [-0.1, 0.54, 4.3], look: [0, 0.35, -4], offset: [0.05, -0.02], fov: 30.5, focus: 6, aperture: 2 },
      { k: 0.76, eye: [0.08, 0.5, 3.5], look: [0, 0.35, -4], offset: [0.05, -0.02], fov: 30, focus: 5.2, aperture: 2 },
      { k: 0.86, eye: [0.05, 0.56, 2.9], look: [0.2, 0.35, -8], offset: [0.04, -0.02], fov: 33, focus: 5, aperture: 2 },
      { k: 0.95, eye: [0.04, 0.68, 1.6], look: [1, 0.3, -12], fov: 39, focus: 6, aperture: 2 },
      { k: 1.04, eye: [0.14, 0.76, -0.9], look: [3.1, 0.1, -13.5], fov: 46, focus: 10, aperture: 2 },
      { k: 1.085, eye: [0.4, 0.72, -2.2], look: [4.7, 0, -14], fov: 48, roll: 0.02, focus: 10, aperture: 2 },
    ],
    portrait: [
      { k: -0.17, eye: [0, 0.44, -2.9], look: [0, 0.35, -14.5], offset: [0, 0.23], fov: 73, aperture: 3 },
      { k: -0.06, eye: [0, 0.58, -1.15], look: [0, 0.35, -14.5], offset: [0, 0.2], fov: 65, focus: 12, aperture: 1.5 },
      { k: 0.07, eye: [0, 0.6, 1], look: [0, 0.35, -10], offset: [0, 0.2], fov: 59, focus: 9, aperture: 1.5 },
      { k: 0.19, eye: [0, 0.57, 3.2], look: [0, 0.35, -4], offset: [0, 0.2], fov: 56, focus: 7, aperture: 2 },
      { k: 0.35, eye: [-0.1, 0.54, 4.3], look: [0, 0.35, -4], offset: [0, 0.2], fov: 54, focus: 6, aperture: 2 },
      { k: 0.76, eye: [0.08, 0.5, 3.5], look: [0, 0.35, -4], offset: [0, 0.2], fov: 54, focus: 5.2, aperture: 2 },
      { k: 0.86, eye: [0.05, 0.56, 2.9], look: [0.3, 0.35, -8], offset: [0, 0.17], fov: 56, focus: 5, aperture: 2 },
      { k: 0.95, eye: [0.04, 0.68, 1.6], look: [1.6, 0.3, -12], offset: [0, 0.1], fov: 59, focus: 6, aperture: 2 },
      { k: 1.04, eye: [0.14, 0.76, -0.9], look: [4, 0.1, -13], offset: [0, 0.04], fov: 63, focus: 10, aperture: 2 },
      { k: 1.085, eye: [0.4, 0.74, -2.2], look: [5.4, 0, -13.5], fov: 64, roll: 0.02, focus: 10, aperture: 2 },
    ],
  },
  light: {
    key: [0.35, 0.8, 0.5],
    keyPower: 1.6,
    rim: [0, 0.9, -0.45],
    rimPower: 1.1,
    diskPower: 3,
    skyPower: 0.4,
    // the light of the window on the edges of the room: from just outside it, where no floor is under it
    core: { at: [0, 0.6, -2], power: 11 },
  },
  // upright too: the bright band stands behind the person's head and shoulders
  grade: { wideSky: [[0.2, 1], [0.9, 1]] },
};
