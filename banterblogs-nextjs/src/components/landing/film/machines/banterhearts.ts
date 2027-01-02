import * as THREE from 'three';
import {
  Machine,
  assemblies,
  clamp01,
  compose,
  ease,
  flagsOf,
  landing,
  lerp,
  rotate,
  span,
  stand,
  translate,
  turnY,
  turnZ,
  type BuildContext,
  type Parts,
  type Rig,
  type RigExtras,
} from '../kit';
import { FURNACE_HALF_HEIGHT, pinLayout } from '../layouts';
import { addForgeSurfaces, type MachineMaterials } from '../materials/machineMaterials';
import { addCore, addLiner, addPin, furnaceMaterials } from './banterhearts/core';
import { addFrame } from './banterhearts/frame';
import { DOGS } from './banterhearts/measures';
import { addCatch, addDog, addSleeve } from './banterhearts/sleeve';

// Banterhearts: the furnace. A core with a pin for every thousand measurements,
// shut inside two armoured sleeves. Eight dogs let go, the sleeves crack apart
// along an interlocked joint and slide on the rams of four columns to their
// stops, and heat pushes the pins out from the waist up and down.

const { PI, abs, exp, max, sin, cos } = Math;

export function build({ detail, counts }: BuildContext) {
  const groups = assemblies('body', 'fine', 'core', 'liner', 'pin', 'tip', 'sleeve', 'catch', 'dog');
  addCore(groups.core, detail);
  const { rows, pitch } = pinLayout(counts.measurements);
  addLiner(groups.liner, rows, pitch, detail);
  addPin(groups.pin, groups.tip);
  addFrame(groups.body, groups.fine, detail);
  addSleeve(groups.sleeve);
  addCatch(groups.catch);
  addDog(groups.dog);
  return groups;
}

/** Parts that move by themselves: occlusion worked out once would stay behind. */
const LOOSE = { noOcclusion: true };

/** Gives a mesh a surface that glows by itself: it takes no part in the stage's light and shadow. */
function wearGlow(mesh: THREE.Mesh, material: THREE.Material): void {
  mesh.material = material;
  mesh.receiveShadow = mesh.castShadow = flagsOf(mesh).castsShadow = false;
}

/** -1 to 1, always the same for one pin: they are not all equally hot. */
const jitterOf = (row: number, column: number) => (sin(row * 127.1 + column * 311.7) * 43758.5) % 1;

interface PinHeat {
  /** the place in the act, a little early */
  progress: number;
  time: number;
  /** how far up and down from the waist the opening has come: the pins there come out first */
  sweep: number;
  /** the core's own heat as it is uncovered, 0 to 1 */
  glow: number;
}

/** How far from the axis the pins sit while the sleeves are shut, and how sharp the front is that drives them out. */
const PIN_REST = 0.82;
const FRONT = 3.2;
/** Radians a second of both waves of heat: together they come round in 6.98 s, and the phone's loop closes on that (scripts/film/loops.mjs). */
const SWELLS = 0.9;

function rigPins(machine: Machine, measurements: number) {
  const pins = pinLayout(measurements).pins.map(({ row, column, angle, y }) => ({
    matrix: stand([0, y, 0], [cos(angle), 0, sin(angle)]),
    angle,
    y,
    jitter: jitterOf(row, column),
  }));
  const shanks = machine.takeCopies('pin', pins.length, LOOSE).only;
  const tips = machine.takeCopies('tip', pins.length, LOOSE).only;
  const color = new THREE.Color();
  const heatUp = ({ progress, time, sweep, glow }: PinHeat) => {
    pins.forEach(({ matrix, angle, y, jitter }, i) => {
      const fromWaist = abs(y) / FURNACE_HALF_HEIGHT;
      const on = clamp01((sweep - fromWaist) * FRONT);
      const rise = on * on * (3 - 2 * on);
      const kick = exp(-(((sweep - fromWaist - 0.2) * 4.5) ** 2));
      // afterwards one long crest of heat winds round the core, with a little unrest on it
      const crest = 0.5 + 0.5 * sin(angle * 2 + y * 1.9 - time * SWELLS + progress * 5);
      const unrest = 0.5 + 0.5 * sin(angle * 7 - y * 3.3 + time * SWELLS + jitter * 2);
      const wave = clamp01(crest * 0.88 + unrest * 0.16) ** 1.7;
      const out = PIN_REST + rise * (0.03 + 0.42 * wave) + 0.08 * kick;
      matrix.elements[12] = cos(angle) * out;
      matrix.elements[14] = sin(angle) * out;
      shanks.setMatrixAt(i, matrix);
      tips.setMatrixAt(i, matrix);
      // white-hot by the core, cooling to a dull red as it comes out
      const cool = clamp01((out - 0.86) / 0.38);
      const heat = (0.1 + 0.4 * glow + rise * lerp(1.7, 1.0, cool) + 1.8 * kick) * (0.7 + 0.6 * abs(jitter));
      const white = 0.8 * rise * (1 - cool) + 0.6 * kick;
      tips.setColorAt(i, color.setRGB(heat, heat * (0.13 + 0.36 * white), heat * (0.015 + 0.19 * white * white)));
    });
    shanks.instanceMatrix.needsUpdate = tips.instanceMatrix.needsUpdate = true;
    if (tips.instanceColor) tips.instanceColor.needsUpdate = true;
  };
  return { shanks, heatUp };
}

