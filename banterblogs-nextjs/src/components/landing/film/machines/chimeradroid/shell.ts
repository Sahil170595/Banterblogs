import * as THREE from 'three';
import {
  Y_TO_Z,
  bolt,
  box,
  circle,
  compose,
  filleted,
  lathe,
  moveOutline,
  plate,
  rotate,
  roundRect,
  slab,
  sweep,
  translate,
  type Assembly,
  type Vec2,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';
import { CORNER, HEIGHT, LENSES, SCREEN, WIDTH, addBox, bodyOutline, ribbonSection } from './common';

// The outer layers: the glass, the screen's own frame, the chassis and the back.

const { PI, cos, sign, sin } = Math;
const SIDES = [-1, 1];
const FACING_BACK = rotate(0, PI);

/** How far the screen's black border lies over it: on the back of the glass, while the handset is shut. */
const BORDER_LIFT = 0.004;

/** A clear pane in a bright edge. Nothing on it is black: it slides across the lit screen, and a dark bar there reads as a fault. */
export function addGlass(glass: Assembly): void {
  glass.add(slab(bodyOutline(-0.02), 0.03, 0.011), 'pane');
  glass.add(slab(bodyOutline(-0.018), 0.012, 0.003, { holes: [bodyOutline(-0.046)] }), 'copper');
  // the speaker's slot, and the ring of the front camera
  glass.add(slab(roundRect(0.26, 0.022, 0.0105), 0.006, 0.002), 'steel', translate(0, 1.655, 0.028));
  const cameraRing = lathe(
    [
      [0.026, 0],
      [0.04, 0],
      [0.04, 0.008],
      [0.026, 0.004],
    ],
    { seg: 20, closed: true, support: 0, r: 0.001 },
  );
  glass.add(cameraRing, 'steel', compose(translate(0, 1.53, 0), Y_TO_Z));
}

/** The screen's carrier. The picture is a plane of its own in the rig. */
export function addDisplay(display: Assembly): void {
  const opening = roundRect(SCREEN.width, SCREEN.height, SCREEN.corner, { seg: 5 });
  display.add(
    slab(bodyOutline(-0.034), 0.006, 0.001, { holes: [opening] }),
    'glassy',
    translate(0, 0, BORDER_LIFT),
  );
  display.add(slab(bodyOutline(-0.16), 0.028, 0.006), 'black', translate(0, 0, -0.03));
  display.add(
    slab(bodyOutline(-0.153), 0.012, 0.003, { holes: [bodyOutline(-0.176)] }),
    'steel',
    translate(0, 0, -0.012),
  );
  addHeatSpreader(display);
  addDisplayRibbon(display);
}

/** What the lens sees of the screen as it passes behind it: a plate with ribs, and pads of copper between them. */
function addHeatSpreader(display: Assembly): void {
  const behind = -0.031;
  display.add(
    slab(roundRect(1.3, 2.9, 0.1), 0.006, 0.002),
    'graphite',
    compose(translate(0, 0.05, behind), FACING_BACK),
  );
  const RIBS = 9;
  const PITCH = 0.31;
  for (let i = 0; i < RIBS; i++) {
    const y = 0.05 + (i - (RIBS - 1) / 2) * PITCH;
    display.add(box(1.22, 0.022, 0.014, 0.004), 'steel', translate(0, y, behind - 0.012));
    if (i === RIBS - 1) continue;
    for (const s of SIDES) {
      const pad = slab(roundRect(0.52, 0.2, 0.03), 0.005, 0.002);
      display.add(
        pad,
        i % 3 === 1 ? 'copper' : 'black',
        compose(translate(s * 0.31, y + PITCH / 2, behind - 0.006), FACING_BACK),
      );
    }
  }
}

/** The ribbon that folds back under the lower edge, and its plug. */
function addDisplayRibbon(display: Assembly): void {
  const STEPS = 14;
  const BEND = 0.13;
  const path: THREE.Vector3[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS) * PI;
    path.push(new THREE.Vector3(0, -1.6 - BEND * sin(a), -0.02 - BEND + BEND * cos(a)));
  }
  path.push(new THREE.Vector3(0, -1.35, -0.28), new THREE.Vector3(0, -1.12, -0.24));
  display.add(sweep(ribbonSection(0.004, 0.24), path, { up: new THREE.Vector3(0, 0, 1) }), 'copper');
  display.add(box(0.4, 0.09, 0.03, 0.006), 'black', translate(0, -1.09, -0.245));
}

