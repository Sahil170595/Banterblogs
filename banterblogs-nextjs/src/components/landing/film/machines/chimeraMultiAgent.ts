import * as THREE from 'three';
import {
  HALF_PI,
  Machine,
  TAU,
  addRam,
  aimRam,
  assemblies,
  clamp01,
  compose,
  ease,
  flagsOf,
  landing,
  lerp,
  rotate,
  span,
  translate,
  turnY,
  turnZ,
  type BuildContext,
  type Parts,
  type Rig,
} from '../kit';
import { addForgeSurfaces, type MachineMaterials } from '../materials/machineMaterials';
import {
  addCollar,
  addHook,
  addInnerStage,
  addOuterStage,
  addRunningLight,
  atJoint,
} from './chimeraMultiAgent/docking';
import { DOCKED, LATE, WHEEL_TIME, burn, onItsWay, wheelOffset, type Flight } from './chimeraMultiAgent/flight';
import { addHub } from './chimeraMultiAgent/hub';
import {
  ARM_RAM,
  FLANGE,
  HINGE,
  HOOKS,
  HULL,
  HULL_LIGHTS,
  MODULES,
  THRUSTERS,
  TUNNEL_LIGHTS,
  TUNNEL_REACH,
  WHEEL,
} from './chimeraMultiAgent/measures';
import { addDishOutfit, addMastOutfit, addModule, addTankOutfit } from './chimeraMultiAgent/module';
import { createWake } from './chimeraforge/probeLight';

// Chimera Multi-Agent: the wheel. Five modules stand folded round an open hub
// like a closed flower, and swing out on their arms. The sixth is late: it flies
// in from far off and drops into the gap (flight.ts). There is one for each
// agent. Then each pushes a docking tunnel towards its neighbour on both sides,
// hooks close over every joint, and light runs round the finished ring.

const { PI, exp, floor, sign, sin } = Math;

export function build({ detail }: BuildContext) {
  const groups = assemblies(
    'module',
    'fineModule',
    'fitDish',
    'fitTank',
    'fitMast',
    'stageA',
    'stageB',
    'hook',
    'collar',
    'run',
    'ramCyl',
    'ramRod',
    'hub',
  );
  addModule(groups.module, groups.fineModule);
  addDishOutfit(groups.fitDish);
  addTankOutfit(groups.fitTank);
  addMastOutfit(groups.fitMast);
  addOuterStage(groups.stageA);
  addInnerStage(groups.stageB, detail);
  addHook(groups.hook);
  addCollar(groups.collar);
  addRunningLight(groups.run);
  addRam(groups.ramCyl, groups.ramRod, { r: 0.055, length: 0.62, stroke: 0.7 });
  addHub(groups.hub, detail);
  return groups;
}

/** The outfits, in turn round the ring: with three of them, opposite modules match. */
const OUTFITS = ['fitDish', 'fitTank', 'fitMast'];
/** x of a module's running lights: along its hull, then in pairs along the tunnels at both ends. */
const LIGHTS = [...HULL_LIGHTS, ...TUNNEL_LIGHTS.flatMap((x) => [x, -x])];
/** Radians a hook swings to close. */
const HOOK_SWING = 1.35;

interface ModulePose {
  open: number;
  push: number;
  shut: number;
  away?: Flight | null;
}

