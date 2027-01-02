import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { SystemId } from '@/lib/ecosystem';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { actById } from '../../acts';
import { Cast } from '../engine/cast';
import { placeOf } from '../engine/light';
import { LineUpOrbit } from '../engine/lineUp';
import { CameraPath } from '../engine/path';
import { actAt, timedAct } from '../engine/timeline';
import { packAssemblies, setDetail, unpackParts, type Rig } from '../kit';
import { isInstanced, isMesh } from '../kit/flags';
import { MACHINES } from '../machines';
import { DISHES } from '../machines/echo';
import { standInMaterials } from '../materials/standIns';
import { BlankCanvas } from './blankCanvas';

// A machine is put on the stage at one moment of the scroll, and nobody may see
// that: Echo's mast while the lens looks past it, the handset while one of
// Echo's dishes hides it. That dish has gaps between its panels, so the handset
// is dark when it comes, and its light comes up behind it. Measured on the
// machines as they are modelled.

const SHAPES = [
  ['a laptop', 1440 / 900],
  ['a flat laptop', 1280 / 720],
  ['a very wide screen', 2560 / 1080],
  ['a small window', 1024 / 768],
  ['a square one', 1],
  ['a tablet', 820 / 1180],
  ['a phone', 390 / 844],
] as const;
/** The dish that the lens leaves Echo behind. */
const COVER = 1;
const PETALS = 16;
/** The ends of its petals are at least so far out, of the farthest. */
const RIM_SHARE = 0.97;
/** s: the ambient time, in which the dishes turn a little */
const MOMENTS = [2, 9, 16, 23];
/** every so many points of a machine are looked at */
const SPARSE = 29;
/** to either side of the moment itself, in u: as much as the spring of the scroll leaves between two frames there */
const AROUND = 0.002;
/** The handset is looked at so many times while its light comes up. */
const LOOKS = 4;
/** What of its light may come from one frame to the next, as a share of all of it; and what is as good as none. */
const MOST_LIGHT = 0.1;
const DARK = 1e-3;

function modelled(id: SystemId): Rig {
  const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
  const parts = unpackParts(packAssemblies(MACHINES[id].build({ detail: 0.5, counts })));
  return MACHINES[id].rig(parts, standInMaterials(), { counts, letters: null });
}

function standUp(id: SystemId) {
  const rig = modelled(id);
  rig.root.applyMatrix4(placeOf(timedAct(id)).frame);
  /** the machine's own points at u, in the world: all of it, or only the petals of the cover */
  return (u: number, time: number, cover = false): THREE.Vector3[] => {
    const act = timedAct(id);
    const [starts, ends] = act.scene.machine?.action ?? [0, 1];
    rig.update(THREE.MathUtils.clamp((u - act.at(starts)) / ((ends - starts) * act.length), 0, 1), time);
    rig.root.updateMatrixWorld(true);
    const cloud: THREE.Vector3[] = [];
    const place = new THREE.Matrix4();
    const own = new THREE.Matrix4();
    rig.root.traverse((object) => {
      if (!isMesh(object) || !object.visible || !object.geometry.attributes.position) return;
      const { position } = object.geometry.attributes;
      const count = isInstanced(object) ? object.count : 1;
      // no other part of Echo is there so many times
      if (cover && count !== DISHES.length * PETALS) return;
      const [first, last] = cover ? [COVER * PETALS, (COVER + 1) * PETALS] : [0, count];
      for (let instance = first; instance < last; instance++) {
        place.copy(object.matrixWorld);
        if (isInstanced(object)) {
          object.getMatrixAt(instance, own);
          place.multiply(own);
        }
        for (let i = 0; i < position.count; i += cover ? 1 : SPARSE) {
          cloud.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(place));
        }
      }
    });
    return cloud;
  };
}

const machines = new Map<SystemId, ReturnType<typeof standUp>>();
const pointsOf = (id: SystemId, u: number, time: number, cover = false) => {
  const points = machines.get(id);
  if (!points) throw new Error(`"${id}" was not stood up`);
  return points(u, time, cover);
};
/** When it comes on stage, and when all of its light is there. */
const entersAt = (id: SystemId) => {
  const act = timedAct(id);
  if (!act.scene.machine) throw new Error(`"${id}" is never on stage`);
  const { seen, wakes = seen[0] } = act.scene.machine;
  return { enters: act.at(seen[0]), isLit: act.at(wakes) };
};
beforeAll(() => {
  vi.stubGlobal('OffscreenCanvas', BlankCanvas);
  setDetail(0.5);
  for (const id of ['echo', 'chimeradroid'] as const) machines.set(id, standUp(id));
});

