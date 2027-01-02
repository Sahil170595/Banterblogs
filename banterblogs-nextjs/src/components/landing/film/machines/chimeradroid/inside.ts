import * as THREE from 'three';
import {
  TAU,
  Y_TO_Z,
  around,
  box,
  circle,
  compose,
  filleted,
  lathe,
  lerp,
  plate,
  rotate,
  roundRect,
  sector,
  slab,
  sweep,
  translate,
  turnZ,
  type Assembly,
  type Detail,
} from '../../kit';
import { LENSES, addPost, ribbonSection } from './common';

// The layers between the board and the back: battery, cameras, charging coil.

const { PI, cos, sin } = Math;
const SIDES = [-1, 1];

export function addBattery(battery: Assembly): void {
  const [x, y] = [0.13, -0.44];
  const support = 0.012;
  const cell = plate(roundRect(1.1, 1.06, 0.05, { seg: 3, support }), { depth: 0.12, bevel: 0.026, bseg: 3, support });
  battery.add(cell, 'graphite', translate(x, y, -0.06));
  for (const s of SIDES) battery.add(box(0.012, 0.98, 0.084, 0.003), 'steel', translate(x + s * 0.553, y, 0));
  battery.add(box(1.02, 0.05, 0.03, 0.006), 'steel', translate(x, y + 0.55, 0));
  // the pull tab
  battery.add(slab(roundRect(0.26, 1.09, 0.03), 0.004, 0.001), 'copper', translate(x + 0.32, y, 0.06));
  battery.add(slab(roundRect(0.2, 0.12, 0.03), 0.004, 0.001), 'copper', translate(x + 0.32, y - 0.58, 0.06));
  // a label, its print as bars
  battery.add(slab(roundRect(0.46, 0.34, 0.02), 0.003, 0.001), 'ceramic', translate(x - 0.24, y + 0.26, 0.06));
  for (let i = 0; i < 4; i++) {
    const line = box(0.34 - i * 0.05, 0.012, 0.003, 0.001);
    battery.add(line, 'black', translate(x - 0.27 - i * 0.025, y + 0.35 - i * 0.05, 0.0645));
  }
  const ribbon = [
    new THREE.Vector3(-0.2, 0.1, 0.0),
    new THREE.Vector3(-0.2, 0.2, 0.0),
    new THREE.Vector3(-0.2, 0.3, 0.03),
    new THREE.Vector3(-0.2, 0.36, 0.08),
  ];
  addPost(battery, x, y - 0.53);
  battery.add(sweep(ribbonSection(0.003, 0.1), ribbon, { up: new THREE.Vector3(0, 0, 1) }), 'copper');
}

/** The cameras' carrier and their barrels, which look out of the back. */
export function addOptics(optics: Assembly): void {
  const holes = LENSES.map(({ x, y, r }) => circle(r * 0.8, 24, x - 0.42, y - 1.2));
  optics.add(slab(roundRect(0.62, 0.7, 0.07), 0.03, 0.008, { holes }), 'steel', translate(0.42, 1.2, -0.015));
  addPost(optics, 0.42, 0.86);
  for (const { x, y, r } of LENSES) {
    const place = compose(translate(x, y, 0), rotate(-PI / 2));
    const barrel = filleted(
      [
        [r * 0.82, -0.05],
        [r, -0.05],
        [r, 0.05],
        [r * 0.9, 0.06],
        [r * 0.9, 0.15],
        [r * 0.74, 0.15],
        [r * 0.74, 0],
      ],
      0.006,
    );
    optics.add(lathe(barrel, { seg: 40, closed: true, support: 0 }), 'graphite', place);
    const collar = lathe(
      [
        [r * 0.9, 0.08],
        [r * 0.94, 0.08],
        [r * 0.94, 0.1],
        [r * 0.9, 0.1],
      ],
      { seg: 36, closed: true, support: 0, r: 0.002 },
    );
    optics.add(collar, 'copper', place);
    // the sensor behind it
    optics.add(slab(roundRect(r * 1.7, r * 1.7, 0.02), 0.03, 0.006), 'black', translate(x, y, 0.045));
    optics.add(slab(roundRect(r * 1.1, r * 0.8, 0.01), 0.006, 0.002), 'copper', translate(x, y, 0.074));
  }
}

/** One glass element of radius 1 in its ring. */
export function addLensElement(lens: Assembly): void {
  const glass = filleted(
    [
      [0, -0.018],
      [0.5, -0.016],
      [0.9, 0.0],
      [0.9, 0.024],
      [0.5, 0.05],
      [0, 0.058],
    ],
    0.02,
  );
  lens.add(lathe(glass, { seg: 30, support: 0 }), 'pane', Y_TO_Z);
  const ring = filleted(
    [
      [0.88, -0.03],
      [1, -0.03],
      [1, 0.05],
      [0.88, 0.05],
    ],
    0.01,
  );
  lens.add(lathe(ring, { seg: 34, closed: true, support: 0 }), 'copper', Y_TO_Z);
}

/** The charging coil on its pad, in a ring of magnets. */
export function addCoil(coil: Assembly, detail: Detail): void {
  const TURNS = 11;
  const stepsPerTurn = detail === 1 ? 44 : 30;
  const middle = -0.34;
  const spiral: THREE.Vector3[] = [];
  for (let i = 0; i <= TURNS * stepsPerTurn; i++) {
    const a = (i / stepsPerTurn) * TAU;
    const r = lerp(0.17, 0.5, i / TURNS / stepsPerTurn);
    spiral.push(new THREE.Vector3(r * cos(a), middle + r * sin(a), 0.012));
  }
  coil.add(slab(circle(0.55, 56), 0.01, 0.003), 'black', translate(0, middle, -0.006));
  coil.add(sweep(roundRect(0.013, 0.021, 0.004, { seg: 1 }), spiral, { up: new THREE.Vector3(0, 0, 1) }), 'copper');
  around(18, (a) => {
    const magnet = slab(sector(0.585, 0.65, -0.145, 0.145, { r: 0.008, seg: 5 }), 0.018, 0.004);
    coil.add(magnet, 'steel', compose(translate(0, middle, -0.006), turnZ(a)));
  });
  addPost(coil, 0, middle - 0.65);
  coil.add(box(0.05, 0.62, 0.008, 0.002), 'copper', translate(0.03, middle + 0.42, 0.028));
  coil.add(slab(roundRect(0.24, 0.16, 0.02), 0.03, 0.006), 'black', translate(0.03, middle + 0.78, 0));
  coil.add(slab(circle(0.1, 24), 0.014, 0.004), 'steel', translate(0, middle, 0));
}
