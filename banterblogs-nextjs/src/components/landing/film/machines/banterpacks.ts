import * as THREE from 'three';
import {
  Machine,
  TAU,
  addRam,
  aimCable,
  aimRam,
  assemblies,
  clamp01,
  compose,
  ease,
  flagsOf,
  landing,
  rod,
  rotate,
  span,
  translate,
  turnZ,
  type BuildContext,
  type Parts,
  type Rig,
  type Vec3,
} from '../kit';
import { ENVIRONMENT, addForgeSurfaces, type MachineMaterials } from '../materials/machineMaterials';
import { addGalleries, addLining, addShell } from './banterpacks/barrel';
import { addCrown, addTanks } from './banterpacks/crown';
import { addBlade, addRouter } from './banterpacks/iris';
import { BEACONS, BRIDGE_LIGHTS, FIXED_LIGHTS, addBeacon, addBulb, chase, flash } from './banterpacks/lights';
import {
  BLADE_PIN,
  BRIDGE_RAISED,
  BRIDGE_RAMS,
  DECK,
  GEAR,
  HINGE,
  PINION,
  PINION_BEARINGS,
  SIDES,
  STAYS,
  mastTop,
} from './banterpacks/measures';
import { addPylon } from './banterpacks/pylons';
import { addGear, addGearboxes, addPinion, addRing } from './banterpacks/ring';
import { addBridge, addLatch, addPier, addRoadway } from './banterpacks/roadway';

// Banterpacks: the gateway. A forged ring hangs between two braced pylons that
// stand on a keel, and a barrel runs back from it towards the hole. The
// drawbridge comes down on its stays and rams and latches to the pier, pinions
// turn the ring gear, and the gear opens the iris.

const { PI } = Math;

export function build({ detail }: BuildContext) {
  const groups = assemblies(
    'body',
    'lining',
    'fine',
    'gear',
    'pinion',
    'bridge',
    'fineBridge',
    'latch',
    'cylinder',
    'rod',
    'stay',
    'bulb',
    'beacon',
    'blade',
    'router',
  );
  const { body, fine } = groups;
  addRing(body, fine);
  addGear(groups.gear);
  addPinion(groups.pinion);
  addGearboxes(body, fine);
  for (const side of SIDES) addPylon(body, fine, side, detail);
  addCrown(body);
  addTanks(body);
  addShell(body, fine);
  addLining(groups.lining, fine, detail);
  addGalleries(body, fine);
  addRoadway(body, fine);
  addPier(body, fine);
  addBridge(groups.bridge, groups.fineBridge);
  addLatch(groups.latch);
  addRam(groups.cylinder, groups.rod, { r: 0.075, length: 0.82, stroke: 1.0 });
  groups.stay.add(rod([0, 0, 0], [0, 0, 1], 1, 6), 'forged');
  addBulb(groups.bulb);
  addBeacon(groups.beacon);
  addBlade(groups.blade);
  addRouter(groups.router);
  return groups;
}

/** Parts that move by themselves: occlusion worked out once would stay behind. */
const LOOSE = { noOcclusion: true };

const BLADES = 12;
/** Radians: each blade leans about its own radius, so that every one lies over the next all the way round. */
const BLADE_LEAN = 0.115;
/** Radians a blade swings from shut to open, and the ring gear turns meanwhile. */
const BLADE_SWING = 1.1;
const GEAR_TURN = 1.02;

function rigIris(machine: Machine): (open: number) => void {
  const gear = machine.take('gear', LOOSE);
  const pinions = machine.takeCopies('pinion', PINION_BEARINGS.length, LOOSE);
  const blades = machine.takeCopies('blade', BLADES, LOOSE);
  return (open) => {
    const angle = open * GEAR_TURN;
    gear.rotation.z = angle;
    PINION_BEARINGS.forEach((q, i) => {
      // so turned that its teeth stand in the gaps of the gear
      const meshed = q + PI - PI / PINION.teeth + ((q - angle) * GEAR.teeth) / PINION.teeth;
      const axle = compose(turnZ(q), translate(GEAR.radius + PINION.radius, 0, 0), turnZ(-q), turnZ(meshed));
      pinions.setMatrixAt(i, axle);
    });
    for (let i = 0; i < BLADES; i++) {
      const pin = [translate(0, 0, 0.765), turnZ((i / BLADES) * TAU), rotate(BLADE_LEAN), translate(BLADE_PIN, 0, 0)];
      blades.setMatrixAt(i, compose(...pin, turnZ(BLADE_SWING * (1 - open))));
    }
  };
}

function rigRouters(machine: Machine) {
  const near = machine.take('router', LOOSE);
  const far = machine.take('router', LOOSE);
  near.position.z = -1.25;
  far.position.z = -4.05;
  // unlike every other light, the seams of the far one cast and take shadows: the shading round it counts on them
  const seam = far.mesh('seam');
  seam.castShadow = seam.receiveShadow = true;
  flagsOf(seam).castsShadow = true;
  const turn = (action: number, time: number) => {
    near.rotation.z = time * 0.12 + action * 3;
    far.rotation.z = -time * 0.08 - action * 2.4;
  };
  return { far, turn };
}

