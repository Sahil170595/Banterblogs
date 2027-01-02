import * as THREE from 'three';
import {
  Assembly,
  HALF_PI,
  Machine,
  TAU,
  assemblies,
  block,
  bolt,
  compose,
  ease,
  figure,
  flagsOf,
  inCoat,
  plate,
  rotate,
  roundRect,
  span,
  tessellate,
  translate,
  walkingLeg,
  type BuildContext,
  type Parts,
  type Rig,
  type RigExtras,
} from '../kit';
import { APPROACH_ROWS, PLATES_AROUND, atlasLayout, plateLayout, type Plate } from '../layouts';
import type { MachineMaterials } from '../materials/machineMaterials';
import type { PlateShape } from '../materials/plateLight';
import { PlateLights, type Place } from './archive/plateLights';
import { Walker, type Aisle, type Person } from './archive/walker';

// The archive: one plate for every report, in a tunnel that you fall into and
// that unrolls into a floor. build() makes one plate and the person who walks
// over them; rig() lays all of them out. Its frame runs back towards the viewer.
// The tunnel is longer than the archive: before its five rows there are others,
// the same plates once more. Those the lens flies through and leaves behind; the
// archive itself lies ahead of it all the way, and only ever comes nearer.
// As a floor it can be touched: a plate rises and lights up (engine/plates.ts).

const { PI, ceil, cos, floor, max, min, round, sin } = Math;

const WIDTH = 1.56;
const LENGTH = 3.1;
const THICKNESS = 0.24;
/** radius of the tunnel, the width of its wall that one plate takes, and the distance from one row to the next */
export const RADIUS = 3;
const ARC = (TAU * RADIUS) / PLATES_AROUND;
const ROW_PITCH = 3.34;
const FIRST_ROW_Z = -1.2;
/** Radians each plate is tipped towards the reader: in the tunnel, and as a floor. */
const TIPPED = { tunnel: 0.19, floor: -0.035 };
/** How much longer the lettering is once it lies flat, so that it reads from a low angle: there a plate is half as long as it is. */
const STRETCH = 0.8;
/** Share of the unrolling that one row takes. */
const ROW_UNROLLS = 0.72;
/** How far apart the rows are drawn while the camera falls in. */
const DRIFT = 0.35;
/** radians: each row is turned against the next, and creeps to and fro by so much, so fast */
const ROW_TWIST = 0.22;
/** Before the archive's own rows it begins again with every so many: turned far, two rows that open would cut through each other. */
const TWISTS = 3;
const CREEP = { by: 0.16, speed: 0.13 };
/** How far the rows before the archive's own sink. The lens is over them by then: they leave by the lower edge of the picture. */
const SINKS = 7;
/** Units down the tunnel over which its light comes up to a plate: from dark to as it is. */
const LIGHT_FRONT = 11;
/** and how much farther than the nearest row that glows one is that does so in full */
const EMBERS_FADE = 1.2;
/** Reflections: the ball the hall fits in, and its bearing, which is away from the hole. */
const HALL_RADIUS = 12;
/**
 * The warm pool on the floor is what the plates reflect. It wanders, by so many radians of that to the side and to and
 * fro, once in so many seconds each. At this moment it is where the still pictures have it.
 */
const WANDERS = { aside: { by: 0.17, every: 17 }, along: { by: 0.05, every: 11 }, from: 12 };

/**
 * Someone who walks from the nearest row into the archive and back, over so many rows, along one column of plates: how
 * tall, and the column until it is told another (keepTo). They are there from the start, far down the tunnel.
 */
const PERSON = { height: 0.7, rows: 4, column: 5 };

/**
 * A plate that is picked rises this far, and leans its far edge up by so many radians, towards the reader. It hardly
 * leans before it is nearly up: at the least turn its face loses the sheen of the disk.
 */
const RISE = 0.34;
const LEAN = 0.085;

const CORNER = 0.07;
/** The copper inlay lies between these two, inwards from the plate's edge. */
const INLAY = { outer: 0.06, inner: 0.1 };
/** The seams stand out just far enough to be two pixels wide: narrower, they come out dotted. */
const SIDE_SEAM = { width: 0.042, height: 0.03, length: LENGTH - 0.3, x: WIDTH / 2 + 0.017, y: -THICKNESS * 0.62 };
const END_SEAM = { width: WIDTH - 0.2, height: 0.03, length: 0.03, y: -0.012, z: LENGTH / 2 + 0.01 };
/** What a plate stands on. */
const STAND = { width: WIDTH - 0.3, height: 0.05, length: LENGTH - 0.5, y: -THICKNESS - 0.02 };

