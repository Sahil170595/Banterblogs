import {
  Y_TO_Z,
  bolt,
  box,
  circle,
  compose,
  filleted,
  lathe,
  outline,
  plate,
  rng,
  rotate,
  roundRect,
  slab,
  translate,
  washer,
  type Assembly,
  type Detail,
  type Outline,
  type Vec2,
} from '../../kit';
import { CANS, addBox, addPost, type Area } from './common';

// The circuit board: an L with the processor, the lower board with speaker,
// socket and motor, plugs, a crowd of passives, and the shielding cans.

const { PI, floor, round } = Math;
const SIDES = [-1, 1];

/** Thickness of the board: everything on it stands on this z. */
const TOP = 0.022;
const [PROCESSOR] = CANS;

const EDGE: readonly Vec2[] = [
  [-0.73, -1.58],
  [0.73, -1.58],
  [0.73, -1.07],
  [-0.5, -1.07],
  [-0.5, 0.17],
  [0.73, 0.17],
  [0.73, 0.83],
  [0.1, 0.83],
  [0.1, 1.58],
  [-0.73, 1.58],
];

export function addBoard(board: Assembly, fine: Assembly, detail: Detail): void {
  // its uv stays where it was made, because the relief map of tracks is drawn to its measure
  board.add(slab(outline(EDGE, { r: 0.06, seg: 3 }), TOP, 0.003), 'circuit', undefined, { uv: null });
  for (const { x, y, w, h } of CANS) {
    // the fences the cans clip on to
    for (const s of SIDES) {
      addBox(board, [x, y + (s * h) / 2], [w + 0.012, 0.012, 0.05], 'steel', TOP, 0.002);
      addBox(board, [x + (s * w) / 2, y], [0.012, h, 0.05], 'steel', TOP, 0.002);
    }
  }
  addProcessor(board);
  addLowerBoard(board);
  addPlugs(board, fine, detail);
  addScrews(board);
  addPassives(fine, detail);
  addCoils(fine);
}

/** Carrier, package and polished lid with a glowing gap round it, and three chips beside it. */
function addProcessor(board: Assembly): void {
  const { x, y } = PROCESSOR;
  const support = 0.006;
  addBox(board, [x, y], [0.5, 0.5, 0.018], 'black', TOP, 0.003);
  addBox(board, [x, y], [0.39, 0.39, 0.012], 'seam', TOP + 0.018, 0.002);
  const packaging = plate(roundRect(0.4, 0.4, 0.018, { support }), { depth: 0.034, bevel: 0.008, bseg: 3, support });
  board.add(packaging, 'graphite', translate(x, y, TOP + 0.024));
  const lid = plate(roundRect(0.29, 0.29, 0.03, { support }), { depth: 0.016, bevel: 0.006, bseg: 3, support });
  board.add(lid, 'steel', translate(x, y, TOP + 0.056));
  board.add(slab(circle(0.011, 12), 0.004, 0.001), 'black', translate(-0.355, 0.635, TOP + 0.0715));
  addBox(board, [0.38, 0.6], [0.2, 0.2, 0.05], 'graphite', TOP);
  addBox(board, [0.56, 0.62], [0.1, 0.18, 0.05], 'black', TOP);
  addBox(board, [0.42, 0.38], [0.28, 0.12, 0.05], 'black', TOP);
}

/** Speaker, socket, and the motor that makes it buzz. */
function addLowerBoard(board: Assembly): void {
  board.add(slab(roundRect(0.52, 0.3, 0.06), 0.1, 0.014), 'black', translate(-0.38, -1.32, TOP));
  board.add(slab(roundRect(0.4, 0.06, 0.02), 0.006, 0.002), 'copper', translate(-0.38, -1.32, TOP + 0.1));
  board.add(slab(roundRect(0.28, 0.2, 0.03), 0.09, 0.02), 'steel', translate(0.05, -1.46, TOP));
  const motor = filleted(
    [
      [0, 0],
      [0.15, 0],
      [0.15, 0.075],
      [0.1, 0.09],
      [0, 0.09],
    ],
    0.01,
  );
  board.add(lathe(motor, { seg: 36, support: 0 }), 'steel', compose(translate(0.5, -1.32, TOP), rotate(PI / 2)));
  const motorRing = lathe(
    [
      [0.03, 0],
      [0.06, 0],
      [0.06, 0.012],
      [0.03, 0.012],
    ],
    { seg: 20, closed: true, support: 0, r: 0.002 },
  );
  board.add(motorRing, 'copper', compose(translate(0.5, -1.32, TOP + 0.088), Y_TO_Z));
}

/** Board-to-board plugs with two rows of gold fingers. */
function addPlugs(board: Assembly, fine: Assembly, detail: Detail): void {
  const pitch = detail === 1 ? 0.022 : 0.044;
  const plugs = [
    [-0.615, -0.2, 0.09, 0.4],
    [-0.615, -0.74, 0.09, 0.32],
    [-0.02, 0.215, 0.36, 0.07],
    [0.1, -1.18, 0.4, 0.08],
  ];
  for (const [x, y, w, h] of plugs) {
    addBox(board, [x, y], [w, h, 0.032], 'black', TOP, 0.005);
    const upright = h > w;
    const length = (upright ? h : w) - 0.05;
    const count = floor(length / pitch);
    for (let i = 0; i < count; i++) {
      for (const s of SIDES) {
        const along = -length / 2 + ((i + 0.5) * length) / count;
        const place: Vec2 = [x + (upright ? s * 0.03 : along), y + (upright ? along : s * 0.022)];
        addBox(fine, place, [upright ? 0.026 : 0.01, upright ? 0.01 : 0.026, 0.006], 'copper', TOP + 0.031, 0.002);
      }
    }
  }
}

