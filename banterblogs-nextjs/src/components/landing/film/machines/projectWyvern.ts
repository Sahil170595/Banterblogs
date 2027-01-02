import * as THREE from 'three';
import { comeBy } from '../engine/onward';
import {
  Machine,
  TAU,
  assemblies,
  compose,
  ease,
  lerp,
  rotate,
  scale,
  span,
  translate,
  type BuildContext,
  type Easing,
  type Parts,
  type Rig,
} from '../kit';
import type { MachineMaterials } from '../materials/machineMaterials';
import { addAirframe } from './projectWyvern/airframe';
import { BLADES, BOOM, DUCT, DUST_REACH, FLOOR, LEGS, REACH, TOWER } from './projectWyvern/common';
import { dust } from './projectWyvern/dust';
import { flightAt, legsIn } from './projectWyvern/flight';
import { addArm, addBlades, addFoot, addHub, addLeg } from './projectWyvern/limbs';
import { addCrew, addPad } from './projectWyvern/pad';
import { rotorSmear } from './projectWyvern/rotorSmear';
import { addSurfaces } from './projectWyvern/surfaces';
import { addBoom, addTower } from './projectWyvern/tower';

// Project Wyvern: a heavy quad-rotor on its landing pad. The service boom
// swings clear, the arms fold out, the rotors spin up, the legs take off their
// load and it climbs. The nose points at +Z.

const { PI, max, min, sign, sin } = Math;

export function build({ detail }: BuildContext) {
  const groups = assemblies('body', 'fineBody', 'arm', 'hub', 'rotor', 'leg', 'foot', 'pad', 'fine', 'boom');
  addAirframe(groups.body, groups.fineBody);
  addArm(groups.arm, detail);
  addHub(groups.hub);
  addBlades(groups.rotor);
  addLeg(groups.leg);
  addFoot(groups.foot);
  addPad(groups.pad);
  addTower(groups.pad, groups.fine);
  addBoom(groups.boom);
  addCrew(groups.pad, groups.fine, detail);
  return groups;
}

/** The craft against the pad. */
const CRAFT_SCALE = 1.12;
/** From a leg's hard point to the deck with the leg pushed right in, and how far its foot comes out. */
const LEG_LENGTH = 0.84;
const LEG_STROKE = 0.17;
/** Height of the craft when its legs are pushed right in. */
const STANDING = FLOOR + CRAFT_SCALE * (LEG_LENGTH - LEGS[0][1]);
const CLIMB = 1.42;
/** Radians the nose is turned to the lens while it stands. */
const YAW = -0.55;

/** The arms: side and z of the hinge, bearing when folded out, and when folded away along the hull (radians). */
const ARMS = [
  { side: -1, z: 0.66, out: PI + 0.42, stowed: PI + 1.28, turns: 1 },
  { side: 1, z: 0.66, out: -0.42, stowed: -1.28, turns: -1 },
  { side: -1, z: -0.66, out: PI - 0.42, stowed: PI - 1.28, turns: -1 },
  { side: 1, z: -0.66, out: 0.42, stowed: 1.28, turns: 1 },
];
/** Share of the unfolding by which each arm starts after the one before, and the share one arm takes. */
const ARM_DELAY = 0.08;
const ARM_TAKES = 0.76;
/** Bearing of the boom over the craft, and swung clear. */
const BOOM_ON = -2.537;
const BOOM_OFF = -0.55;

/** When each thing happens, in the machine's action. */
const TIMES = {
  arms: [0.08, 0.28],
  boom: [0.15, 0.32],
  spin: [0.2, 0.39],
  unload: [0.28, 0.39],
  climb: [0.36, 0.55],
  dust: [0.23, 0.42],
  settle: [0.6, 0.74],
} as const;
/** The blades give way to their smear between these speeds. */
const BLADES_GO = [0.46, 0.56] as const;
/** Seconds to a turn at full speed, and the radians a rotor has turned by the time it gets there. */
const ROTOR_TURN = TAU / 34;
const RUN_UP = 60;
/** Radians a second of the slow drift in the air. */
const HOVER = 0.9;
const GRAINS = { high: 4000, low: 2000 };
/** Less than this cannot be seen. */
const LEAST_DUST = 0.004;