interface Part {
  width: number;
  height: number;
  length: number;
  /** its middle: there is one on either side where x or z is given */
  x?: number;
  y: number;
  z?: number;
}
/** The box round a part, or round both of a pair. */
const about = ({ width, height, length, x = 0, y, z = 0 }: Part) =>
  new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(0, y, 0),
    new THREE.Vector3(width + 2 * x, height, length + 2 * z),
  );
/** What a plate fills, for the pointer. */
const SOLIDS = [
  { width: WIDTH, height: THICKNESS, length: LENGTH, y: -THICKNESS / 2 },
  SIDE_SEAM,
  END_SEAM,
  STAND,
].map(about);
/** The light runs along the copper inlay. */
const LIGHT: PlateShape = {
  width: WIDTH,
  length: LENGTH,
  radius: CORNER,
  inset: (INLAY.outer + INLAY.inner) / 2,
  half: (INLAY.inner - INLAY.outer) / 2,
};

/** One plate lying in XZ, face up, long side along Z. */
function addPlate(assembly: Assembly): void {
  const faceUp = rotate(-HALF_PI);
  const slab = plate(roundRect(WIDTH, LENGTH, CORNER, { seg: 6, support: 0.02 }), {
    depth: THICKNESS,
    bevel: 0.022,
    bseg: 4,
  });
  assembly.add(tessellate(slab, 0.3), 'slab', compose(translate(0, -THICKNESS, 0), faceUp));
  const { outer, inner } = INLAY;
  const inlay = plate(roundRect(WIDTH - 2 * outer, LENGTH - 2 * outer, 0.045, { seg: 5 }), {
    depth: 0.012,
    bevel: 0,
    back: false,
    holes: [roundRect(WIDTH - 2 * inner, LENGTH - 2 * inner, 0.03, { seg: 5 })],
  });
  assembly.add(inlay, 'copper', faceUp);
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  assembly.addAll(
    bolt(0.022),
    'steel',
    corners.map(([x, z]) => compose(translate(x * (WIDTH / 2 - 0.12), 0, z * (LENGTH / 2 - 0.12)), faceUp)),
  );
  const bar = ({ width, height, length }: Part, b: number) => block(width, height, length, { b });
  assembly.add(bar(STAND, 0.01), 'black', translate(0, STAND.y, 0));
  for (const s of [-1, 1]) {
    assembly.add(bar(SIDE_SEAM, 0.006), 'seam', translate(s * SIDE_SEAM.x, SIDE_SEAM.y, 0));
    assembly.add(bar(END_SEAM, 0.006), 'seam', translate(0, END_SEAM.y, s * END_SEAM.z));
  }
  for (const z of [-1, 0, 1]) {
    assembly.add(block(WIDTH * 0.7, 0.08, 0.16, { b: 0.02 }), 'steel', translate(0, -THICKNESS - 0.06, z));
  }
}

export function build({ detail }: BuildContext) {
  const groups = assemblies('plate', 'figure', 'leg');
  addPlate(groups.plate);
  const cell = detail === 1 ? 0.02 : 0.03;
  groups.figure.add(figure(PERSON.height, cell, inCoat), 'black');
  groups.leg.add(figure(PERSON.height, cell, walkingLeg), 'black');
  return groups;
}

/** What the reader has done to the plates, by their number. */
export interface PlateStir {
  /** how far each has risen: 0 where it lies, 1 all the way up */
  rise: ArrayLike<number>;
  /** how brightly each is lit, 0 to 1; below 0 its lettering steps back */
  light: ArrayLike<number>;
  /** whether any of them is not as it always is */
  isAny: boolean;
}

/** The plates as solid things, for whoever wants to know which of them is where. All in the archive's frame. */
export interface PlateBodies {
  readonly count: number;
  /** what a plate is made of, in its own frame: its face up at 0, its long side along Z, its far edge at -Z */
  readonly solids: readonly THREE.Box3[];
  /** the corners of its face, from the far left one round to the near left one */
  readonly corners: readonly THREE.Vector3[];
  /** half the gap between two plates, across and along */
  readonly gap: readonly [across: number, along: number];
  /** how far plates are apart, counted in plates: to the right, and away from the reader */
  readonly places: readonly Place[];
  readonly person: Person;
  /** where a plate was in the last picture */
  matrixAt(index: number, out: THREE.Matrix4): THREE.Matrix4;
  /** how far above its resting place it was in the last picture */
  heightOf(index: number): number;
}