describe.each(SHAPES)('on %s', (_, aspect) => {
  const path = new CameraPath();
  path.layout(aspect);
  const camera = new THREE.PerspectiveCamera(50, aspect, 0.05, 400);
  const frustum = new THREE.Frustum();
  const look = (u: number) => {
    path.pose(camera, u);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };

  it('has the mast out of the picture when it comes on stage, and well after the accelerator stood before its words', () => {
    const { enters } = entersAt('echo');
    expect(enters).toBeGreaterThan(timedAct('chimeraforge').caption[1]);
    for (const u of [enters - AROUND, enters + AROUND]) {
      look(u);
      expect(pointsOf('echo', u, MOMENTS[0]).filter((at) => frustum.containsPoint(at))).toHaveLength(0);
    }
  });

  it("has the handset behind Echo's dish, or out of the picture, from when it comes on stage until all its light is there", () => {
    const { enters, isLit } = entersAt('chimeradroid');
    const [from, to] = [enters - AROUND, isLit + AROUND];
    let isThere = false;
    for (const u of Array.from({ length: LOOKS }, (_look, i) => from + ((to - from) * i) / (LOOKS - 1))) {
      look(u);
      const inPicture = pointsOf('chimeradroid', u, 0).filter((at) => frustum.containsPoint(at));
      isThere ||= inPicture.length > 0;
      for (const time of MOMENTS) {
        const dish = rimOf(pointsOf('echo', u, time, true));
        const eye = camera.position;
        const isHidden = (at: THREE.Vector3) => {
          const way = at.clone().sub(eye);
          const meets = dish.centre.clone().sub(eye).dot(dish.normal) / way.dot(dish.normal);
          return meets > 0 && meets < 1 && eye.clone().addScaledVector(way, meets).distanceTo(dish.centre) < dish.radius;
        };
        expect(inPicture.filter((at) => !isHidden(at)), `at ${u}, ${time} s`).toHaveLength(0);
      }
    }
    expect(isThere, 'some of it is where the dish is').toBe(true);
  });
});

describe("the handset, through the gaps of Echo's dish", () => {
  it('is dark when it comes on stage, and its light comes up by degrees', () => {
    const rig = modelled('chimeradroid');
    new THREE.Group().add(rig.root);
    const cast = new Cast(new LineUpOrbit(), true);
    cast.rigs.set('chimeradroid', rig);
    const path = new CameraPath();
    path.layout(SHAPES[0][1]);
    const camera = new THREE.PerspectiveCamera();
    const lightsAt = (u: number): number[] => {
      path.pose(camera, u);
      cast.place({ camera, u, time: 0, act: actAt(u), height: 900, density: 1, caster: null });
      return rig.root.visible ? lightsOf(rig) : [];
    };
    const { enters, isLit } = entersAt('chimeradroid');
    const all = lightsAt(isLit + AROUND);
    expect(Math.min(...all)).toBeGreaterThan(DARK);
    const { rest } = actById('chimeradroid');
    expect(all[0], 'of the light that falls on it').toBe(lightsAt(rest)[0]);
    let before = all.map(() => 0);
    expect(lightsAt(enters - AROUND)).toEqual([]);
    for (let u = enters; u < isLit + AROUND; u += AROUND) {
      const lights = lightsAt(u + 1e-9);
      for (const [i, light] of lights.entries()) expect((light - before[i]) / all[i], `light ${i} at ${u}`).toBeLessThan(MOST_LIGHT);
      if (u === enters) expect(Math.max(...lights)).toBeLessThan(DARK);
      before = lights;
    }
  });
});

/** The light that falls on it, its windows', and that of everything that shines by itself. */
function lightsOf({ root, materials }: Rig): number[] {
  const { kStage, kWinPower } = materials.uniforms;
  const shining = new Set<THREE.Material>();
  root.traverse((object) => {
    if (isMesh(object)) for (const material of [object.material].flat()) shining.add(material);
  });
  const own = [...shining].flatMap((material) => {
    if (material instanceof THREE.MeshBasicMaterial) return [Math.max(...material.color.toArray())];
    return material instanceof THREE.ShaderMaterial ? [Number(material.uniforms.on.value)] : [];
  });
  return [kStage.value, kWinPower.value, ...own];
}

/** The circle that the ends of a dish's petals make. */
function rimOf(petals: readonly THREE.Vector3[]) {
  const mean = (points: readonly THREE.Vector3[]) =>
    points.reduce((sum, at) => sum.add(at), new THREE.Vector3()).divideScalar(points.length);
  // it turns a little round its hub: the way it faces is from there to the middle of its rim
  const middle = mean(petals);
  const farthest = Math.max(...petals.map((at) => at.distanceTo(middle)));
  const ends = petals.filter((at) => at.distanceTo(middle) > farthest * RIM_SHARE);
  const centre = mean(ends);
  const normal = new THREE.Vector3();
  for (const [i, at] of ends.entries()) {
    const other = ends[(i + Math.floor(ends.length / 4)) % ends.length];
    const across = at.clone().sub(centre).cross(other.clone().sub(centre));
    normal.addScaledVector(across, Math.sign(across.dot(centre.clone().sub(middle))) || 1);
  }
  return { centre, normal: normal.normalize(), radius: mean(ends.map((at) => new THREE.Vector3(at.distanceTo(centre), 0, 0))).x };
}
