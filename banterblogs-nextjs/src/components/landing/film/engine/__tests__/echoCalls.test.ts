import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SystemId } from '@/lib/ecosystem';
import { DISHES } from '../../machines/echo';
import { LensFlight } from '../lensFlight';
import { LineUpOrbit } from '../lineUp';
import { CALLS } from '../links';
import { CameraPath } from '../path';
import { timedAct } from '../timeline';

// The calls of Echo in the picture of the line-up: each leaves the front of its dish, and none goes through another.

/** the rim of an open dish lies so far in front of where it gathers its waves, and that so far in front of its arm, in its radii */
const RIM = 0.11;
const FRONT = 0.5;
/** of the act: the sentence is told */
const REST = 0.625;
const STEPS = 60;
const TURNS = 48;

/** The line-up at its rest: the lens, and where a machine stands. */
function picture(aspect: number) {
  const [path, lineUp, flight] = [new CameraPath(), new LineUpOrbit(), new LensFlight()];
  path.layout(aspect);
  lineUp.layout(aspect, path);
  flight.layout(aspect, path, timedAct('this-site').at(0));
  const camera = new THREE.PerspectiveCamera();
  const u = timedAct('gateway').at(REST);
  path.pose(camera, u);
  lineUp.fly(camera, flight.coreFor(u, camera), u);
  const placeOf = (id: SystemId) => {
    const root = new THREE.Group();
    const stand = lineUp.standingAt(id, u, root.position);
    if (!stand) throw new Error(`${id} is not in the line-up`);
    root.rotation.y = stand.heading;
    root.scale.setScalar(stand.scale);
    root.updateMatrixWorld(true);
    return root.matrixWorld;
  };
  return { camera, placeOf };
}

/** whether a point of the picture lies in a shape */
const isIn = (p: THREE.Vector3, shape: readonly THREE.Vector3[]) =>
  shape.reduce((is, a, i) => {
    const b = shape[(i + 1) % shape.length];
    const isBeside = a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    return isBeside ? !is : is;
  }, false);

const echo = CALLS.find(({ from }) => from === 'echo');
if (!echo) throw new Error('Echo calls nobody');
const { starts, ends, lifts } = echo;
const axes = DISHES.map(({ look }) => new THREE.Vector3(...look).normalize());

describe('the calls of Echo', () => {
  it('start in front of their dishes', () => {
    DISHES.forEach(({ arm, bearing, y, radius }, i) => {
      const seat = new THREE.Vector3(arm * Math.cos(bearing), y, arm * Math.sin(bearing));
      expect(new THREE.Vector3(...starts[i]).sub(seat).dot(axes[i]), `dish ${i}`).toBeGreaterThan(FRONT * radius);
    });
  });

  it.each([
    ['a laptop', 1.6],
    ['a small laptop', 4 / 3],
    ['a tablet', 820 / 1180],
  ])('go through none of the other dishes, on %s', (_, aspect) => {
    const { camera, placeOf } = picture(aspect);
    const [mast, gate] = [placeOf('echo'), placeOf('banterpacks')];
    const rims = DISHES.map(({ radius }, i) => {
      const side = new THREE.Vector3(0, 1, 0).cross(axes[i]).setLength(radius);
      const middle = new THREE.Vector3(...starts[i]).addScaledVector(axes[i], RIM * radius);
      return Array.from({ length: TURNS }, (__, k) => {
        const spoke = side.clone().applyAxisAngle(axes[i], (k / TURNS) * 2 * Math.PI);
        return spoke.add(middle).applyMatrix4(mast).project(camera);
      });
    });
    starts.forEach((start, i) => {
      const from = new THREE.Vector3(...start).applyMatrix4(mast);
      const to = new THREE.Vector3(...ends[i]).applyMatrix4(gate);
      const over = from.clone().lerp(to, 0.5);
      over.y += lifts[i];
      const points = new THREE.QuadraticBezierCurve3(from, over, to).getPoints(STEPS).map((point) => point.project(camera));
      const crossed = rims.flatMap((rim, k) => (k !== i && points.some((point) => isIn(point, rim)) ? [k] : []));
      expect(crossed, `the call of dish ${i}`).toEqual([]);
    });
  });
});