/** The flight down the tunnel: two places on its axis, in the archive's frame, which runs back towards the viewer. */
export interface TunnelRun {
  lens: number;
  /** how far down it its light has come: beyond that it is dark */
  light: number;
  /** how far the rows before the archive's own have sunk away from it, 0 to 1 */
  sunk: number;
  /** Before the light comes the seams glow by themselves, so strongly, and no row is there that is nearer to the lens than that. */
  embers: { power: number; beyond: number };
}

export interface ArchiveRig extends Rig {
  readonly plates: PlateBodies;
  /**
   * unroll: 0 a tunnel, 1 a floor; the sheet uncurls from the far end back towards the viewer.
   * drift: 0 to 1, how far the rows are drawn apart along the axis while falling in.
   * run: the rows before the archive's own are there, as far as the lens has not left them behind. Null: none is.
   * walkTime: the seconds by which the person walks, if they are others.
   */
  update(unroll: number, time: number, drift?: number, stir?: PlateStir, run?: TunnelRun | null, walkTime?: number): void;
  /** sheen: how much of the sky the plates reflect. glow: how strongly the lettering is lit. */
  look(sheen: number, glow: number): void;
  /** Where the person walks: the light is not in the same place for every camera. */
  keepTo(aisle: Aisle): void;
}

/** Every plate's lettering: a square lying just above it, with its cell of the atlas. */
function letteringMesh(materials: MachineMaterials, letters: THREE.Texture | null, count: number, copies: number) {
  const SIDE = 1.3;
  const ABOVE = 0.004;
  const atlas = atlasLayout(count);
  const square = new THREE.PlaneGeometry(SIDE, SIDE).rotateX(-HALF_PI).translate(0, ABOVE, 0);
  const cells = Array.from({ length: copies }, (_, i) => i % count).map((i) => [i % atlas.columns, floor(i / atlas.columns)]);
  square.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(cells.flat()), 2));
  const mesh = new THREE.InstancedMesh(square, materials.lettering(letters, atlas), copies);
  mesh.count = count;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  flagsOf(mesh).noOcclusion = true;
  return mesh;
}