/** How far each sleeve slides. */
const TRAVEL = 1.72;
/** Radians a dog swings to let go. */
const DOG_SWING = 1.15;

function rigSleeves(machine: Machine) {
  const sleeves = machine.takeCopies('sleeve', 2);
  const dogs = machine.takeCopies('dog', DOGS.length, LOOSE);
  const catches = machine.takeCopies('catch', DOGS.length, LOOSE);
  const over = rotate(PI);
  const part = (progress: number, gap: number) => {
    const y = gap * TRAVEL;
    sleeves.setMatrixAt(0, translate(0, y, 0));
    sleeves.setMatrixAt(1, compose(translate(0, -y, 0), over));
    DOGS.forEach((bearing, i) => {
      // they let go one after another, four and four
      const late = (i % 4) * 0.016;
      const free = span(progress, 0.05 + late, 0.12 + late);
      dogs.setMatrixAt(i, compose(turnY(bearing), translate(2.54, -y - 0.34, 0), turnZ(-DOG_SWING * free)));
      catches.setMatrixAt(i, compose(turnY(bearing), translate(0, y, 0)));
    });
  };
  return { catches, part };
}

/** The share of the travel by which the joint cracks open before the sleeves slide. */
const CRACK = 0.06;
/** The armour is already parting when the camera comes round to it: shut, it is a grey drum. */
const EARLY = 0.13;

export function rig(parts: Parts, materials: MachineMaterials, { counts }: RigExtras): Rig {
  const machine = new Machine('banterhearts', parts, addForgeSurfaces(materials));
  machine.take('body');
  machine.take('fine');
  const glowing = furnaceMaterials();
  wearGlow(machine.take('core', LOOSE).only, materials.own(glowing.core));
  const liner = machine.takeCopies('liner', 1, LOOSE);
  liner.setMatrixAt(0, translate(0, 0, 0));
  wearGlow(liner.only, materials.own(glowing.makeLiner()));
  const pins = rigPins(machine, counts.measurements);
  const sleeves = rigSleeves(machine);
  // made last, so drawn last: where a pin meets its tip or a seam, those show
  wearGlow(pins.shanks, materials.own(glowing.makePin()));
  let last = -1;

  const update = (action: number, time: number) => {
    // out of frame both before the camera is in the gateway's barrel and after it has moved on to the wheel: there it
    // would crowd the opening, or glow behind another caption
    if ((action <= 0 || action >= 1) && machine.place === 'act') {
      machine.root.visible = false;
      return;
    }
    // a few pixels wide in the line-up
    sleeves.catches.visible = machine.place !== 'lineUp';
    // the action runs from before the act to after it (acts/banterhearts.ts): this is the place in the act again
    const progress = action * 1.45 - 0.35 + EARLY;
    pins.heatUp({
      progress,
      time,
      sweep: lerp(-0.25, 1.35, span(progress, 0.24, 0.66, ease.linear)),
      glow: span(progress, 0.14, 0.4),
    });
    if (progress !== last) {
      last = progress;
      const crack = CRACK * span(progress, 0.17, 0.215);
      sleeves.part(progress, crack + (1 - CRACK) * landing(clamp01((progress - 0.235) / 0.36)));
    }
    // the seams of the dogs pulse until they have let go
    const warning = max(0, 1 - 2 * span(progress, 0.05, 0.3));
    materials.light(0.85, 0.3 + 0.9 * warning * (0.7 + 0.3 * sin(time * 3)));
    glowing.heat.value = 0.62 + 0.4 * span(progress, 0.2, 0.6) + 0.03 * sin(time * 2.3);
    glowing.time.value = time;
  };
  return machine.finish({ bounds: 5.4, rest: 1, update });
}
