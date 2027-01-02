import * as THREE from 'three';
import {
  IRIS_CLOSED,
  Machine,
  TAU,
  assemblies,
  clamp01,
  compose,
  ease,
  lerp,
  rotate,
  scale,
  span,
  translate,
  turnZ,
  type BuildContext,
  type Parts,
  type Rig,
  type Vec2,
} from '../kit';
import type { MachineMaterials } from '../materials/machineMaterials';
import { BED_REACH, GATES, GATE_PLACES, GUIDE, GUIDE_REACH, addBed, addBedEnds, addCradles } from './chimeraforge/bed';
import { PIVOT_CIRCLE, addBlade, addGate, addMagnet } from './chimeraforge/gateParts';
import { addProbe, distanceRun, onTrack, type TrackPoint } from './chimeraforge/probe';
import { carryLight, createWake } from './chimeraforge/probeLight';
import { GATE_NAMES, addSign } from './chimeraforge/signs';
import { createChase, createFlashes, createIons, type LampRow } from './chimeraforge/trackLights';

// Chimeraforge: five gates on a track, one for each gate of the planner, and
// the probe that runs them.

const { PI, cos, exp, max, min, sin } = Math;

/** How deep each gate is: no two neighbours are alike. */
const GATE_DEPTHS = [1.2, 0.72, 1, 0.72, 1.5];
const BLADES = 9;
/** The magnets of all gates: the gate, and the angle round it. Every other gate carries half as many. */
const MOST_MAGNETS = 8;
const MAGNETS = GATE_PLACES.flatMap((_, gate) => {
  const step = gate % 2 ? 2 : 1;
  return Array.from({ length: MOST_MAGNETS / step }, (__, i) => ({
    gate,
    angle: ((i * step + 0.5) / MOST_MAGNETS) * TAU,
  }));
});

/** A gate's name is a group of its own: each lights up when its gate has been passed. */
const SIGNS = ['sign0', 'sign1', 'sign2', 'sign3', 'sign4'] as const;
/** How far the plates of the armour stand out from the middle of a gate that is one deep. */
const FACE = 0.44;

export function build({ detail }: BuildContext) {
  const groups = assemblies('gate', 'fineGate', 'body', 'clamp', 'leaf', 'fine', 'pod', ...SIGNS);
  SIGNS.forEach((sign, gate) => addSign(groups[sign], GATE_NAMES[gate], FACE * GATE_DEPTHS[gate]));
  addGate(groups.gate, groups.fineGate);
  addMagnet(groups.clamp);
  addBlade(groups.leaf);
  addBed(groups.body, groups.fine);
  addCradles(groups.body, detail);
  addBedEnds(groups.body);
  addProbe(groups.pod);
  return groups;
}

/** The action at which the probe is gone: a spark far down the orbit by then, it has to be out before Echo is in the picture. */
const GONE = 0.87;
/** From here on it dwindles. */
const DWINDLES = 0.8;

/** How far before a gate its lights begin to come up. */
const LIGHTS_UP = 0.25;

/**
 * What a gate does when the probe is `past` it by so much (negative: still to come). It braces and opens just ahead of
 * the probe, flares and recoils as it goes through, then settles.
 */
export function gatePose(past: number) {
  const braced = 0.13 * (1 - span(past, -2.1, -1.1));
  const recoil = past > 0 ? 0.17 * exp(-past * 0.95) * cos(past * 3.1) * min(1, past * 6) : 0;
  return {
    open: span(past, -1.5, -0.42, ease.out),
    near: exp(-((past / 0.7) ** 2)),
    after: span(past, -LIGHTS_UP, -0.1) * exp(-max(past + 0.1, 0) * 0.75),
    /** how far the magnets stand off the ring */
    kick: braced + recoil,
    /** the flash has run this share of its way, which it starts as the probe goes through */
    flash: clamp01(past / 2.6),
    /** and has so much of its light: no light here comes on between one frame and the next */
    lit: span(past, -LIGHTS_UP, 0),
  };
}