function during(action: number, what: keyof typeof TIMES, easing?: Easing): number {
  const [from, to] = TIMES[what];
  return span(action, from, to, easing);
}

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  addSurfaces(materials);
  const machine = new Machine('project-wyvern', parts, materials);
  machine.take('pad');
  machine.take('fine');
  const craft = new THREE.Group();
  machine.root.add(craft);
  craft.scale.setScalar(CRAFT_SCALE);
  machine.take('body', { parent: craft });
  machine.take('fineBody', { parent: craft });
  const arms = machine.takeCopies('arm', ARMS.length, { parent: craft });
  const hubs = machine.takeCopies('hub', ARMS.length, { parent: craft, noOcclusion: true });
  const rotors = machine.takeCopies('rotor', ARMS.length, { parent: craft, noOcclusion: true });
  const legs = machine.takeCopies('leg', LEGS.length, { parent: craft });
  const feet = machine.takeCopies('foot', LEGS.length, { parent: craft, noOcclusion: true });
  const boom = machine.take('boom');
  boom.position.set(TOWER.x, BOOM.y, TOWER.z);
  // the legs at the back are mirrored
  LEGS.forEach(([x, y, z], i) => legs.setMatrixAt(i, compose(translate(x, y, z), scale(1, 1, sign(z)))));

  const smear = rotorSmear(materials, ARMS.length, { blades: BLADES, inner: 0.11, outer: DUCT - 0.012 });
  const grains = materials.uniforms.kLite.value ? GRAINS.low : GRAINS.high;
  const sand = dust(materials, grains, { floor: FLOOR, reach: DUST_REACH });
  craft.add(smear.mesh);
  machine.root.add(sand.mesh);

  const turnRotors = (action: number, spin: number) => {
    // by the clock that never goes back: where the machines' does, they would slow down, stop and turn the other way
    const turnsSoFar = comeBy(ROTOR_TURN, materials.uniforms.kClock.value.toArray());
    const unfolding = during(action, 'arms', ease.linear);
    const bladeSize = max(1 - span(spin, ...BLADES_GO), 1e-3);
    ARMS.forEach(({ side, z, out, stowed, turns }, i) => {
      const unfolded = span(unfolding, i * ARM_DELAY, ARM_TAKES + i * ARM_DELAY, ease.inOut);
      const arm = compose(translate(side * 0.42, 0.1, z), rotate(0, lerp(stowed, out, unfolded), 0));
      const turned = turns * (spin * spin * RUN_UP + ((turnsSoFar * spin * TAU) % TAU)) + i;
      const hub = compose(arm, translate(REACH, 0, 0), rotate(0, turned, 0));
      arms.setMatrixAt(i, arm);
      hubs.setMatrixAt(i, hub);
      rotors.setMatrixAt(i, compose(hub, scale(bladeSize)));
      smear.mesh.setMatrixAt(i, compose(hub, translate(0, 0.058, 0)));
    });
    smear.mesh.instanceMatrix.needsUpdate = true;
    smear.spin.value = spin;
  };

  const fly = (action: number, time: number, climb: number) => {
    const beat = time * HOVER;
    const lift = CRAFT_SCALE * LEG_STROKE * during(action, 'unload', ease.sine) + CLIMB * climb;
    // the feet stay on the deck until the legs are out, then hang and sway a little
    const reach = min(LEG_STROKE, lift / CRAFT_SCALE) * (1 - legsIn(action)) + 0.02 * climb * sin(beat * 1.7);
    LEGS.forEach(([x, y, z], i) => feet.setMatrixAt(i, compose(translate(x, y - reach, z), scale(1, 1, sign(z)))));
    const sway = climb * (1 - 0.3 * climb);
    const { x, y, z, yaw, dip, roll } = flightAt(action);
    craft.position.set(
      0.06 * sin(beat * 0.7) * sway + x,
      STANDING + lift + 0.04 * sin(beat) * sway + y,
      0.1 * climb + z,
    );
    craft.rotation.set(
      0.07 * climb + 0.015 * sin(beat * 0.8) * sway + dip,
      lerp(YAW, 0, climb) + yaw,
      0.04 * sin(beat * 0.6) * sway + roll,
      'YXZ',
    );
  };

  const update = (action: number, time: number) => {
    const spin = during(action, 'spin');
    const climb = during(action, 'climb', ease.inOut);
    turnRotors(action, spin);
    fly(action, time, climb);
    boom.rotation.y = lerp(BOOM_ON, BOOM_OFF, during(action, 'boom', ease.inOut));
    sand.amount.value = during(action, 'dust') * (1 - 0.35 * climb) * (1 - during(action, 'settle'));
    sand.mesh.visible = sand.amount.value > LEAST_DUST;
    materials.light(0.55 + 0.55 * spin, 0.35 + 0.85 * spin);
  };
  // the rotors turn, the craft sways and the dust runs with time alone
  machine.moving = true;
  return machine.finish({ bounds: 5.2, rest: 1, veil: true, roams: true, update });
}
