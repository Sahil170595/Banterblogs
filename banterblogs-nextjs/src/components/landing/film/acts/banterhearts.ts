import type { ActScene } from './scene';

// The armour parts at the waist on its pins. The camera leaves the gateway with
// the band of the galaxy on its left and the furnace on its right and swings round
// the outside: the furnace crosses in front of the brightest of the band as it
// begins to open. While its words are read the band runs on behind it, dimmer, in
// a wide window; in an upright one there is little but dark sky.
export const banterhearts: ActScene = {
  id: 'banterhearts',
  machine: {
    place: { distance: 20, bearing: 50, height: 0.4 },
    action: [-0.35, 1.1],
    seen: [-0.35, 1.09],
  },
  // the gallery about the cage, at the height of the lines under the name, and the ends of the pins
  beside: { words: 322, name: [272, 393], towards: 0.295, away: 0.66 },
  camera: {
    landscape: [
      { k: -0.03, eye: [-12.8, -0.6, -3.7], look: [0, 0, 0], offset: [0.56, -0.02], fov: 53, roll: -0.05, aperture: 1 },
      { k: 0.05, eye: [-9.5, 0.8, 2.7], look: [0, 0, 0], offset: [0.36, 0], fov: 50, roll: -0.05, aperture: 3 },
      { k: 0.2, eye: [-5.2, 0.4, 7.8], look: [0, 0, 0], offset: [-0.3, 0], fov: 40, roll: -0.03, aperture: 4, fits: true },
      { k: 0.55, eye: [-1.4, 0.1, 8.6], look: [0, 0, 0], offset: [-0.4, 0], fov: 38, aperture: 5, fits: true },
      { k: 0.76, eye: [2.2, 1, 8.4], look: [0, 0, 0], offset: [-0.4, 0], fov: 39, roll: 0.03, aperture: 5, fits: true },
    ],
    portrait: [
      { k: -0.03, eye: [-12.8, -0.4, -3.2], look: [0, 0, 0], offset: [0.16, 0.08], fov: 59, roll: -0.05, aperture: 1 },
      { k: 0.05, eye: [-10.2, 0.8, 6.5], look: [0, 0, 0], offset: [0.16, 0.16], fov: 55, roll: -0.04, aperture: 3 },
      { k: 0.18, eye: [-4.8, 0.5, 13.8], look: [0, 0, 0], offset: [0.04, 0.22], fov: 50, roll: -0.03, aperture: 4 },
      { k: 0.55, eye: [-1.2, 0.1, 11.8], look: [0, 0, 0], offset: [0, 0.22], fov: 48, aperture: 5 },
      { k: 0.76, eye: [2.2, 1, 11.6], look: [0, 0, 0], offset: [-0.06, 0.22], fov: 48, roll: 0.02, aperture: 5 },
    ],
  },
  light: {
    key: [-0.72, 0.5, 0.48],
    keyPower: 4.6,
    rimPower: 2.4,
    diskPower: 2.6,
    skyPower: 0.5,
    core: { at: [0, 0, 0], power: 20 },
  },
};
