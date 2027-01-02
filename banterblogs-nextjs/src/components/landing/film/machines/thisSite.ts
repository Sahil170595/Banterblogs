import * as THREE from 'three';
import {
  Assembly,
  Machine,
  TAU,
  arcPoints,
  around,
  assemblies,
  band,
  box,
  compose,
  ease,
  filleted,
  grid,
  lathe,
  lerp,
  plate,
  railing,
  rod,
  rotate,
  roundRect,
  slab,
  span,
  stand,
  stud,
  translate,
  turnY,
  type BuildContext,
  type Parts,
  type Rig,
  type RigExtras,
} from '../kit';
import { PLATES_AROUND, TOWER_ROWS, towerLayout } from '../layouts';
import type { MachineMaterials } from '../materials/machineMaterials';
import { reliefOf } from '../materials/metal';

// This site: a tower of plates, one for every report, round a lit core. It is
// the outside of the archive that the film falls into (archive.ts), and it is
// seen in the roll call.

const { PI, cos, floor, max, sin } = Math;

/** Distance from the axis to the plates, and the size of one, when there are TOWER_ROWS rows. */
const RADIUS = 1.06;
const ROW_PITCH = 0.92;
const PLATE_WIDTH = ((TAU * RADIUS) / PLATES_AROUND) * 0.86;
const PLATE_HEIGHT = 0.84;
const HALF_HEIGHT = (TOWER_ROWS * ROW_PITCH) / 2;
const SIDES = [-1, 1];

/** One plate, standing, face to +Z, hung on two arms from the core. */
function addPlate(assembly: Assembly, fine: Assembly, height: number): void {
  const width = PLATE_WIDTH;
  const face = roundRect(width, height, 0.045, { seg: 3, support: 0.012 });
  assembly.add(plate(face, { depth: 0.075, bevel: 0.018, bseg: 2, support: 0.012 }), 'slab', translate(0, 0, -0.075));
  const inside = roundRect(width - 0.09, height - 0.09, 0.02);
  assembly.add(slab(roundRect(width - 0.05, height - 0.05, 0.03), 0.01, 0.003, { holes: [inside] }), 'copper');
  assembly.add(box(width * 0.7, 0.02, 0.05, 0.004), 'seam', translate(0, -height / 2 - 0.008, -0.04));
  for (const s of SIDES) {
    assembly.add(box(0.018, height * 0.82, 0.05, 0.004), 'seam', translate(s * (width / 2 + 0.006), 0, -0.045));
  }
  for (const y of [-0.24, 0.24]) assembly.add(box(0.07, 0.05, 0.34, 0.01), 'steel', translate(0, y, -0.24));
  const page = [0, 1].map((j) =>
    [0, 1].map((i) => ({
      p: [(i - 0.5) * (width - 0.1), (j - 0.5) * (height - 0.1), 0.004] as const,
      n: [0, 0, 1] as const,
      uv: [i * 0.66 - 0.5, j - 0.5] as const,
    })),
  );
  assembly.add(grid(page), 'leaf');
  for (const s of SIDES) {
    for (const y of SIDES) {
      fine.add(stud(0.014), 'steel', translate(s * (width / 2 - 0.035), y * (height / 2 - 0.035), 0.008));
    }
  }
}

/** A copper stem, eleven lit bars, and a floor between every two rows. */
function addCore(assembly: Assembly, rows: number, pitch: number): void {
  const BARS_AT = 0.44;
  assembly.add(rod([0, -HALF_HEIGHT - 0.3, 0], [0, HALF_HEIGHT + 0.3, 0], 0.2, 20), 'copper');
  around(PLATES_AROUND, (a) => {
    const [x, z] = [BARS_AT * cos(a), BARS_AT * sin(a)];
    assembly.add(rod([x, -HALF_HEIGHT, z], [x, HALF_HEIGHT, z], 0.035, 6), 'seam');
  });
  const section = filleted(
    [
      [0.2, -0.03],
      [0.8, -0.03],
      [0.86, -0.012],
      [0.86, 0.012],
      [0.8, 0.03],
      [0.2, 0.03],
    ],
    0.006,
  );
  for (let i = 0; i <= rows; i++) {
    const level = translate(0, -HALF_HEIGHT + i * pitch, 0);
    assembly.add(lathe(section, { seg: 33, closed: true, support: 0 }), 'dark', level);
    assembly.add(band(0.86, 0.02, 0.03, { seg: 33 }), 'copper', level);
  }
}

