import type { ActScene } from './scene';

// The bridge lowers, the iris opens, and the camera flies the barrel towards dark
// sky in the far mouth, with the band of the galaxy low in it. There it turns
// along the orbit, and the bright part of the band comes into the mouth: the rim
// goes by close to the lens, and the furnace is in the picture when it has gone.
// Keep the lens well inside the rim, or its near plane cuts a hole in it.
export const banterpacks: ActScene = {
  id: 'banterpacks',
  machine: {
    place: { distance: 25, bearing: 0, height: -3 },
    action: [0, 1],
    seen: [-1.6, 1.05],
  },
  camera: {
    landscape: [
      { k: 0.1, eye: [-9.6, 1.9, 12.4], look: [0, 0, 0], offset: [0.46, -0.06], fov: 36, roll: 0.03, aperture: 3 },
      { k: 0.36, eye: [-7.4, 0.5, 11.2], look: [0, 0, 0], offset: [0.46, -0.04], fov: 36, roll: 0.01, aperture: 3 },
      { k: 0.53, eye: [-3.8, 0.25, 9.6], look: [0, 0, 0], offset: [0.44, 0], fov: 38, aperture: 3 },
      { k: 0.63, eye: [0, 0.12, 4.9], look: [0, 0.05, -4], fov: 44, focus: 6, aperture: 3 },
      { k: 0.76, eye: [0, 0.08, -1], look: [0, 0.2, -9], fov: 50, focus: 12, aperture: 1 },
      { k: 0.8, eye: [0.15, 0.08, -2.75], look: [1.2, 0.5, -14.7], fov: 51, focus: 13, aperture: 1 },
      { k: 0.84, eye: [0.6, 0.15, -3.2], look: [4.7, 0.9, -14.5], fov: 51.5, roll: -0.01, focus: 14, aperture: 1 },
      { k: 0.88, eye: [0.8, 0.28, -3.8], look: [7.9, 1.5, -13.4], fov: 52, roll: -0.03, focus: 14, aperture: 1 },
      { k: 0.915, eye: [0.75, 0.38, -4.5], look: [8.5, 1.9, -13.5], fov: 52, roll: -0.04, focus: 14, aperture: 1 },
      { k: 0.945, eye: [1.05, 0.6, -5.15], look: [9.1, 2.2, -13.9], fov: 52, roll: -0.045, focus: 14, aperture: 1 },
    ],
    portrait: [
      { k: 0.12, eye: [-10.2, 2.4, 15.2], look: [0, 0, 0], offset: [0.42, 0.1], fov: 56, roll: 0.02, aperture: 3 },
      { k: 0.38, eye: [-8.4, 1.4, 14.2], look: [0, 0, 0], offset: [0.36, 0.12], fov: 55, aperture: 3 },
      { k: 0.63, eye: [0, 0.12, 5.4], look: [0, 0.05, -4], fov: 60, focus: 6, aperture: 3 },
      { k: 0.77, eye: [0, 0.08, -1.2], look: [0, 0.2, -9], fov: 66, focus: 12, aperture: 1 },
      { k: 0.8, eye: [0.25, 0.1, -2.3], look: [1.9, 0.5, -14.2], fov: 66, focus: 13, aperture: 1 },
      { k: 0.84, eye: [0.75, 0.2, -3], look: [6.75, 0.9, -13.4], fov: 65, roll: -0.01, focus: 14, aperture: 1 },
      { k: 0.88, eye: [0.8, 0.3, -3.75], look: [9.8, 1.5, -11.6], fov: 63, roll: -0.03, focus: 14, aperture: 1 },
      { k: 0.915, eye: [0.75, 0.4, -4.45], look: [10.9, 1.9, -11.2], fov: 61, roll: -0.04, focus: 14, aperture: 1 },
      { k: 0.945, eye: [1.05, 0.6, -5.15], look: [11.6, 2.3, -11.6], fov: 60, roll: -0.045, focus: 14, aperture: 1 },
    ],
  },
  grade: {
    exposure: [
      [0.3, 1],
      [0.55, 0.86],
      [0.72, 0.76],
      [0.95, 0.95],
    ],
  },
  // from the hole's side: it rims the masts from behind and falls into the barrel through the far mouth
  light: {
    key: [-0.62, 0.42, -0.66],
    keyPower: 8.5,
    rimPower: 2.4,
    diskPower: 0.8,
    skyPower: 4,
    core: { at: [0, 0.4, -3.2], power: 3.5 },
  },
};
