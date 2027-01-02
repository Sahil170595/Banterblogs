import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { actById } from '../../../acts';
import { gateway } from '../../acts';
import { LensFlight } from '../lensFlight';
import { LINE_UP, LineUpOrbit } from '../lineUp';
import { CameraPath } from '../path';
import { timedAct } from '../timeline';

// The light of the hole on the nine, and the dust before the far ones.

const SHAPES = [
  ['a laptop', 1440, 900],
  ['a tablet', 820, 1180],
  ['a phone', 390, 844],
] as const;
/** cosine of the angle in the picture between where the light comes from and where the hole is: as good as the same */
const THERE = 0.999;

describe.each(SHAPES)('the light of the hole on %s', (_, width, height) => {
  const aspect = width / height;
  const { rest } = actById('gateway');
  const [path, orbit, flight, camera] = [new CameraPath(), new LineUpOrbit(), new LensFlight(), new THREE.PerspectiveCamera()];
  path.layout(aspect);
  orbit.layout(aspect, path);
  flight.layout(aspect, path, timedAct('this-site').at(0));
  path.pose(camera, rest);
  const toCore = flight.coreFor(rest, camera).clone();
  orbit.fly(camera, toCore, rest);
  const inPicture = (point: THREE.Vector3) => {
    const { x, y } = point.clone().project(camera);
    return new THREE.Vector2(x * aspect, y);
  };
  const hole = inPicture(camera.position.clone().add(toCore));
  const nine = LINE_UP.map((id) => {
    const position = new THREE.Vector3();
    const stands = orbit.standingAt(id, rest, position);
    if (!stands) throw new Error(`${id} is not there`);
    const { hole: light, dust } = stands;
    return { id, position, far: position.distanceTo(camera.position), light: new THREE.Vector3(light.x, light.y, light.z), shade: light.w, dust };
  });

  it('comes to every machine from the side that the hole is on in the picture, and leaves the other side dark', () => {
    for (const { id, position, light, shade } of nine) {
      const middle = inPicture(position);
      const [from, to] = [inPicture(light).sub(middle), hole.clone().sub(middle)];
      expect(from.normalize().dot(to.normalize()), id).toBeGreaterThan(THERE);
      // from behind it or from beside it: never from where the lens is
      expect(light.distanceTo(camera.position), id).toBeGreaterThan(position.distanceTo(camera.position));
      expect(shade, id).toBeGreaterThan(0.5);
    }
  });

  it('is lost in the dust before the far ones alone: the gateway has none on it', () => {
    const byWay = [...nine].sort((a, b) => a.far - b.far);
    expect(byWay[0].dust).toBe(0);
    expect(nine.find(({ id }) => id === 'banterpacks')?.dust).toBe(0);
    expect(byWay[LINE_UP.length - 1].dust).toBeGreaterThan(0.5 * gateway.lineUp.dust);
    for (const { id, dust } of nine) expect(dust, id).toBeLessThanOrEqual(gateway.lineUp.dust);
  });
});