const FRAME_DEPTH = 0.2;

export function addFrame(frame: Assembly): void {
  const support = 0.02;
  const inside = roundRect(WIDTH - 0.15, HEIGHT - 0.15, CORNER - 0.07, { seg: 5 });
  const rail = plate(bodyOutline(0, { support }), {
    depth: FRAME_DEPTH,
    bevel: 0.034,
    bseg: 4,
    support,
    holes: [inside],
  });
  frame.add(rail, 'steel', translate(0, 0, -FRAME_DEPTH / 2));
  addMidplate(frame);
  addRailDetails(frame);
  addScrewPosts(frame);
}

/** The web across the chassis, open where battery, cameras and board sit, and its ribs. */
function addMidplate(frame: Assembly): void {
  const openings = [
    moveOutline(roundRect(1.12, 1.1, 0.07), 0.13, -0.44),
    moveOutline(roundRect(0.56, 0.62, 0.08), 0.42, 1.2),
    moveOutline(roundRect(0.6, 0.86, 0.06), -0.3, 0.72),
    moveOutline(roundRect(0.42, 0.5, 0.06), 0.44, 0.42),
    moveOutline(roundRect(0.9, 0.24, 0.06), 0.08, -1.3),
  ];
  frame.add(slab(bodyOutline(-0.12), 0.022, 0.005, { holes: openings }), 'graphite', translate(0, 0, -0.03));
  const ribs = [
    [0.13, 0.15, 1.2, 0.03],
    [0.13, -1.02, 1.2, 0.03],
    [-0.47, -0.44, 0.03, 1.14],
    [0.1, 1.16, 0.026, 0.76],
    [0.42, 0.86, 0.62, 0.026],
    [-0.3, 0.26, 0.66, 0.02],
  ];
  for (const [x, y, w, h] of ribs) addBox(frame, [x, y], [w, h, 0.052], 'graphite', -0.012, 0.006);
}

/** Antenna breaks, keys, and the socket and speaker holes in the lower edge. */
function addRailDetails(frame: Assembly): void {
  const through = FRAME_DEPTH + 0.004;
  const from = -FRAME_DEPTH / 2 - 0.002;
  for (const x of SIDES) {
    for (const y of [-1.34, 1.34]) {
      addBox(frame, [x * (WIDTH / 2 - 0.034), y], [0.074, 0.03, through], 'ceramic', from, 0.003);
      addBox(frame, [x * 0.4, sign(y) * (HEIGHT / 2 - 0.034)], [0.03, 0.074, through], 'ceramic', from, 0.003);
    }
  }
  const keys: [side: number, y: number, length: number, material: MaterialKey][] = [
    [1, 0.52, 0.34, 'copper'],
    [1, 0.98, 0.42, 'graphite'],
    [-1, 0.92, 0.2, 'graphite'],
  ];
  for (const [side, y, length, material] of keys) {
    const outward = rotate(0, (side * PI) / 2);
    const key = slab(roundRect(0.085, length, 0.042, { seg: 3 }), 0.03, 0.01);
    frame.add(key, material, compose(translate(side * (WIDTH / 2 - 0.012), y, 0), outward));
    const gap = slab(roundRect(0.105, length + 0.02, 0.05, { seg: 3 }), 0.004, 0.001);
    frame.add(gap, 'black', compose(translate(side * (WIDTH / 2 - 0.0005), y, 0), outward));
  }
  const downward = rotate(PI / 2);
  const socket = slab(roundRect(0.3, 0.1, 0.049, { seg: 3 }), 0.006, 0.002);
  frame.add(socket, 'black', compose(translate(0, -HEIGHT / 2 + 0.002, 0), downward));
  for (let i = 0; i < 6; i++) {
    for (const s of SIDES) {
      const hole = slab(circle(0.016, 10), 0.004, 0.001);
      frame.add(hole, 'black', compose(translate(s * (0.27 + i * 0.05), -HEIGHT / 2 + 0.001, 0), downward));
    }
  }
}

