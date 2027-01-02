import { box, compose, filleted, lathe, pipe, railing, rod, rotate, translate, truss, type Assembly } from '../../kit';
import { BOOM, FLOOR, TOWER } from './common';

// The service tower beside the pad, and the boom that feeds the craft until it
// goes. The tower is part of the pad's group; the boom turns about its own
// origin, along +X.

const TOP = 2.15;

export function addTower(pad: Assembly, fine: Assembly): void {
  const { x, z } = TOWER;
  const foot = FLOOR - 0.9;
  pad.add(truss([x, foot, z], [x, TOP, z], { w: 0.56, bays: 7, r: 0.026 }), 'steel');
  pad.add(box(1.0, 0.3, 1.0, 0.04), 'skin', translate(x, foot, z));
  pad.add(box(0.3, TOP - foot - 0.2, 0.3, 0.03), 'graphite', translate(x, (foot + TOP) / 2, z));
  for (let i = 0; i < 6; i++) {
    pad.add(box(0.36, 0.05, 0.36, 0.01), i % 2 ? 'steel' : 'copper', translate(x, foot + 0.55 + i * 0.52, z));
  }
  // the platform on top: a cabin with one lit window, and a mast
  pad.add(box(0.86, 0.07, 0.86, 0.015), 'graphite', translate(x, TOP, z));
  pad.add(box(0.5, 0.34, 0.44, 0.03), 'dark', translate(x + 0.08, TOP + 0.2, z - 0.1));
  pad.add(box(0.56, 0.04, 0.5, 0.01), 'ceramic', translate(x + 0.08, TOP + 0.39, z - 0.1));
  pad.add(box(0.01, 0.12, 0.32, 0.003), 'lamp', translate(x - 0.175, TOP + 0.23, z - 0.1));
  pad.add(rod([x + 0.2, TOP + 0.4, z - 0.2], [x + 0.2, TOP + 1.0, z - 0.2], 0.012, 6, 0.005), 'steel');
  pad.add(box(0.03, 0.03, 0.03), 'seam', translate(x + 0.2, TOP + 1.0, z - 0.2));
  // the gangway to the pad, and the ring the boom turns on
  const TOWARDS_PAD = 0.845;
  const gangway = compose(translate(x * TOWARDS_PAD, FLOOR - 0.03, z * TOWARDS_PAD), rotate(0, 0.604, 0));
  pad.add(box(1.15, 0.05, 0.42, 0.01), 'graphite', gangway);
  const collar = filleted(
    [
      [0.36, -0.12],
      [0.46, -0.12],
      [0.46, 0.12],
      [0.36, 0.12],
    ],
    0.02,
  );
  pad.add(lathe(collar, { seg: 32, closed: true, support: 0 }), 'copper', translate(x, BOOM.y, z));
  const platform = TOP + 0.035;
  const rail = railing(
    [
      [x - 0.42, platform, z + 0.42],
      [x + 0.42, platform, z + 0.42],
      [x + 0.42, platform, z - 0.42],
    ],
    { h: 0.19, r: 0.007, pitch: 0.21 },
  );
  fine.add(rail, 'steel');
}

export function addBoom(boom: Assembly): void {
  const { length } = BOOM;
  boom.add(truss([0.4, 0.02, 0], [length - 0.25, 0.02, 0], { w: 0.24, h: 0.3, bays: 13, r: 0.017 }), 'steel');
  boom.add(box(0.5, 0.34, 0.4, 0.03), 'skin', translate(0.45, 0, 0));
  // the counterweight, and the head with its lamp
  boom.add(box(0.62, 0.3, 0.5, 0.04), 'graphite', translate(-0.62, 0, 0));
  boom.add(box(0.3, 0.2, 0.34, 0.03), 'ceramic', translate(length - 0.15, 0, 0));
  boom.add(box(0.14, 0.03, 0.14, 0.006), 'lamp', translate(length - 0.15, -0.11, 0));
  // the stay over it, and its post
  boom.add(rod([0.5, 0.3, 0], [length * 0.66, 0.16, 0], 0.012, 5), 'steel');
  boom.add(rod([0.35, 0.1, 0], [0.5, 0.42, 0], 0.03, 7), 'graphite');
  // three hoses that hang from it down to the coupling
  for (const [z, r] of [
    [-0.07, 0.024],
    [0, 0.03],
    [0.07, 0.02],
  ]) {
    const hose = pipe(
      [
        [0.7, -0.17, z],
        [1.5, -0.24, z],
        [2.4, -0.2, z],
        [length - 0.35, -0.17, z],
        [length - 0.14, -0.3, z],
        [length - 0.06, -0.52, z],
      ],
      { r, radial: 8, soft: true, step: 0.12 },
    );
    boom.add(hose, z ? 'black' : 'copper');
  }
  boom.add(box(0.14, 0.09, 0.26, 0.015), 'steel', translate(length - 0.05, -0.55, 0));
}