/** Rows of lamps, at [y, z]: along the deck, and along the trusses beside the guide hoops. */
const DECK_ROWS: readonly Vec2[] = [
  [-1.888, -0.36],
  [-1.888, 0.36],
  [-1.878, -1.0],
  [-1.878, 1.0],
];
/** out from the axis, on the outer side of the trusses that run beside the hoops */
const ALONG_TRUSS = 1.52;
const LAMP_ROWS: readonly LampRow[] = [
  ...DECK_ROWS.map(([y, z]) => ({ y, z, reach: BED_REACH })),
  // no further than the trusses: past the last gate they would hang in the sky, right beside the lens
  ...[GUIDE, PI - GUIDE].map((a) => ({ y: ALONG_TRUSS * sin(a), z: ALONG_TRUSS * cos(a), reach: GUIDE_REACH })),
];
const IONS = { full: 130, lite: 70 };

/** The light effects, in the order they are laid over each other. */
function createEffects(materials: MachineMaterials) {
  const flashPlaces = GATE_PLACES.map((x) => x + 0.1);
  const ions = materials.uniforms.kLite.value ? IONS.lite : IONS.full;
  return {
    wake: createWake(materials, 3.0, 0.085),
    flashes: createFlashes(materials, flashPlaces, 0.93),
    chase: createChase(materials, LAMP_ROWS),
    ions: createIons(materials, ions, [-BED_REACH - 1.5, BED_REACH + 2.5], [0.3, 0.86]),
  };
}

/** How bright the name of a gate is, before the probe is there and from then on. */
const NAME = { waiting: 0.16, passed: 1.5 };

const NOWHERE = new THREE.Vector3(0, 1e4, 0);

/**
 * The lining of a gate. The lens goes through it at the flattest angle, towards the probe's lamp, and there any surface
 * shines: so this one does not take that light, or every gate would flash over the whole picture as it goes by.
 */
