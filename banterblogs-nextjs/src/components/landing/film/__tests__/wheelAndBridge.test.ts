import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SystemId } from '@/lib/ecosystem';
import { CameraPath } from '../engine/path';
import { timedAct } from '../engine/timeline';
import { compose, translate } from '../kit';
import { DOCKED, onItsWay, wheelOffset } from '../machines/chimeraMultiAgent/flight';
import { WHEEL } from '../machines/chimeraMultiAgent/measures';
import { HATCH, ROOM } from '../machines/jarvisConsole/room';

// From the furnace to the wheel, out of the wheel into the bridge, and from the
// bridge to the accelerator: the lens rides behind the module that is late, and
// goes through the bridge's round window twice, in and out.

const { abs, hypot, max, tan } = Math;
const NEAR = 0.05;
const STEP = 0.001;

/** Turns the hole's frame into the one in which an act's machine stands. */
function intoFrame(id: SystemId): THREE.Matrix4 {
  const { machine } = timedAct(id).scene;
  if (!machine) throw new Error(`${id} has no machine`);
  const { distance, bearing, height } = machine.place;
  const orbit = new THREE.Object3D();
  const round = THREE.MathUtils.degToRad(bearing);
  orbit.position.set(Math.sin(round) * distance, height, Math.cos(round) * distance);
  orbit.rotation.y = round;
  orbit.updateMatrixWorld();
  return orbit.matrixWorld.clone().invert();
}
const toBridge = intoFrame('jarvis-console');
const toWheel = intoFrame('chimera-multi-agent');

const FRAMES = [
  ['a laptop', 1440 / 900],
  ['a very wide screen', 2560 / 1080],
  ['a tablet', 820 / 1180],
  ['a phone', 390 / 844],
] as const;

describe.each(FRAMES)('the lens, on %s', (_, aspect) => {
  const path = new CameraPath();
  path.layout(aspect);
  const camera = new THREE.PerspectiveCamera(50, aspect);
  const poseAt = (u: number) => {
    path.pose(camera, u);
    camera.updateMatrixWorld();
    // from the lens to a corner of its near plane: nothing solid may be closer
    const reach = NEAR * hypot(1, tan(THREE.MathUtils.degToRad(camera.fov / 2)) * hypot(1, aspect));
    return { at: camera.position.clone(), towards: camera.getWorldDirection(new THREE.Vector3()), reach };
  };
  const walk = (from: number, to: number, visit: (eye: THREE.Vector3, reach: number, u: number) => void) => {
    for (let u = from; u <= to; u += STEP) {
      const { at, reach } = poseAt(u);
      visit(at.applyMatrix4(toBridge), reach, u);
    }
  };

  it.each([
    ['into the bridge', 3.9, 4.45],
    ['out of the bridge', 4.94, 5.4],
  ])('goes %s through the opening of its round window', (_name, from, to) => {
    /** the hoops of the window stand between these, beside the bulkhead */
    const FRAME = { front: 0.34, back: 0.12 };
    const SPARE = 0.3;
    let inside = 0;
    walk(from, to, (eye, reach, u) => {
      if (eye.z < ROOM.wall - FRAME.front - reach || eye.z > ROOM.wall + FRAME.back + reach) return;
      inside++;
      expect(hypot(eye.x, eye.y - ROOM.eye) + reach, `at ${u}`).toBeLessThan(ROOM.clear - SPARE);
    });
    expect(inside).toBeGreaterThan(10);
  });

  it('passes over the rail and beside the person, and keeps off the floor and the walls', () => {
    const PERSON = 0.3;
    const RAIL = 0.05;
    walk(3.9, 5.4, (eye, reach, u) => {
      if (eye.z < ROOM.wall || eye.z > HATCH.end) return;
      const [x, z] = ROOM.figure;
      expect(hypot(eye.x - x, eye.z - z) - reach, `person at ${u}`).toBeGreaterThan(PERSON);
      if (abs(eye.z - ROOM.rail) < RAIL + reach) {
        expect(eye.y - reach, `rail at ${u}`).toBeGreaterThan(ROOM.railHeight + RAIL);
      }
      expect(eye.y - reach, `floor at ${u}`).toBeGreaterThan(0.2);
      expect(eye.y + reach, `hatch at ${u}`).toBeLessThan(HATCH.height - HATCH.cut);
      expect(abs(eye.x) + reach, `walls at ${u}`).toBeLessThan(HATCH.halfWidth / 2);
    });
  });

  it('never touches the late module', () => {
    /** half its length with both tunnels in, its height from the foot of its arm to its dish, and half its width */
    const MODULE = new THREE.Box3(new THREE.Vector3(-1.2, -1.75, -0.65), new THREE.Vector3(1.2, 1.75, 0.65));
    const { at: ofAct } = timedAct('chimera-multi-agent');
    for (let k = -0.3; k < DOCKED; k += STEP) {
      const flight = onItsWay(k, 0);
      if (!flight) throw new Error(`it is home at ${k}`);
      const berth = compose(flight.move, translate(0, WHEEL, 0), flight.lean);
      const { at, reach } = poseAt(ofAct(k));
      const eye = at.applyMatrix4(toWheel).applyMatrix4(berth.invert());
      expect(MODULE.distanceToPoint(eye) - reach, `at ${k}`).toBeGreaterThan(0.5);
    }
  });

  it.each([
    ['from the furnace to the wheel', 2.86, 3.66],
    ['from the wheel into the bridge', 3.92, 4.45],
    ['from the bridge to the accelerator', 4.94, 5.507],
  ])('spreads its way %s over the scroll', (_name, from, to) => {
    const WINDOW = 0.05;
    const MOST = 1 / 3;
    const stops = Array.from({ length: Math.round((to - from) / STEP) + 1 }, (_stop, i) => poseAt(from + i * STEP));
    const moved = stops.slice(1).map(({ at }, i) => at.distanceTo(stops[i].at));
    const sum = (list: readonly number[]) => list.reduce((total, step) => total + step, 0);
    const wide = Math.round(WINDOW / STEP);
    const most = max(...moved.map((_step, i) => sum(moved.slice(i, i + wide))));
    expect(most / sum(moved)).toBeLessThan(MOST);
  });
});

describe('the late module', () => {
  it('flies in one line, and ends in its berth', () => {
    const berth = new THREE.Vector3(0, WHEEL, 0);
    const placeAt = (k: number) => {
      const flight = onItsWay(k, 0);
      return flight ? berth.clone().applyMatrix4(flight.move) : berth.clone();
    };
    expect(onItsWay(DOCKED, 0)).toBeNull();
    expect(placeAt(DOCKED - STEP).distanceTo(berth)).toBeLessThan(0.05);
    for (let k = -0.3; k < DOCKED + 0.1; k += STEP) {
      expect(placeAt(k + STEP).distanceTo(placeAt(k)), `at ${k}`).toBeLessThan(0.15);
    }
  });

  it('finds the wheel in its place, where that stays until the bridge has seen it', () => {
    for (let k = 0; k <= 1.1; k += 0.01) expect(wheelOffset(k).length(), `at ${k}`).toBeLessThan(1e-9);
    expect(wheelOffset(-0.3).length()).toBeGreaterThan(200);
    expect(wheelOffset(1.42).y).toBeLessThan(-7);
  });
});