/** Folds the modules out, joins them, and returns the groups that are too small for the line-up. */
function rigModules(machine: Machine, wheel: THREE.Object3D) {
  const held = { parent: wheel };
  const loose = { parent: wheel, noOcclusion: true };
  machine.take('hub', held);
  const modules = machine.takeCopies('module', MODULES, held);
  const trims = machine.takeCopies('fineModule', MODULES, held);
  const outfits = OUTFITS.map((name) => machine.takeCopies(name, MODULES / OUTFITS.length, loose));
  const outerStages = machine.takeCopies('stageA', MODULES * 2, loose);
  const innerStages = machine.takeCopies('stageB', MODULES * 2, loose);
  const hooks = machine.takeCopies('hook', MODULES * HOOKS, loose);
  const collars = machine.takeCopies('collar', MODULES, loose);
  const lights = machine.takeCopies('run', MODULES * LIGHTS.length, loose);
  const cylinders = machine.takeCopies('ramCyl', MODULES, loose);
  const rods = machine.takeCopies('ramRod', MODULES, loose);
  // small, or inside other parts: left out of the shadow map
  for (const { meshes } of [hooks, rods, outerStages]) {
    for (const mesh of meshes) mesh.castShadow = flagsOf(mesh).castsShadow = false;
  }
  const joint = atJoint();
  const otherSide = turnY(PI);

  /**
   * open: 0 folded, 1 swung out. push: how far the tunnels are out. shut: how far the hooks have closed. away: how to
   * take the module from its berth to where it still is; its ram waits for it on the hub.
   */
  const pose = (i: number, { open, push, shut, away }: ModulePose) => {
    const bearing = HALF_PI - (i * PI) / 3;
    const upright = turnZ(bearing - HALF_PI);
    const arm = compose(upright, translate(0, HINGE, -0.02), rotate(((1 - open) * PI) / 2));
    const berth = compose(arm, translate(0, WHEEL - HINGE, 0.02));
    const frame = away ? compose(away.move, berth, away.lean) : berth;
    modules.setMatrixAt(i, frame);
    trims.setMatrixAt(i, frame);
    outfits[i % OUTFITS.length].setMatrixAt(floor(i / OUTFITS.length), frame);
    const slid = (push - 1) * TUNNEL_REACH;
    [frame, compose(frame, otherSide)].forEach((end, j) => {
      outerStages.setMatrixAt(i * 2 + j, compose(end, translate(-0.06 + push * TUNNEL_REACH * 0.46, 0, 0)));
      innerStages.setMatrixAt(i * 2 + j, compose(end, translate(slid, 0, 0)));
    });

    const plane = compose(frame, translate(slid, 0, 0), joint);
    collars.setMatrixAt(i, plane);
    for (let h = 0; h < HOOKS; h++) {
      const onFlange = [rotate(((h + 0.5) / HOOKS) * TAU), translate(-0.03, FLANGE + 0.045, 0)];
      // it turns about its own pin, which is a little to the side
      const swung = [translate(-0.06, 0, 0), turnZ(HOOK_SWING * (1 - shut)), translate(0.06, 0, 0)];
      hooks.setMatrixAt(i * HOOKS + h, compose(plane, ...onFlange, ...swung));
    }

    const foot = new THREE.Vector3(...ARM_RAM.hub).applyMatrix4(upright);
    const head = new THREE.Vector3(0, ARM_RAM.arm[0], ARM_RAM.arm[1] + 0.02).applyMatrix4(arm);
    aimRam(cylinders, rods, i, foot.toArray(), head.toArray());

    LIGHTS.forEach((x, k) => {
      const onHull = [translate(x, -0.235, HULL - 0.045), rotate(0.56)];
      const onTunnel = [translate(x + sign(x) * slid, 0, 0.204)];
      lights.setMatrixAt(i * LIGHTS.length + k, compose(frame, ...(k < HULL_LIGHTS.length ? onHull : onTunnel)));
    });
  };
  return { pose, collars: collars.only, lights: lights.only, small: [hooks, lights, cylinders, rods, outfits[2]] };
}

/** A narrow peak in every whole step of x. */
function pulse(x: number): number {
  const NARROW = 130;
  const d = x - floor(x) - 0.5;
  return exp(-d * d * NARROW);
}

/** Once the hooks are home the joints light in turn, and then one pulse keeps running round the ring. */
function lightRing(collars: THREE.InstancedMesh, lights: THREE.InstancedMesh) {
  /** how much of the ring's length one module takes */
  const MODULE_LENGTH = 3.35;
  const color = new THREE.Color();
  return (progress: number, time: number) => {
    const lit = span(progress, 0.64, 0.8, ease.linear) * 1.25;
    const head = time * 0.16 + progress * 2;
    for (let i = 0; i < MODULES; i++) {
      const on = clamp01((lit - i / MODULES) * 6);
      const flash = on * (1 - on) * 4;
      const v = 0.04 + on * (1.8 + 5 * pulse(i / MODULES + 0.5 / MODULES - head)) + flash * 4;
      collars.setColorAt(i, color.setRGB(v, v * 0.38, v * 0.1));
      LIGHTS.forEach((x, k) => {
        const along = i / MODULES + x / (MODULE_LENGTH * MODULES);
        const w = 0.1 + clamp01((lit - along) * 6) * (0.6 + 5 * pulse(along - head));
        lights.setColorAt(i * LIGHTS.length + k, color.setRGB(w, w * 0.4, w * 0.11));
      });
    }
    for (const { instanceColor } of [collars, lights]) if (instanceColor) instanceColor.needsUpdate = true;
  };
}

