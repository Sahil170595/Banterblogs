import * as THREE from 'three';
import {
  Machine,
  assemblies,
  compose,
  ease,
  flagsOf,
  lerp,
  rod,
  scale,
  span,
  translate,
  type BuildContext,
  type Parts,
  type PartGroup,
  type Rig,
} from '../kit';
import type { MachineMaterials } from '../materials/machineMaterials';
import { addBoard, addCans } from './chimeradroid/board';
import { LENSES, RODS, SCREEN, addBushing } from './chimeradroid/common';
import { addCarriage, addDock, addPillar } from './chimeradroid/dock';
import { addBattery, addCoil, addLensElement, addOptics } from './chimeradroid/inside';
import { addBack, addDisplay, addFrame, addGlass } from './chimeradroid/shell';
import { LAYER_NAMES, apart, carriageOffset, facingAt, isShut, layerAt, type Layer } from './chimeradroid/opening';
import { addSurfaces } from './chimeradroid/surfaces';
import { voiceScreen } from './chimeradroid/voiceScreen';

// Chimeradroid: a handset that comes apart on four guide rods. Glass, screen,
// chassis, shield, board, battery, cameras, charging coil, back. It comes shut on
// its dock, turns to the lens and opens; shut is also how it stands in the roll
// call.

/** Glass elements in each of the three cameras. */
const ELEMENTS = 4;

export function build({ detail }: BuildContext) {
  const groups = assemblies(
    'glass',
    'display',
    'frame',
    'board',
    'fineBoard',
    'shield',
    'battery',
    'optics',
    'lens',
    'coil',
    'back',
    'guide',
    'bushing',
    'carriage',
    'bench',
    'fineBench',
    'pillar',
  );
  addGlass(groups.glass);
  addDisplay(groups.display);
  addFrame(groups.frame);
  addBoard(groups.board, groups.fineBoard, detail);
  addCans(groups.shield, groups.board, detail);
  addBattery(groups.battery);
  addOptics(groups.optics);
  addLensElement(groups.lens);
  addCoil(groups.coil, detail);
  addBack(groups.back);
  groups.guide.add(rod([0, 0, 0], [0, 0, 1], 0.0125, 10), 'steel');
  addBushing(groups.bushing);
  addCarriage(groups.carriage);
  addDock(groups.bench, groups.fineBench, detail);
  addPillar(groups.pillar);
  return groups;
}

/** When the lens elements spread, as a share of the opening. */
const LENSES_SPREAD = 0.34;
/** Nobody can see these when it is shut, so they are not drawn. */
const INSIDE: readonly Layer[] = ['shield', 'board', 'battery', 'optics', 'coil'];
/** The layers that have bushings on the guide rods, and how far the rods run ahead of the outermost. */
const ON_RODS: readonly Layer[] = ['glass', 'display', 'frame', 'board', 'back'];
const RODS_LEAD = 0.16;
/** The picture of the screen lies this far over its carrier. */
const SCREEN_LIFT = 0.002;
/** The screen listens, and then shows what was said, between these actions. */
const ANSWERS = [0.29, 0.42] as const;
/** Radians it is turned in the roll call. */
const IN_LINE_UP = 0.1;

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  addSurfaces(materials);
  const machine = new Machine('chimeradroid', parts, materials);
  const pillar = machine.take('pillar');
  const body = new THREE.Group();
  machine.root.add(body);
  const bench = new THREE.Group();
  body.add(bench);
  machine.take('bench', { parent: bench });
  machine.take('fineBench', { parent: bench });
  const layers = Object.fromEntries(LAYER_NAMES.map((name) => [name, machine.take(name, { parent: body })])) as Record<
    Layer,
    PartGroup
  >;
  machine.take('fineBoard', { parent: layers.board });

  const screen = voiceScreen(SCREEN);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.width, SCREEN.height), materials.own(screen.material));
  face.position.z = SCREEN_LIFT;
  flagsOf(face).noOcclusion = true;
  layers.display.add(face);

  const carriages = machine.takeCopies('carriage', LAYER_NAMES.length, { parent: body, noOcclusion: true });
  const guides = machine.takeCopies('guide', RODS.length, { parent: body, noOcclusion: true });
  const bushings = machine.takeCopies('bushing', RODS.length * ON_RODS.length, { parent: body, noOcclusion: true });
  const elements = machine.takeCopies('lens', LENSES.length * ELEMENTS, { parent: layers.optics, noOcclusion: true });

  /** The rods come out ahead of the layers that ride on them. */
  const placeRods = (action: number) => {
    const lead = RODS_LEAD * Math.min(1, apart(action, 0) * 4);
    const back = layers.back.position.z - lead;
    const front = layers.glass.position.z + lead;
    RODS.forEach(([x, y], i) => {
      guides.setMatrixAt(i, compose(translate(x, y, back), scale(1, 1, front - back)));
      ON_RODS.forEach((name, j) => {
        bushings.setMatrixAt(j * RODS.length + i, translate(x, y, layers[name].position.z));
      });
    });
  };

  const update = (action: number, time: number) => {
    LAYER_NAMES.forEach((name, i) => {
      const z = layerAt(name, action);
      layers[name].position.z = z;
      carriages.setMatrixAt(i, translate(0, 0, z + carriageOffset(name)));
    });
    const shut = isShut(action);
    for (const name of INSIDE) layers[name].visible = !shut;
    guides.visible = bushings.visible = !shut;
    placeRods(action);
    const spread = apart(action, LENSES_SPREAD);
    LENSES.forEach(({ x, y, r }, i) => {
      for (let j = 0; j < ELEMENTS; j++) {
        const place = translate(x, y, -0.05 - j * lerp(0.022, 0.235, spread));
        elements.setMatrixAt(i * ELEMENTS + j, compose(place, scale(r * (0.82 - 0.07 * j))));
      }
    });
    // the roll call shows the handset alone: its dock would lie across its neighbours
    const docked = machine.place !== 'lineUp';
    pillar.visible = bench.visible = carriages.visible = docked;
    body.rotation.y = docked ? facingAt(action) : IN_LINE_UP;
    // in its act it wakes with the rest of the machine; among the others it shines however dark that is
    screen.on.value = docked ? materials.uniforms.kStage.value : 1;
    screen.time.value = time;
    screen.answer.value = span(action, ...ANSWERS, ease.linear);
    materials.light(1, 0.8 + 0.9 * span(action, 0.36, 0.6));
  };
  // its occlusion is worked out apart, with light between the layers
  return machine.finish({ bounds: 3.5, rest: 0.65, veil: true, update });
}