function addScrewPosts(frame: Assembly): void {
  const post = filleted(
    [
      [0, 0],
      [0.045, 0],
      [0.045, 0.05],
      [0, 0.05],
    ],
    0.006,
  );
  const places: readonly Vec2[] = [
    [-0.68, 0.2],
    [0.68, 0.86],
    [-0.68, -1.05],
    [0.68, -1.06],
    [0.04, 1.58],
    [-0.68, 1.0],
  ];
  for (const [x, y] of places) {
    frame.add(lathe(post, { seg: 16, support: 0 }), 'steel', compose(translate(x, y, -0.02), Y_TO_Z));
    frame.add(bolt(0.026), 'graphite', translate(x, y, 0.03));
  }
}

export function addBack(back: Assembly): void {
  const support = 0.014;
  const cover = plate(bodyOutline(-0.01, { support }), {
    depth: 0.036,
    bevel: 0.012,
    bseg: 3,
    support,
    backBevel: 0.02,
  });
  back.add(cover, 'ceramic', translate(0, 0, -0.04));
  back.add(slab(bodyOutline(-0.16), 0.044, 0.01, { holes: [bodyOutline(-0.22)] }), 'ceramic', translate(0, 0, -0.006));
  back.add(slab(roundRect(1.2, 0.5, 0.06), 0.004, 0.001), 'graphite', translate(0, -1.24, -0.004));
  for (const s of SIDES) back.add(box(0.03, 1.5, 0.014, 0.004), 'ceramic', translate(s * 0.68, -0.34, 0));
  addCameraInside(back);
  addCameraOutside(back);
}

/** The three lenses from the inside: dark domed glass in a metal ring. */
function addCameraInside(back: Assembly): void {
  const holes = LENSES.map(({ x, y, r }) => circle(r * 1.02, 26, x - 0.42, y - 1.2));
  back.add(slab(roundRect(0.7, 0.78, 0.09), 0.006, 0.002, { holes }), 'graphite', translate(0.42, 1.2, -0.004));
  for (const { x, y, r } of LENSES) {
    const place = compose(translate(x, y, -0.004), rotate(PI / 2));
    const ring = filleted(
      [
        [r * 0.84, 0],
        [r * 1.02, 0],
        [r * 1.02, 0.016],
        [r * 0.84, 0.01],
      ],
      0.003,
    );
    back.add(lathe(ring, { seg: 40, closed: true, support: 0 }), 'steel', place);
    const dome = filleted(
      [
        [0, 0.002],
        [r * 0.85, 0.002],
        [r * 0.85, 0.008],
        [r * 0.5, 0.024],
        [0, 0.03],
      ],
      0.004,
    );
    back.add(lathe(dome, { seg: 32, support: 0 }), 'glassy', place);
  }
}

/** The raised island the lenses look out of, and the flash beside them. */
function addCameraOutside(back: Assembly): void {
  const island = slab(roundRect(0.74, 0.82, 0.13, { seg: 4 }), 0.05, 0.016);
  back.add(island, 'graphite', compose(translate(0.42, 1.2, -0.04), FACING_BACK));
  for (const { x, y, r } of LENSES) {
    const place = compose(translate(x, y, -0.088), rotate(-PI / 2));
    const ring = filleted(
      [
        [r * 0.86, 0],
        [r * 1.06, 0],
        [r * 1.06, 0.03],
        [r * 0.98, 0.04],
        [r * 0.86, 0.03],
      ],
      0.004,
    );
    back.add(lathe(ring, { seg: 40, closed: true, support: 0 }), 'steel', place);
    const glass = lathe(
      [
        [0, 0.0],
        [r * 0.87, 0.0],
        [r * 0.87, 0.02],
        [0, 0.028],
      ],
      { seg: 28, support: 0, r: 0.004 },
    );
    back.add(glass, 'glassy', place);
  }
  back.add(slab(circle(0.036, 18), 0.006, 0.002), 'lamp', compose(translate(0.68, 1.02, -0.09), FACING_BACK));
}
