import * as THREE from 'three';
import { vi } from 'vitest';
import type { SystemId } from '@/lib/ecosystem';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { shadowFrom } from '../engine/galaxy/sagittarius';
import { LensFlight } from '../engine/lensFlight';
import { LINE_UP, LineUpOrbit } from '../engine/lineUp';
import { CameraPath, type Fit } from '../engine/path';
import { timedAct } from '../engine/timeline';
import { packAssemblies, setDetail, unpackParts, type Rig } from '../kit';
import { isInstanced, isMesh } from '../kit/flags';
import { MACHINES } from '../machines';
import { standInMaterials } from '../materials/standIns';
import { BlankCanvas } from './blankCanvas';

const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };

/** The nine as they are modelled, without a GPU, on a stage of their own: a machine that is on none shows all of its parts. */
export function standInRigs(): Map<SystemId, Rig> {
  vi.stubGlobal('OffscreenCanvas', BlankCanvas);
  setDetail(0.5);
  const stage = new THREE.Group();
  return new Map(
    LINE_UP.map((id) => {
      const parts = unpackParts(packAssemblies(MACHINES[id].build({ detail: 0.5, counts })));
      const rig = MACHINES[id].rig(parts, standInMaterials(), { counts, letters: null });
      stage.add(rig.root);
      return [id, rig];
    }),
  );
}

/** every point of what is seen of a machine; its light and its glass may reach further */
export function eachPoint(object: THREE.Object3D, visit: (point: THREE.Vector3) => void): void {
  if (!object.visible) return;
  if (isMesh(object) && !(object.material as THREE.Material).transparent) {
    const { position } = object.geometry.attributes;
    const [point, matrix] = [new THREE.Vector3(), new THREE.Matrix4()];
    for (let copy = 0; copy < (isInstanced(object) ? object.count : 1); copy++) {
      if (isInstanced(object)) object.getMatrixAt(copy, matrix);
      matrix.premultiply(object.matrixWorld);
      for (let i = 0; i < position.count; i++) visit(point.fromBufferAttribute(position, i).applyMatrix4(matrix));
      matrix.identity();
    }
  }
  for (const child of object.children) eachPoint(child, visit);
}

/** The camera at u in a window with the machines where they are then, and the way to the hole. */
export function filmOf(rigs: ReadonlyMap<SystemId, Rig>, [width, height]: readonly [width: number, height: number, queried?: number], fit: Fit) {
  const aspect = width / height;
  const [path, lineUp, flight, camera] = [new CameraPath(), new LineUpOrbit(), new LensFlight(), new THREE.PerspectiveCamera()];
  path.layout(aspect, fit);
  lineUp.layout(aspect, path);
  flight.layout(aspect, path, timedAct('this-site').at(0));
  return (u: number) => {
    path.pose(camera, u);
    const toCore = flight.coreFor(u, camera);
    lineUp.fly(camera, toCore, u);
    for (const [id, rig] of rigs) {
      const stands = lineUp.standingAt(id, u, rig.root.position);
      if (!stands) throw new Error(`${id} is not there at ${u}`);
      rig.root.rotation.y = stands.heading;
      rig.root.scale.setScalar(stands.scale);
      rig.update(stands.action, 12);
      rig.root.updateMatrixWorld(true);
    }
    return { camera, toCore, disc: shadowFrom(flight.at(u, camera).from?.length() ?? NaN) };
  };
}