export function rig(parts: Parts, materials: MachineMaterials, { counts, letters }: RigExtras): ArchiveRig {
  const { rows, stagger, plates } = plateLayout(counts.reports);
  // the archive's own, and after them the rows before those, the nearest to the lens last: that one is left behind first
  const all: readonly Plate[] = [
    ...plates,
    ...Array.from({ length: APPROACH_ROWS * PLATES_AROUND }, (_, i): Plate => ({
      row: -1 - floor(i / PLATES_AROUND),
      column: i % PLATES_AROUND,
    })),
  ];
  const machine = new Machine('archive', parts, materials);
  const slabs = machine.takeCopies('plate', all.length);
  for (const mesh of slabs.meshes) mesh.count = plates.length;
  const figured = machine.take('figure', { noOcclusion: true });
  const walker = new Walker(materials, figured, machine.takeCopies('leg', 2, { parent: figured, noOcclusion: true }), {
    height: PERSON.height,
    half: [WIDTH / 2, LENGTH / 2],
    pitch: ROW_PITCH,
  });
  const text = letteringMesh(materials, letters, plates.length, all.length);
  const [slab] = slabs.meshes;
  const places = plates.map(({ row, column }) => ({ across: column, along: row }));
  const lights = new PlateLights(materials, {
    shape: LIGHT,
    plates: slab,
    seams: slabs.mesh('seam'),
    lettering: text.geometry,
    places,
    pitch: [ARC, ROW_PITCH],
  });
  machine.root.add(lights.mesh, text, walker.root);
  const middle = new THREE.Vector3();
  const wander = (time: number, share: number) => {
    const { aside, along, from } = WANDERS;
    const sway = ({ by, every }: { by: number; every: number }) => share * by * sin((TAU * (time - from)) / every);
    // the hall faces the other way: turned by less, the plates mirror the empty side of the sky
    materials.place(PI + sway(aside), middle, HALL_RADIUS, sway(along));
  };
  materials.light(1, 0.5);
  // clean copper: weathering on so thin a line reads as dots
  const { kDirt, kRoughVar, kBrush, kBump } = materials.surface('copper').dials;
  for (const dial of [kDirt, kRoughVar, kBrush, kBump]) dial.value = 0;

  const matrix = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const tip = new THREE.Matrix4();
  const lettered = new THREE.Matrix4();
  const heights = new Float32Array(plates.length);
  const leans = new Float32Array(plates.length);
  const keepTo = ({ column, side }: Aisle) => {
    const path = Array.from({ length: PERSON.rows }, (_, row) => plates.findIndex((one) => one.row === row && one.column === column));
    walker.keepTo(path.filter((plate) => plate >= 0), side);
  };
  keepTo({ column: PERSON.column, side: 1 });
  const standsAt = (plate: number, out: THREE.Matrix4) => {
    slab.getMatrixAt(plate, out);
    // whoever is on a plate that leans stands straight
    if (leans[plate]) out.multiply(tip.makeRotationX(-leans[plate]));
  };
  const dark = new Float32Array(all.length);
  const update = (unroll: number, time: number, drift = 0, stir?: PlateStir, run: TunnelRun | null = null, walkTime = time) => {
    const pitch = ROW_PITCH * (1 + drift * DRIFT);
    // a row is behind the lens as soon as its far end is, and too near to glow in the black disc as soon as its near end is
    const last = run && (run.embers.beyond ? run.lens - run.embers.beyond - LENGTH / 2 : run.lens + LENGTH / 2);
    const ahead = last === null ? 0 : min(max(ceil((last - FIRST_ROW_Z) / pitch) - 1, 0), APPROACH_ROWS);
    const count = plates.length + ahead * PLATES_AROUND;
    for (let i = 0; i < count; i++) {
      const { row, column } = all[i];
      // the rows before the archive's own go with the first of those: the roof is open before the lens rises through it
      const late = (rows - 1 - max(row, 0)) * stagger;
      const flat = span(unroll, late, ROW_UNROLLS + late, ease.inOut);
      // the sheet is part of a cylinder whose radius grows without end
      const curvature = max((1 - flat) / RADIUS, 1e-5);
      const angle = curvature * ((column - (PLATES_AROUND - 1) / 2) * ARC);
      const own = ROW_TWIST * (row < 0 ? -row % TWISTS : row);
      const twist = (1 - flat) * (own + CREEP.by * sin(CREEP.speed * time)) * (row % 2 ? 1 : -1);
      const z = FIRST_ROW_Z - row * pitch;
      const sunk = run && row < 0 ? SINKS * run.sunk : 0;
      matrix.makeRotationZ(angle).setPosition(sin(angle) / curvature, -RADIUS + (1 - cos(angle)) / curvature - sunk, z);
      if (run) {
        const { power, beyond } = run.embers;
        const glows = power && power * span(run.lens - z - LENGTH / 2, beyond, max(beyond * EMBERS_FADE, 1e-3));
        dark[i] = 1 - max(span(z - run.light, 0, LIGHT_FRONT), glows);
      }
      if (flat < 0.999) matrix.premultiply(turn.makeRotationZ(twist));
      matrix.multiply(tip.makeRotationX(TIPPED.tunnel + (TIPPED.floor - TIPPED.tunnel) * flat));
      const risen = (i < plates.length && stir?.isAny && stir.rise[i]) || 0;
      const lean = LEAN * risen ** 3;
      if (i < plates.length) [heights[i], leans[i]] = [RISE * risen, lean];
      if (risen) matrix.multiply(turn.makeTranslation(0, RISE * risen, 0)).multiply(tip.makeRotationX(lean));
      slabs.setMatrixAt(i, matrix);
      // turned in its own plane by the plate's angle round the tunnel, so that every number stands upright
      let upright = angle + twist;
      upright -= TAU * round(upright / TAU);
      lettered
        .copy(matrix)
        .multiply(turn.makeRotationY(-upright))
        .multiply(tip.makeScale(1, 1, 1 + STRETCH * flat));
      text.setMatrixAt(i, lettered);
    }
    walker.update(walkTime, standsAt, pitch);
    wander(time, span(unroll, ROW_UNROLLS, 1));
    for (const mesh of slabs.meshes) mesh.count = count;
    text.count = count;
    lights.set(stir?.isAny ? stir.light : null, run && dark);
    text.instanceMatrix.needsUpdate = true;
  };
  const look = (sheen: number, glow: number) => {
    materials.reflect(sheen);
    text.material.envMapIntensity = sheen;
    text.material.emissiveIntensity = glow;
  };
  const [x, z] = [WIDTH / 2, LENGTH / 2];
  const bodies: PlateBodies = {
    count: plates.length,
    solids: SOLIDS,
    corners: [
      [-x, -z],
      [x, -z],
      [x, z],
      [-x, z],
    ].map(([across, along]) => new THREE.Vector3(across, 0, along)),
    gap: [(ARC - WIDTH) / 2, (ROW_PITCH - LENGTH) / 2],
    places,
    person: walker,
    matrixAt: (index, out) => {
      slab.getMatrixAt(index, out);
      return out;
    },
    heightOf: (index) => heights[index],
  };
  return Object.assign(machine.finish({ bounds: HALL_RADIUS, update }), { update, look, keepTo, plates: bodies });
}
