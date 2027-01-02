import * as THREE from 'three';
import {
  Machine,
  assemblies,
  compose,
  ease,
  figure,
  flagsOf,
  lerp,
  rotate,
  scale,
  span,
  translate,
  type BuildContext,
  type Parts,
  type Rig,
} from '../kit';
import type { MachineMaterials } from '../materials/machineMaterials';
import { addChairSurfaces } from './jarvisConsole/chair';
import { addDesks, addMasts, addRail, addScreenFrame } from './jarvisConsole/furniture';
import { addHatchLining } from './jarvisConsole/hatchLining';
import { paneGeometry } from './jarvisConsole/panes';
import { ROOF, ROOM, SCREENS } from './jarvisConsole/room';
import { createGlass, createRoomLight, polishFloor } from './jarvisConsole/roomLight';
import { cellOf, drawScreens } from './jarvisConsole/screenArt';
import { createScreens } from './jarvisConsole/screens';
import {
  addFloorAndHull,
  addForwardBulkhead,
  addRearBulkhead,
  addRoof,
  addSideWalls,
  addTunnel,
} from './jarvisConsole/shell';
import { mirrorWheel } from './jarvisConsole/wheelMirror';

// JARVIS Console: the bridge. A sealed room of polished black stone and steel
// with a round window on the sky, desks, four screens that rise on their
// masts, and one person at the rail. The camera comes in from behind, through
// the docking tunnel.

const { PI, sin } = Math;

/** The person's height, and how finely they are modelled: they stand in the middle of the act's long still. */
const PERSON = { height: 0.555, cell: { full: 0.012, half: 0.021 }, seed: 0.4 };
/** What they wear drinks the light: against the window they are an outline with a lit edge, and next to no surface. */
const CLOTH = { color: 0x050505, metalness: 0, roughness: 1, roughVar: 0, wear: 0, dirt: 0, bump: 0.04, pit: 0 };
const CLOTH_ENVIRONMENT = 0.12;
/** The most light the cloth gives back where it faces the lens; at its edges it may give back what any surface may. */
const CLOTH_CEILING = 0.004;

export function build({ detail }: BuildContext) {
  const { body, fine, ...groups } = assemblies('body', 'fine', 'floor', 'figure', 'frame');
  addFloorAndHull(groups.floor, body);
  addForwardBulkhead(body, fine);
  addRail(body, fine);
  addRoof(body);
  addSideWalls(body);
  addRearBulkhead(body);
  addTunnel(body);
  addMasts(body);
  addDesks(body, fine);
  addHatchLining(body);
  const person = figure(PERSON.height, detail === 1 ? PERSON.cell.full : PERSON.cell.half);
  groups.figure.add(person, 'cloth', undefined, { seed: PERSON.seed });
  addScreenFrame(groups.frame);
  return { body, fine, ...groups };
}

/** When a screen rises, tips up and comes on, as spans of the action. Each is `delay` behind the one before it. */
const RISES = { from: 0.1, to: 0.6 };
const TIPS = { from: 0.3, to: 0.72 };
const LIGHTS = { from: 0.52, to: 0.76 };
const DELAY = 0.07;
/** Height of a stowed screen, and its tilt (radians), stowed and in use. */
const STOWED = 0.09;
const TILT = { stowed: -1.42, inUse: -0.05 };

function placeOfScreen(index: number, action: number): THREE.Matrix4 {
  const { x, y, z, yaw } = SCREENS[index];
  const late = DELAY * index;
  const up = span(action, RISES.from + late, RISES.to + late, ease.inOut);
  const tipped = span(action, TIPS.from + late, TIPS.to + late, ease.inOut);
  return compose(
    translate(x, lerp(STOWED, y, up), z),
    rotate(0, yaw, 0),
    rotate(lerp(TILT.stowed, TILT.inUse, tipped), 0, 0),
  );
}

export function rig(parts: Parts, materials: MachineMaterials): Rig {
  const machine = new Machine('jarvis-console', parts, materials);
  const art = materials.own(drawScreens());
  const light = createRoomLight(art);
  const cloth = materials.addSurface('cloth', CLOTH, CLOTH_ENVIRONMENT);
  const { y: glow } = materials.uniforms.kMax.value;
  Object.assign(cloth.dials, { kMax: { value: new THREE.Vector2(CLOTH_CEILING, glow) } });
  addChairSurfaces(materials);
  machine.take('body');
  machine.take('fine');

  const floor = machine.take('floor', { noOcclusion: true }).mesh('glassy');
  polishFloor(materials.surface('glassy'), light);
  const mirrors = mirrorWheel(floor, machine.root, light);
  floor.castShadow = flagsOf(floor).castsShadow = false;

  const person = machine.take('figure', { noOcclusion: true });
  person.position.set(ROOM.figure[0], 0.001, ROOM.figure[1]);

  const frames = machine.takeCopies('frame', SCREENS.length, { noOcclusion: true });
  const screens = createScreens(materials, art);
  // the last rib is behind whoever looks out, and shows in no pane
  const glass = materials.own(createGlass(light, ROOF.ribs.slice(0, -1)));
  const panes = new THREE.Mesh(materials.own(paneGeometry()), glass);
  panes.renderOrder = 1;
  panes.castShadow = panes.receiveShadow = false;
  flagsOf(panes).noOcclusion = true;
  machine.root.add(screens.mesh, panes);

  const centre = new THREE.Vector3();
  const across = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const facing = new THREE.Vector3();

  /** Tells the room's light where a screen is: the floor mirrors it. */
  const reflectScreen = (i: number, place: THREE.Matrix4, on: number) => {
    const { width, height } = SCREENS[i];
    const [cellX, cellY] = cellOf(i);
    place.extractBasis(across, upward, facing);
    centre.setFromMatrixPosition(place);
    light.bC.value[i].set(centre.x, centre.y, centre.z, on);
    light.bU.value[i].set((across.x * width) / 2, (across.y * width) / 2, (across.z * width) / 2, cellX);
    light.bV.value[i].set((upward.x * height) / 2, (upward.y * height) / 2, (upward.z * height) / 2, cellY);
  };

  const update = (action: number, time: number) => {
    SCREENS.forEach(({ width, height }, i) => {
      const place = placeOfScreen(i, action);
      const late = DELAY * i;
      const on = span(action, LIGHTS.from + late, LIGHTS.to + late, ease.linear);
      frames.setMatrixAt(i, compose(place, scale(width, height, 1)));
      screens.mesh.setMatrixAt(i, compose(place, translate(0, 0, 0.004), scale(width, height, 1)));
      screens.uniforms.on.value[i] = on;
      reflectScreen(i, place, on);
    });
    screens.mesh.instanceMatrix.needsUpdate = true;
    screens.uniforms.t.value = light.bTime.value = time;
    // the person shifts their weight
    person.rotation.set(0, PI + 0.02 * sin(time * 0.21), 0.004 * sin(time * 0.37));
    materials.light(0.6, 0.7);
    machine.moving = action > 0.05 && action < 0.98;
  };
  // veil: the glass and the screens are see-through
  return machine.finish({ bounds: 5.0, rest: 1, veil: true, mirrors, update });
}