function addScrews(board: Assembly): void {
  const places: readonly Vec2[] = [
    [-0.66, 0.1],
    [0.66, 0.24],
    [-0.66, -1.12],
    [0.66, -1.14],
    [-0.02, 1.5],
    [-0.66, 0.92],
  ];
  for (const [x, y] of places) {
    board.add(washer(0.052, 0.006), 'copper', translate(x, y, TOP));
    board.add(bolt(0.032), 'steel', translate(x, y, TOP + 0.006));
  }
}

/** Where the board is free, from the lower left corner: [x, y, w, h]. */
const FREE = [
  [-0.7, 0.86, 0.12, 0.1],
  [0.12, 0.2, 0.08, 0.6],
  [0.67, 0.3, 0.05, 0.5],
  [-0.71, 0.24, 0.09, 0.6],
  [-0.03, 0.96, 0.11, 0.5],
  [-0.56, 0.9, 0.6, 0.05],
  [-0.7, -1.02, 0.17, 0.06],
  [0.24, -1.2, 0.1, 0.07],
  [-0.12, -1.24, 0.12, 0.12],
  [0.22, -1.52, 0.12, 0.3],
  [-0.7, 1.52, 0.6, 0.03],
  [-0.52, 0.27, 0.56, 0.05],
  [-0.52, 0.735, 0.56, 0.05],
  [0.26, 0.3, 0.05, 0.42],
  [-0.62, 1.22, 0.5, 0.03],
];

/** Passives: a coloured body and a bright cap at each end, scattered on a grid. */
function addPassives(fine: Assembly, detail: Detail): void {
  const PER_AREA = detail === 1 ? 420 : 170;
  const GRID = 0.046;
  // every draw is part of the look: their order must not change
  const random = rng(5);
  for (const [x, y, w, h] of FREE) {
    const count = floor(PER_AREA * w * h) + 2;
    for (let i = 0; i < count; i++) {
      const upright = random() < 0.5;
      const length = random.pick([0.026, 0.034, 0.042]);
      const thick = length * 0.55;
      const px = x + round((random() * w) / GRID) * GRID;
      const py = y + round((random() * h) / GRID) * GRID;
      const kind = random() < 0.55 ? 'chip' : 'black';
      const body = box(upright ? thick : length * 0.6, upright ? length * 0.6 : thick, thick, 0.003);
      fine.add(body, kind, translate(px, py, TOP + thick / 2));
      const caps = box(upright ? thick * 0.94 : length, upright ? length : thick * 0.94, thick * 0.9, 0.003);
      fine.add(caps, 'steel', translate(px, py, TOP + thick * 0.45));
    }
  }
}

/** Square coils with a copper dot. */
function addCoils(fine: Assembly): void {
  const coils = [
    [-0.06, 0.7, 0.07],
    [-0.06, 0.34, 0.07],
    [-0.5, 0.68, 0.06],
    [-0.5, 0.36, 0.06],
    [0.6, 0.42, 0.07],
    [-0.1, 1.24, 0.06],
  ];
  for (const [x, y, width] of coils) {
    fine.add(slab(roundRect(width, width, 0.012), 0.05, 0.008), 'graphite', translate(x, y, TOP));
    fine.add(slab(circle(width * 0.3, 14), 0.004, 0.001), 'copper', translate(x, y, TOP + 0.049));
  }
}

/** Two of the three cans: the processor's lifts off with the shield, one stays clipped to the board, the third part is left open. */
export function addCans(shield: Assembly, board: Assembly, detail: Detail): void {
  const [processor, radio] = CANS;
  addCan(shield, processor, 0, [roundRect(0.4, 0.4, 0.03)]);
  const thermalPad = slab(roundRect(0.62, 0.5, 0.02), 0.004, 0.001, { holes: [roundRect(0.42, 0.42, 0.03)] });
  shield.add(thermalPad, 'copper', translate(processor.x, processor.y, 0.066));

  addPost(shield, processor.x, processor.y - processor.h / 2, 0.035);

  const raised = 0.018;
  addCan(board, radio, raised, vents(radio, detail));
  const label = slab(roundRect(radio.w * 0.7, radio.h * 0.3, 0.02), 0.005, 0.002);
  board.add(label, 'steel', translate(radio.x, radio.y - radio.h * 0.18, 0.066 + raised));
}

function addCan(assembly: Assembly, { x, y, w, h }: Area, z: number, holes: readonly Outline[]): void {
  const lid = slab(roundRect(w + 0.02, h + 0.02, 0.024), 0.012, 0.004, { holes });
  assembly.add(lid, 'steel', translate(x, y, 0.055 + z));
  for (const s of SIDES) {
    addBox(assembly, [x, y + s * (h / 2 + 0.008)], [w * 0.94, 0.006, 0.046], 'steel', 0.012 + z, 0.002);
    addBox(assembly, [x + s * (w / 2 + 0.008), y], [0.006, h * 0.94, 0.046], 'steel', 0.012 + z, 0.002);
  }
}

function vents({ w, h }: Area, detail: Detail): Outline[] {
  const holes: Outline[] = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 2; j++) {
      holes.push(circle(0.013, detail === 1 ? 10 : 8, -w * 0.28 + i * w * 0.14, h * 0.26 - j * 0.05));
    }
  }
  return holes;
}