const LINING = { color: 0x232326, metalness: 0.8, roughness: 0.5, wear: 0.2, wearColor: 0x8b8378, dirt: 0.4, roughVar: 0.3, scale: 0.8, tone: 0.2 };

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  materials.addSurface('graphite', LINING);
  const machine = new Machine('chimeraforge', parts, materials);
  const lamp = { at: { value: NOWHERE.clone() }, glow: { value: new THREE.Color() } };
  const gates = machine.takeCopies('gate', GATES);
  const fine = machine.takeCopies('fineGate', GATES);
  const magnets = machine.takeCopies('clamp', MAGNETS.length);
  machine.take('body');
  machine.take('fine');
  // all that the lamp passes; not `glassy`, which is the probe's own bell, nor the lining of the gates
  carryLight(
    (['hull', 'dark', 'steel', 'copper', 'black', 'slab'] as const).map((key) => materials.surface(key)),
    lamp,
  );
  const blades = machine.takeCopies('leaf', GATES * BLADES, { noOcclusion: true });
  const probe = machine.take('pod', { noOcclusion: true });
  const signs = SIGNS.map((name) => machine.takeCopies(name, 1));
  const names = signs.map((sign) => sign.mesh('lamp'));
  signs.forEach((sign, gate) => sign.setMatrixAt(0, translate(GATE_PLACES[gate], 0, 0)));
  const gateSeams = gates.mesh('seam');
  const magnetSeams = magnets.mesh('seam');
  const bladeEdges = blades.mesh('seam');
  const { wake, flashes, chase, ions } = createEffects(materials);
  probe.add(wake.mesh);
  wake.mesh.position.x = -0.43;
  machine.root.add(flashes.mesh, chase.mesh, ions.mesh);
  GATE_PLACES.forEach((x, gate) => {
    const place = compose(translate(x, 0, 0), scale(GATE_DEPTHS[gate], 1, 1));
    gates.setMatrixAt(gate, place);
    fine.setMatrixAt(gate, place);
  });
  const color = new THREE.Color();

  const placeProbe = (action: number, time: number, distance: number, { x, y, z, yaw }: TrackPoint) => {
    probe.visible = action < GONE;
    probe.scale.setScalar(max(0.001, 1 - span(action, DWINDLES, GONE)));
    probe.position.set(x, y + 0.02 * sin(time * 1.7), z);
    probe.rotation.set(0, yaw, 0);
    probe.rotateX(time * 1.3 + distance * 1.1);
  };

  const placeGates = (distance: number) => {
    const poses = GATE_PLACES.map((x) => gatePose(distance - x));
    poses.forEach(({ open, near, after, flash, lit }, gate) => {
      for (let i = 0; i < BLADES; i++) {
        const blade = compose(
          translate(GATE_PLACES[gate] - 0.12 + i * 0.024, 0, 0),
          rotate(0, 0, -PI / 2),
          rotate(-PI / 2, 0, 0),
          turnZ((i / BLADES) * TAU),
          translate(PIVOT_CIRCLE, 0, 0),
          turnZ(IRIS_CLOSED * (1 - open)),
        );
        blades.setMatrixAt(gate * BLADES + i, blade);
        bladeEdges.setColorAt(gate * BLADES + i, color.setScalar(0.16 + 0.5 * near + 0.3 * after));
      }
      gateSeams.setColorAt(gate, color.setScalar(0.2 + 0.15 * open + 1.3 * near + 0.8 * after));
      flashes.uniforms.k.value[gate].set(flash, lit);
      names[gate].setColorAt(0, color.setScalar(lerp(NAME.waiting, NAME.passed, open)));
    });
    MAGNETS.forEach(({ gate, angle }, i) => {
      const { open, after, kick } = poses[gate];
      const place = compose(translate(GATE_PLACES[gate], 0, 0), rotate(angle, 0, 0), translate(0, 1.5 + kick, 0));
      magnets.setMatrixAt(i, place);
      magnetSeams.setColorAt(i, color.setScalar(0.12 + 0.5 * open + 1.1 * after));
    });
    for (const { instanceColor } of [gateSeams, magnetSeams, bladeEdges, ...names]) {
      if (instanceColor) instanceColor.needsUpdate = true;
    }
  };

  /** The lamp hangs half a unit behind the probe and flickers. */
  const placeLamp = (time: number, going: number, { x, y, z, yaw }: TrackPoint) => {
    machine.root.updateWorldMatrix(true, false);
    lamp.at.value.set(x - 0.5 * cos(yaw), y, z + 0.5 * sin(yaw)).applyMatrix4(machine.root.matrixWorld);
    const flicker = 0.94 + 0.06 * sin(time * 31) * sin(time * 17);
    lamp.glow.value.setRGB(1.0, 0.36, 0.085).multiplyScalar(2.6 * (0.6 + 0.4 * going) * flicker);
  };

  const update = (action: number, time: number) => {
    const distance = distanceRun(action);
    const place = onTrack(distance);
    // in the line-up a name is a few pixels: no writing, but a flicker
    for (const sign of signs) sign.visible = machine.place !== 'lineUp';
    const going = span(action, 0.07, 0.16) * (1 - 0.35 * span(action, 0.8, 1));
    placeProbe(action, time, distance, place);
    placeGates(distance);
    placeLamp(time, going, place);
    for (const { uniforms } of [wake, flashes, chase, ions]) uniforms.t.value = time;
    wake.uniforms.k.value = going * (1 - span(action, DWINDLES, GONE));
    ions.uniforms.k.value = going * (1 - span(action, 0.52, 0.6));
    chase.uniforms.k.value = going;
    chase.uniforms.x.value = distance;
    materials.light(0.4, 1);
    materials.heat(1);
    machine.moving = action > 0 && action < 1;
  };
  // veil: the effects are see-through. roams: the probe flies on along the orbit
  return machine.finish({ bounds: 7.4, rest: 0.39, veil: true, roams: true, update });
}
