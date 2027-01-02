import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { actById } from '../../../acts';
import { thisSite } from '../../acts';
import { ROOM } from '../../machines/jarvisConsole/room';
import type { Placed } from '../galaxy/galaxy';
import { LensFlight } from '../lensFlight';
import { placeOf } from '../light';
import { gradeAt } from '../look';
import { CameraPath, COMPOSED_FOR } from '../path';
import { timedAct } from '../timeline';
import { WideSky } from '../wideSky';

const CUT = timedAct('this-site').at(thisSite.hall.cut);
const { rest } = actById('jarvis-console');
const PHONE = 390 / 844;
const TABLET = 820 / 1180;
/** how high the middle of the person's head is, in the bridge's own units */
const HEAD = 0.516;

/** the sky at u in a frame of this shape, as the picture has it; without what this is about, if asked */
function skyIn(aspect: number, isTurned = true) {
  const [path, flight, wideSky, camera] = [new CameraPath(), new LensFlight(), new WideSky(), new THREE.PerspectiveCamera()];
  path.layout(aspect);
  flight.layout(aspect, path, CUT);
  wideSky.layout(aspect, CUT);
  return (u: number): { placed: Placed; camera: THREE.PerspectiveCamera } => {
    path.pose(camera, u);
    const placed = flight.at(u, camera);
    if (isTurned) wideSky.turn(placed, gradeAt('wideSky', u), u, camera);
    return { placed, camera };
  };
}
/** what of the galaxy is behind the head of the person at the window */
function behindHead(aspect: number, isTurned?: boolean): THREE.Vector3 {
  const { placed, camera } = skyIn(aspect, isTurned)(rest);
  const [x, z] = ROOM.figure;
  const head = new THREE.Vector3(x, HEAD, z).applyMatrix4(placeOf(timedAct('jarvis-console')).frame);
  return head.sub(camera.position).normalize().applyMatrix3(placed.frame.clone().transpose());
}
const degrees = THREE.MathUtils.radToDeg;

describe('the sky in the window of the bridge', () => {
  // the bright band of the galaxy is some fifteen degrees across there
  const NEAR = 8;

  it('has the same behind the person on an upright screen as on a wide one: the bright band', () => {
    const wide = behindHead(COMPOSED_FOR);
    for (const aspect of [PHONE, TABLET]) {
      expect(degrees(behindHead(aspect).angleTo(wide)), `${aspect}`).toBeLessThan(NEAR);
      expect(degrees(behindHead(aspect, false).angleTo(wide)), `${aspect}, not turned`).toBeGreaterThan(2 * NEAR);
    }
  });

  it('is left as it was in every other act, and in a wide window', () => {
    for (const [aspect, moments] of [[PHONE, [0, 1.4, 2.6, 3.4, 5.52, 6.65, 7.56, 8.52, 9.8, 11.1]], [COMPOSED_FOR, [0, 3.72, rest, 5.52]]] as const) {
      const [turned, plain] = [skyIn(aspect), skyIn(aspect, false)];
      for (const u of moments) expect(turned(u).placed.frame.elements, `at ${u}`).toEqual(plain(u).placed.frame.elements);
    }
  });

  it('is turned there and back no faster than the lens turns anyway', () => {
    const STEP = 0.01;
    /** degrees in a hundredth of a screen */
    const MOST = 1.2;
    const at = skyIn(PHONE);
    const turnAt = (u: number) => {
      const { frame } = at(u).placed;
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(frame));
    };
    for (let u = 3.6; u < 5.6; u += STEP) expect(degrees(turnAt(u).angleTo(turnAt(u + STEP))), `at ${u.toFixed(2)}`).toBeLessThan(MOST);
  });
});
