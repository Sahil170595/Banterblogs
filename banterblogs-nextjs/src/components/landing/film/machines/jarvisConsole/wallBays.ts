import type * as THREE from 'three';
import {
  box,
  compose,
  filleted,
  lathe,
  moveOutline,
  rotate,
  roundRect,
  slab,
  translate,
  type Assembly,
  type Vec2,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';

// The cabinets along the side walls, in four layouts, so that no two
// neighbours are alike.

const { PI, min } = Math;

/** Where a bay's parts go: its assembly, and its face, seen along -Z. */
class BayFace {
  constructor(
    readonly body: Assembly,
    readonly face: THREE.Matrix4,
  ) {}

  at(x: number, y: number, z = 0): THREE.Matrix4 {
    return compose(this.face, translate(x, y, z));
  }

  /** A small box on the face. */
  put([w, h, d]: readonly [number, number, number], material: MaterialKey, x: number, y: number, z = 0.018): void {
    this.body.add(box(w, h, d, min(w, h, d) * 0.3), material, this.at(x, y, z));
  }
}

function addLocker(bay: BayFace): void {
  bay.body.add(slab(roundRect(0.62, 0.44, 0.02), 0.018, 0.005), 'dark', bay.face);
  bay.put([0.012, 0.14, 0.02], 'steel', 0.25, 0, 0.026);
  bay.put([0.5, 0.012, 0.01], 'copper', -0.03, -0.17);
}

function addLouvres(bay: BayFace): void {
  for (const x of [-0.17, 0.17]) {
    bay.body.add(slab(roundRect(0.3, 0.44, 0.02), 0.018, 0.005), 'hull', bay.at(x, 0));
    for (let k = 0; k < 9; k++) bay.put([0.24, 0.008, 0.014], 'dark', x, -0.14 + k * 0.034, 0.022);
  }
}

function addDrawers(bay: BayFace): void {
  [
    { height: 0.2, y: -0.12 },
    { height: 0.13, y: 0.055 },
    { height: 0.09, y: 0.175 },
  ].forEach(({ height, y }, i) => {
    const front = slab(roundRect(0.62, height, 0.014), 0.022 + i * 0.006, 0.005);
    bay.body.add(front, i === 1 ? 'hull' : 'dark', bay.at(0, y));
    bay.put([0.22, 0.01, 0.016], 'steel', 0, y + height * 0.28, 0.034);
  });
}

function addInstruments(bay: BayFace): void {
  const recess = moveOutline(roundRect(0.34, 0.3, 0.02), -0.1, 0.02);
  bay.body.add(slab(roundRect(0.62, 0.44, 0.02), 0.012, 0.004, { holes: [recess] }), 'hull', bay.face);
  bay.put([0.33, 0.29, 0.004], 'black', -0.1, 0.02, 0.0);
  for (let k = 0; k < 4; k++) {
    const odd = k % 2;
    bay.put([0.26 - odd * 0.09, 0.01, 0.006], 'lamp', -0.12 + odd * 0.03, -0.07 + k * 0.055, 0.006);
  }
  const knob: Vec2[] = [
    [0, 0],
    [0.032, 0],
    [0.026, 0.03],
    [0, 0.03],
  ];
  for (const y of [-0.12, 0, 0.12]) {
    bay.body.add(
      lathe(filleted(knob, 0.004), { seg: 16, support: 0 }),
      'steel',
      compose(bay.face, translate(0.2, y, 0.012), rotate(PI / 2)),
    );
  }
}

const LAYOUTS = [addLocker, addLouvres, addDrawers, addInstruments];

/** One bay on `face`. Bays numbered in a row get different layouts. */
export const addBay = (body: Assembly, face: THREE.Matrix4, number: number): void =>
  LAYOUTS[number % LAYOUTS.length](new BayFace(body, face));