/** A latch's own x runs along -Z, from the pier over the end of the bridge. */
const LATCH_FRAME = new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(1, 0, 0),
);
/** Radians the latch stands open. */
const LATCH_OPEN = 1.25;
const STAY_RADIUS = 0.02;

function rigBridge(machine: Machine) {
  const bridge = machine.take('bridge');
  machine.take('fineBridge', { parent: bridge });
  bridge.position.set(...HINGE);
  const latches = machine.takeCopies('latch', SIDES.length, LOOSE);
  const cylinders = machine.takeCopies('cylinder', SIDES.length, LOOSE);
  const rods = machine.takeCopies('rod', SIDES.length, LOOSE);
  const stays = machine.takeCopies('stay', SIDES.length * STAYS.length, LOOSE);
  const point = new THREE.Vector3();
  /** a point of the bridge in the machine's frame */
  const onBridge = (x: number, y: number, z: number): Vec3 => point.set(x, y, z).applyMatrix4(bridge.matrix).toArray();

  /** down: 0 raised, 1 on the pier. locked: 0 the latches stand open, 1 they hold it. */
  const lower = (down: number, locked: number) => {
    bridge.rotation.x = -BRIDGE_RAISED * (1 - down);
    bridge.updateMatrix();
    SIDES.forEach((s, i) => {
      const { x, foot, head } = BRIDGE_RAMS;
      aimRam(cylinders, rods, i, [s * x, ...foot], onBridge(s * x, ...head));
      const [mastX, mastY] = mastTop(s);
      STAYS.forEach((z, k) => {
        const stay = i * STAYS.length + k;
        aimCable(stays, stay, [mastX, mastY + 0.1, 0.2], onBridge(s * 0.9, 0.08, z), STAY_RADIUS);
      });
      const hook = compose(translate(s * 0.6, DECK - 0.04, 4.27), LATCH_FRAME, turnZ(LATCH_OPEN * (1 - locked)));
      latches.setMatrixAt(i, hook);
    });
  };
  return { bridge, lower, small: [latches, cylinders, rods] };
}

/** Copies of a light, each with a brightness of its own. */
function takeLights(machine: Machine, name: string, places: readonly Vec3[], parent?: THREE.Object3D) {
  const group = machine.takeCopies(name, places.length, { parent });
  const lights = group.only;
  const color = new THREE.Color();
  places.forEach((place, i) => group.setMatrixAt(i, translate(...place)));
  return (paint: (color: THREE.Color, index: number) => THREE.Color) => {
    for (let i = 0; i < places.length; i++) lights.setColorAt(i, paint(color, i));
    if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
  };
}

function rigLights(machine: Machine, bridge: THREE.Object3D): (power: number, time: number) => void {
  const paintFixed = takeLights(machine, 'bulb', FIXED_LIGHTS.places);
  const paintBridge = takeLights(machine, 'bulb', BRIDGE_LIGHTS.places, bridge);
  const paintBeacons = takeLights(machine, 'beacon', BEACONS);
  return (power, time) => {
    paintFixed((color, i) => color.setScalar(chase(FIXED_LIGHTS.along[i], time) * (0.45 + 0.55 * power)));
    paintBridge((color, i) => color.setScalar(chase(BRIDGE_LIGHTS.along[i], time) * (0.12 + 0.88 * power)));
    paintBeacons((color, i) => {
      const k = flash(i, time);
      return color.setRGB(k * 1.5, k * 0.42, k * 0.16);
    });
  };
}

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  const machine = new Machine('banterpacks', parts, addForgeSurfaces(materials));
  machine.take('body');
  machine.take('fine');
  // drawn first: it hides the shell and the pipes behind it, so the camera inside pays for one layer of steel
  for (const mesh of machine.take('lining').meshes) mesh.renderOrder = -1;
  const openIris = rigIris(machine);
  const routers = rigRouters(machine);
  const { bridge, lower, small } = rigBridge(machine);
  const setLights = rigLights(machine, bridge);

  const update = (action: number, time: number) => {
    // its act is over and it is out of frame: it stands down until the line-up, so it never sits behind another caption
    if (action >= 1 && machine.place === 'act') {
      machine.root.visible = false;
      return;
    }
    // a few pixels wide in the line-up
    for (const group of [routers.far, ...small]) group.visible = machine.place !== 'lineUp';
    const power = span(action, 0.4, 0.5);
    lower(landing(clamp01((action - 0.05) / 0.35)), span(action, 0.385, 0.43));
    openIris(span(action, 0.34, 0.6, ease.inOut));
    routers.turn(action, time);
    // the camera is inside the barrel: there is no sky in there to reflect
    const inside = span(action, 0.56, 0.7) * (1 - span(action, 0.9, 0.98));
    materials.reflect(ENVIRONMENT - 0.9 * inside);
    setLights(power, time);
    materials.light(0.7 + 0.3 * power, 0.4 + 0.65 * power);
  };
  return machine.finish({ bounds: 6.4, rest: 1, update });
}
