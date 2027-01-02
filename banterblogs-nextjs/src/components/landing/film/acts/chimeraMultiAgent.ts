import { WHEEL_PLACE, WHEEL_TIME, rideAlong } from '../machines/chimeraMultiAgent/flight';
import type { ActScene } from './scene';

// The wheel is short of one module. It overtakes the camera at the furnace, burning,
// and the camera falls in behind it, half way round the orbit, until it drops into
// its berth. The rest of the wheel locks; the camera ends on its axis, with the band
// of the galaxy behind the wheel, in a wide window in its open hub too, and waits
// there for the bridge to close round it.
export const chimeraMultiAgent: ActScene = {
  id: 'chimera-multi-agent',
  machine: {
    place: WHEEL_PLACE,
    action: [WHEEL_TIME.from, WHEEL_TIME.to],
    // it slides off along its orbit while the bridge looks on, and is behind the bridge's wall by then
    seen: [WHEEL_TIME.from, 1.42],
  },
  camera: {
    landscape: [
      { k: -0.12, ...rideAlong({ from: [63.2, 28.75, 1.5], turn: 14, rise: 4, away: 9 }), focus: 3, fov: 45, roll: 0.03, aperture: 2 },
      { k: 0, ...rideAlong({ from: [82, 29.8, 1.7], turn: 26, rise: 3, away: 9 }), focus: 4.2, fov: 47, roll: 0.06, aperture: 2 },
      { k: 0.1, ...rideAlong({ from: [100, 31.2, 2.7], turn: 30, rise: -4, away: 9 }), focus: 5, fov: 46, roll: 0.05, aperture: 2 },
      { k: 0.2, ...rideAlong({ from: [117.5, 33, 4], turn: 26, rise: -11, away: 9 }), focus: 6.4, fov: 44, roll: 0.03, aperture: 2 },
      { k: 0.28, ...rideAlong({ from: [129.5, 34.6, 4.1], turn: 13, rise: -10, away: 9 }), fov: 41, roll: 0.01, aperture: 2 },
      { k: 0.36, ...rideAlong({ from: [137.5, 35.3, 3], turn: 1, rise: -8, away: 11 }), fov: 42, aperture: 3 },
      { k: 0.48, eye: [-0.8, 1, 10.9], look: [0, 0, 0], offset: [0.36, -0.06], fov: 45, aperture: 4 },
      { k: 0.62, eye: [0, 0.2, 10.4], look: [0, 0, 0], offset: [0.36, -0.06], fov: 46.5, aperture: 4 },
      { k: 0.76, eye: [0, 0.2, 10.2], look: [0, 0, 0], offset: [0.32, -0.06], fov: 46.5, aperture: 3 },
    ],
    portrait: [
      { k: -0.08, ...rideAlong({ from: [67.4, 31.5, 1.5], turn: 8, rise: 5, away: 9 }), focus: 5.5, fov: 60, roll: 0.03, aperture: 2 },
      { k: 0, ...rideAlong({ from: [83.8, 31.5, 1.6], turn: 9, rise: 4, away: 9 }), focus: 5.2, fov: 62, roll: 0.05, aperture: 2 },
      { k: 0.1, ...rideAlong({ from: [102.5, 32.2, 2.7], turn: 11, rise: -3, away: 9 }), focus: 5.3, fov: 62, roll: 0.04, aperture: 2 },
      { k: 0.2, ...rideAlong({ from: [119.5, 33.6, 4.1], turn: 16, rise: -11, away: 9 }), focus: 6, fov: 64, roll: 0.02, aperture: 2 },
      { k: 0.28, ...rideAlong({ from: [130.5, 35.2, 4.2], turn: 16, rise: -13, away: 9 }), fov: 67, roll: 0.01, aperture: 2 },
      { k: 0.36, ...rideAlong({ from: [138, 36.2, 3], turn: 9, rise: -12, away: 11.7 }), fov: 70, aperture: 3 },
      { k: 0.48, eye: [-0.6, 1.1, 11.6], look: [0, 0, 0], offset: [0, 0.22], fov: 74, aperture: 4 },
      { k: 0.62, eye: [0, 0.2, 11.2], look: [0, 0, 0], offset: [0, 0.24], fov: 76, aperture: 4 },
      { k: 0.76, eye: [0, 0.2, 11], look: [0, 0, 0], offset: [0, 0.24], fov: 76, aperture: 3 },
    ],
  },
  light: {
    key: [-0.6, 0.62, 0.5],
    keyPower: 7.5,
    rimPower: 3.2,
    diskPower: 3,
    skyPower: 0.8,
    core: { at: [0, 0, -1.2], power: 6 },
  },
};