/** The cap at either end; the upper one (s = 1) carries the taller mast and its light. */
function addCap(assembly: Assembly, fine: Assembly, s: number): void {
  const upper = s > 0;
  const base = compose(translate(0, s * (HALF_HEIGHT + 0.05), 0), rotate(upper ? 0 : PI));
  const dome = filleted(
    [
      [0, 0],
      [1.08, 0],
      [1.2, 0.08],
      [1.2, 0.24],
      [1.0, 0.34],
      [1.0, 0.46],
      [0.66, 0.64],
      [0.42, 0.72],
      [0.42, 1.0],
      [0, 1.0],
    ],
    0.018,
  );
  const rim = compose(base, translate(0, 0.16, 0));
  assembly.add(lathe(dome, { seg: 55 }), 'dark', base);
  assembly.add(band(1.18, 0.05, 0.08), 'copper', rim);
  assembly.add(band(1.215, 0.014, 0.03), 'lamp', rim);
  around(PLATES_AROUND, (a) => {
    assembly.add(box(0.3, 0.2, 0.26, 0.025), 'slab', compose(base, turnY(a), translate(0.86, 0.42, 0)));
    fine.add(stud(0.026), 'steel', compose(base, turnY(a + 0.28), stand([1.09, 0.29, 0], [0.3, 1, 0])));
  });
  around(3, (a) => {
    const top = upper ? 1.7 : 1.25;
    const stay = rod([0.26 * cos(a), 0.98, 0.26 * sin(a)], [0.08 * cos(a), top, 0.08 * sin(a)], 0.018, 5, 0.006);
    assembly.add(stay, 'steel', base);
  });
  assembly.add(rod([0, 0.98, 0], [0, upper ? 2.15 : 1.3, 0], 0.03, 6, 0.006), 'steel', base);
  if (upper) assembly.add(box(0.05, 0.05, 0.05), 'seam', compose(base, translate(0, 2.16, 0)));
  fine.add(railing(arcPoints(1.13, 0, TAU, 22, 0.24), { h: 0.12, r: 0.006, pitch: 0.2 }), 'steel', base);
}

export function build({ counts }: BuildContext) {
  const { rows, squeeze } = towerLayout(counts.reports);
  const groups = assemblies('slab', 'fineSlab', 'body', 'fine');
  addPlate(groups.slab, groups.fineSlab, PLATE_HEIGHT * squeeze);
  addCore(groups.body, rows, ROW_PITCH * squeeze);
  for (const s of SIDES) addCap(groups.body, groups.fine, s);
  return groups;
}

export function rig(parts: Parts, materials: MachineMaterials, { counts }: RigExtras): Rig {
  materials.addSurface('leaf', {
    color: 0x93846f,
    metalness: 0.35,
    roughness: 0.46,
    wear: 0.4,
    wearColor: 0xd9b48c,
    dirt: 0.5,
    dirtColor: 0x1a130e,
    relief: reliefOf(materials.surface('page')),
    reliefStrength: 1.2,
    panel: 0.8,
    scale: 1,
  });
  const { rows, squeeze } = towerLayout(counts.reports);
  const middle = (rows - 1) / 2;
  const pitch = ROW_PITCH * squeeze;
  const machine = new Machine('this-site', parts, materials);
  const slabs = machine.takeCopies('slab', counts.reports);
  const fine = machine.takeCopies('fineSlab', counts.reports);
  const seam = slabs.mesh('seam');
  const color = new THREE.Color();
  machine.take('body');
  machine.take('fine');
  machine.moving = true;

  const update = (action: number, time: number) => {
    const open = span(action, 0, 1, ease.inOut);
    for (let i = 0; i < counts.reports; i++) {
      // rows turn against each other; a plate at a time slides out, as if someone were reading it
      const row = floor(i / PLATES_AROUND);
      const read = max(0, sin(time * 0.55 - i * 2.399)) ** 24;
      const creep = (row % 2 ? 1 : -1) * 0.05 * time * open;
      const angle = ((i % PLATES_AROUND) / PLATES_AROUND) * TAU + (row - middle) * 0.115 + creep;
      const out = lerp(RADIUS * 0.92, RADIUS + 0.03, open) + 0.1 * read * open;
      const matrix = compose(rotate(0, angle, 0), translate(0, (row - middle) * pitch, out));
      slabs.setMatrixAt(i, matrix);
      fine.setMatrixAt(i, matrix);
      const wave = (0.5 + 0.5 * sin(time * 0.9 - row * 1.1)) ** 4;
      seam.setColorAt(i, color.setScalar(0.62 + 0.9 * read + 0.22 * wave));
    }
    if (seam.instanceColor) seam.instanceColor.needsUpdate = true;
    materials.light(1, 1);
  };
  return machine.finish({ bounds: 4.6, rest: 0.92, update });
}
