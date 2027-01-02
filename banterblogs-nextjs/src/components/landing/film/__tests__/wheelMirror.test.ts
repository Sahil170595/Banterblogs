import * as THREE from 'three';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Glsl } from '../engine/__tests__/runGlsl';
import { timedAct } from '../engine/timeline';
import { packAssemblies, setDetail, unpackParts, type Mirrored, type Rig } from '../kit';
import { isInstanced, isMesh } from '../kit/flags';
import { MACHINES } from '../machines';
import { MODULES, WHEEL } from '../machines/chimeraMultiAgent/measures';
import { ROOM } from '../machines/jarvisConsole/room';
import { ROOM_GLSL } from '../machines/jarvisConsole/roomLight';
import { WHEEL_GLSL, createWheelPlace, mirrorWheel } from '../machines/jarvisConsole/wheelMirror';
import { standInMaterials } from '../materials/standIns';
import { BlankCanvas } from './blankCanvas';
import { eachPoint } from './standInRigs';

// The floor of the bridge mirrors the wheel by a photograph that was taken of it once: what it shows has to be where the
// wheel has it, however that is turned and wherever it has gone since.

const { cos, sin } = Math;
const COUNTS = { reports: 1, measurements: 1 };
const WHEEL_ID = 'chimera-multi-agent';
const BRIDGE_ID = 'jarvis-console';

function standUp(id: typeof WHEEL_ID | typeof BRIDGE_ID): Rig {
  setDetail(0.5);
  const parts = unpackParts(packAssemblies(MACHINES[id].build({ detail: 0.5, counts: COUNTS })));
  const rig = MACHINES[id].rig(parts, standInMaterials());
  const place = timedAct(id).scene.machine?.place;
  if (!place) throw new Error(`${id} has no machine`);
  const round = THREE.MathUtils.degToRad(place.bearing);
  rig.root.position.set(sin(round) * place.distance, place.height, cos(round) * place.distance);
  rig.root.rotation.y = round;
  return rig;
}

describe('the wheel in the floor of the bridge', () => {
  const stage = new THREE.Group();
  const place = createWheelPlace();
  const lens = new THREE.PerspectiveCamera();
  /** without the comments, which the runner does not know */
  const shader = new Glsl(`${ROOM_GLSL}${WHEEL_GLSL}`.replace(/\/\*[^]*?\*\//g, ''));
  let wheel: Rig;
  let bridge: Rig;
  let floor: THREE.Mesh;
  let mirrored: Mirrored;

  beforeAll(() => {
    vi.stubGlobal('OffscreenCanvas', BlankCanvas);
    wheel = standUp(WHEEL_ID);
    bridge = standUp(BRIDGE_ID);
    // the bridge came first here: the order must not matter
    stage.add(bridge.root, wheel.root);
    const found = bridge.root.getObjectByName('glassy');
    if (!found || !isMesh(found)) throw new Error('the bridge has no polished floor');
    floor = found;
    mirrored = mirrorWheel(floor, bridge.root, place);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    wheel.root.visible = true;
    mirrored.show(new THREE.Texture());
  });

  /** Draws the floor with the wheel at this point of its action. */
  function drawAt(action: number, time: number): void {
    wheel.update(action, time);
    stage.updateMatrixWorld(true);
    (floor.onBeforeRender as () => void)();
  }

  /** The action of the wheel at the moment the photograph is taken. */
  function whenTaken(): number {
    const { machine } = timedAct(WHEEL_ID).scene;
    if (!machine) throw new Error('the wheel has no machine');
    const act = timedAct(WHEEL_ID);
    const [starts, ends] = machine.action;
    return ((timedAct(BRIDGE_ID).at(mirrored.at) - act.from) / act.length - starts) / (ends - starts);
  }
  /** Stands everything as it is then, with the lens where it is taken from. */
  function take(): void {
    drawAt(whenTaken(), mirrored.time);
    mirrored.aim(lens, wheel.root);
  }

  /** The place in the photograph that the floor shows towards a point of the wheel, which is given in the world. */
  function towards(point: THREE.Vector3): readonly number[] {
    const from = new THREE.Vector3(0, 0, ROOM.wall + 1);
    const way = floor.worldToLocal(point.clone()).sub(from).normalize();
    shader.set({ bWheel: place.bWheel.value.toArray() });
    const seen = shader.call('bWheelAt', from.toArray(), way.toArray(), 0.001);
    if (typeof seen !== 'object') throw new Error('no place came back');
    return seen;
  }

  /** Where the middle one of each module's lit windows is, by the matrices that the modules are drawn with. */
  function modules(): THREE.Vector3[] {
    const WINDOW = 0.02;
    const [group] = wheel.root.children;
    for (const child of group.children.flatMap((part) => [part, ...part.children])) {
      if (!isInstanced(child) || child.count !== MODULES) continue;
      const places = Array.from({ length: MODULES }, (_, i) => {
        const matrix = new THREE.Matrix4();
        child.getMatrixAt(i, matrix);
        return new THREE.Vector3().setFromMatrixPosition(matrix);
      });
      if (places.some((p) => Math.abs(p.length() - WHEEL) > 0.01)) continue;
      return places.map((p) => p.setLength(WHEEL + WINDOW).applyMatrix4(child.matrixWorld));
    }
    throw new Error('the wheel has no modules');
  }

  it('has all of the wheel in the photograph', () => {
    take();
    let furthest = 0;
    eachPoint(wheel.root, (point) => {
      const { x, y } = point.project(lens);
      furthest = Math.max(furthest, Math.abs(x), Math.abs(y));
    });
    expect(furthest).toBeLessThan(1);
    // and no more round it than it has to be: it would be the coarser
    expect(furthest).toBeGreaterThan(0.85);
  });

  it.each([
    ['as it was taken', whenTaken, 3.6],
    ['in its place', () => 0.75, 12],
    ['on its way down', () => 0.9, 40],
  ])('shows every module where the wheel has it, %s', (_, action, time) => {
    take();
    const taken = modules().map((at) => at.project(lens));
    drawAt(action(), time);
    expect(place.bWheelOn.value).toBe(1);
    modules().forEach((at, i) => {
      const [across, up] = towards(at);
      expect(across).toBeCloseTo(taken[i].x / 2 + 0.5, 3);
      expect(up).toBeCloseTo(taken[i].y / 2 + 0.5, 3);
    });
  });

  it('is not there before its photograph is, and gone with the wheel', () => {
    drawAt(1, 12);
    expect(place.bWheelOn.value).toBe(1);
    wheel.root.visible = false;
    (floor.onBeforeRender as () => void)();
    expect(place.bWheelOn.value).toBe(0);
    wheel.root.visible = true;
    place.bWheelMap.value = null;
    (floor.onBeforeRender as () => void)();
    expect(place.bWheelOn.value).toBe(0);
  });
});