/** When the modules swing out, as shares of the act: the first pair, how far apart the pairs are, and how long each takes. */
const OPENS = { from: -0.06, apart: 0.03, over: 0.36 };
/** Radians the wheel turns over its act; its berth stands upright just when the module comes home. */
const TURN = 0.5;
const turnedAt = (progress: number) => TURN * (progress - DOCKED);
/** The action at the end of its act: whole, lit, and still in its place. */
const WHOLE = (1 - WHEEL_TIME.from) / (WHEEL_TIME.to - WHEEL_TIME.from);
/** Radians it rocks, and how fast. */
const ROCKS = { by: 0.16, pace: 0.125 };
/** The light behind the late module's thrusters; it starts a little inside the bell. */
const WAKE = { length: 2.4, radius: 0.07, behind: 0.02 };

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  const machine = new Machine('chimera-multi-agent', parts, addForgeSurfaces(materials));
  const wheel = new THREE.Group();
  machine.root.add(wheel);
  const { pose, collars, lights, small } = rigModules(machine, wheel);
  const setLights = lightRing(collars, lights);
  const wakes = THRUSTERS.map(([x, y, z]) => {
    const wake = createWake(materials, WAKE.length, WAKE.radius);
    wake.mesh.matrixAutoUpdate = false;
    wheel.add(wake.mesh);
    return { wake, at: translate(x - WAKE.behind, y, z) };
  });
  const berthOfLate = translate(0, WHEEL, 0);
  let last = NaN;
  machine.moving = true;

  /** Where the late module is at this moment, seen from the wheel as that stands and is turned now. */
  const flightAt = (progress: number, time: number, turned: number): Flight | null => {
    const flight = onItsWay(progress, time);
    if (!flight) return null;
    const { x, y, z } = wheel.position;
    return { ...flight, move: compose(turnZ(-turned), translate(-x, -y, -z), flight.move) };
  };

  const burnWakes = (progress: number, time: number, away: Flight | null) => {
    const power = away ? burn(progress) : 0;
    for (const { wake, at } of wakes) {
      wake.mesh.visible = power > 0;
      if (!away || !wake.mesh.visible) continue;
      wake.mesh.matrix.copy(compose(away.move, berthOfLate, away.lean, at));
      wake.uniforms.t.value = time;
      wake.uniforms.k.value = power * (0.92 + 0.08 * sin(time * 23));
    }
  };

  const update = (action: number, time: number) => {
    const inAct = machine.place === 'act';
    // it stands down until the late module is about to fly into the picture
    if (action <= 0 && inAct) {
      machine.root.visible = false;
      return;
    }
    // a few pixels wide in the line-up
    for (const group of small) group.visible = machine.place !== 'lineUp';
    const progress = lerp(WHEEL_TIME.from, WHEEL_TIME.to, machine.place === 'lineUp' ? WHOLE : action);
    // once it is whole it rocks slowly about its axis; before, the berth must be where the module is going
    const whole = span(progress, DOCKED, DOCKED + 0.2);
    const turned = turnedAt(progress) + ROCKS.by * whole * sin(time * ROCKS.pace);
    wheel.rotation.z = turned;
    wheel.position.copy(wheelOffset(progress));
    const away = flightAt(progress, time, turned);
    burnWakes(progress, time, away);
    if (away && inAct) {
      // the wheel is far off, but this module is close to the lens
      machine.drawFar(false);
      for (const group of machine.fine) group.visible = true;
    }
    if (progress !== last || away) {
      last = progress;
      const push = ease.inOut(span(progress, 0.4, 0.585, ease.linear));
      for (let i = 0; i < MODULES; i++) {
        const open = i === LATE ? 1 : landing(clamp01((progress - OPENS.from - (i % 3) * OPENS.apart) / OPENS.over), 0.03);
        const shut = span(progress, 0.59 + i * 0.008, 0.64 + i * 0.008, ease.inOut);
        pose(i, { open, push, shut, away: i === LATE ? away : null });
      }
    }
    setLights(progress, time);
    materials.light(0.9, 0.55 + 0.6 * span(progress, DOCKED, 0.6));
  };
  // roams: the late module flies in from far outside its bounds
  return machine.finish({ bounds: 4.6, rest: WHOLE, roams: true, update });
}
