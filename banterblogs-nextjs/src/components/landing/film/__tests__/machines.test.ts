import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { LOOPS, framesOf, picturesOf, roundOf } from '../../../../../scripts/film/loops.mjs';
import { clockOf } from '../engine/onward';
import type { FilmCounts } from '../facts';
import { packAssemblies, setDetail, unpackParts, type Detail } from '../kit';
import { flagsOf, isInstanced, isMesh } from '../kit/flags';
import { standInMaterials } from '../materials/standIns';
import { MACHINES, type MachineId } from '../machines';
import { LAYER_NAMES } from '../machines/chimeradroid/opening';
import { FLOOR } from '../machines/projectWyvern/common';
import { BlankCanvas } from './blankCanvas';

// A machine the way the worker makes it: modelled, packed, unpacked, stood up.

const COUNTS: FilmCounts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };

function standUp(id: MachineId, detail: Detail, counts = COUNTS) {
  setDetail(detail);
  const packed = packAssemblies(MACHINES[id].build({ detail, counts }));
  const rig = MACHINES[id].rig(unpackParts(packed), standInMaterials(), { counts, letters: null });
  rig.root.updateMatrixWorld(true);
  const meshes: THREE.Mesh<THREE.BufferGeometry>[] = [];
  rig.root.traverse((object) => {
    if (isMesh(object)) meshes.push(object);
  });
  return { packed, rig, meshes };
}

beforeAll(() => {
  vi.stubGlobal('OffscreenCanvas', BlankCanvas);
});

const finite = (array: ArrayLike<number>) => Array.from(array).every(Number.isFinite);

describe.each<MachineId>([
  'banterpacks',
  'banterhearts',
  'chimera-multi-agent',
  'jarvis-console',
  'chimeraforge',
  'echo',
  'chimeradroid',
  'project-wyvern',
  'this-site',
  'archive',
])('%s', (id) => {
  it.each<Detail>([1, 0.5])('is modelled and stands up at detail %s', (detail) => {
    const { packed, rig, meshes } = standUp(id, detail);
    for (const { group, material, position, index } of packed) {
      expect(finite(position), `${group}/${material}`).toBe(true);
      expect(Math.max(...new Set(index)), `${group}/${material}`).toBeLessThan(position.length / 3);
    }
    expect(rig.bounds).toBeGreaterThan(0);
    for (const mesh of meshes) expect(finite(mesh.matrixWorld.elements), mesh.name).toBe(true);
  });

  it('is the same at the same action and time, whatever it did in between', () => {
    const { rig, meshes } = standUp(id, 0.5);
    const picture = () => {
      rig.root.updateMatrixWorld(true);
      return meshes.map((mesh) => [
        mesh.visible,
        ...mesh.matrixWorld.elements,
        ...(isInstanced(mesh) ? mesh.instanceMatrix.array : []),
      ]);
    };
    rig.update(0.4, 12);
    const before = picture();
    rig.update(1, 20);
    expect(picture()).not.toEqual(before);
    rig.update(0.4, 12);
    expect(picture()).toEqual(before);
  });
});

describe.each<MachineId>(['this-site', 'archive'])('%s', (id) => {
  it('shows one plate for every report, however many there are', () => {
    for (const reports of [REPORTS.COUNT - 6, REPORTS.COUNT, REPORTS.COUNT + 1, REPORTS.COUNT + 30]) {
      const { meshes } = standUp(id, 0.5, { ...COUNTS, reports });
      const plates = meshes.filter((mesh) => isInstanced(mesh) && mesh.name === 'slab');
      expect(plates).toHaveLength(1);
      const [plate] = plates;
      if (!isInstanced(plate)) throw new Error('the plates are not copies');
      expect(plate.count).toBe(reports);
      expect(finite(plate.instanceMatrix.array)).toBe(true);
      const places = new Set(
        Array.from({ length: reports }, (_, i) => plate.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15).join()),
      );
      expect(places.size, 'plates on top of each other').toBe(reports);
    }
  });
});

describe('light and shadow', () => {
  it('leaves lamps and see-through parts out of both', () => {
    const { meshes } = standUp('this-site', 0.5);
    for (const mesh of meshes) {
      const isLamp = ['lamp', 'seam', 'tip'].includes(mesh.name);
      if (isLamp) expect(flagsOf(mesh).noOcclusion, mesh.name).toBe(true);
      expect(mesh.castShadow, mesh.name).toBe(!isLamp && !(mesh.material as THREE.Material).transparent);
    }
  });
});

describe('chimeradroid', () => {
  const shown = (mesh: THREE.Object3D | null): boolean => !mesh || (mesh.visible && shown(mesh.parent));
  const SHUT = 0.3;
  const OPEN = 0.65;

  it('draws its inside only once it is open', () => {
    const { rig, meshes } = standUp('chimeradroid', 0.5);
    const board = meshes.find(({ name }) => name === 'circuit');
    if (!board) throw new Error('there is no board');
    for (const action of [0, SHUT, OPEN, 1, SHUT]) {
      rig.update(action, 0);
      expect(shown(board), `the board at ${action}`).toBe(action > SHUT);
    }
  });

  it('leaves its dock behind for the roll call, where the film draws everything smaller', () => {
    const { rig, meshes } = standUp('chimeradroid', 0.5);
    const inView = () => {
      rig.update(0, 0);
      return new Set(meshes.filter(shown).map(({ parent }) => parent?.uuid)).size;
    };
    new THREE.Scene().add(rig.root);
    const atHome = inView();
    rig.root.scale.setScalar(0.5);
    expect(inView()).toBeLessThan(atHome);
  });

  it('carries every layer on a carriage of its own', () => {
    const { rig, meshes } = standUp('chimeradroid', 0.5);
    const glass = meshes.find(({ name }) => name === 'pane');
    const rows = meshes.filter(isInstanced).filter(({ count }) => count === LAYER_NAMES.length);
    expect(rows.length).toBeGreaterThan(0);
    const front = () => rows[0].instanceMatrix.array[14];
    rig.update(SHUT, 0);
    const before = { carriage: front(), glass: glass?.parent?.position.z ?? 0 };
    rig.update(OPEN, 0);
    expect(front() - before.carriage).toBeCloseTo((glass?.parent?.position.z ?? 0) - before.glass, 5);
  });
});

describe('project-wyvern', () => {
  it('keeps its feet on the deck until its legs are out, and then climbs', () => {
    const { rig, meshes } = standUp('project-wyvern', 0.5);
    // of everything that is there four times, the feet reach furthest down
    const lowest = () => {
      rig.root.updateMatrixWorld(true);
      const bottoms = meshes.filter(isInstanced).map((copies) => {
        copies.computeBoundingBox();
        return new THREE.Box3().setFromObject(copies).min.y;
      });
      return Math.min(...bottoms);
    };
    for (const action of [0, 0.2, 0.3, 0.36]) {
      rig.update(action, 3);
      expect(lowest(), `at ${action}`).toBeCloseTo(FLOOR);
    }
    rig.update(1, 3);
    expect(lowest()).toBeGreaterThan(FLOOR + 1);
  });

  it('has its rotors turn one way, and as fast as ever, all through a loop', () => {
    const { rig, meshes } = standUp('project-wyvern', 0.5);
    const clock = standInMaterials().uniforms.kClock.value;
    const loop = LOOPS['project-wyvern'];
    const HOVERS = 0.5;
    const at = (index: number) => {
      const [{ time }] = picturesOf(loop, index);
      clock.set(...clockOf(time, roundOf(loop, index)));
      rig.update(HOVERS, time);
      return meshes.filter(isInstanced).map(({ instanceMatrix }) => new THREE.Matrix4().fromArray(instanceMatrix.array));
    };
    const turnOf = (from: THREE.Matrix4, to: THREE.Matrix4) => {
      const { elements } = from.clone().invert().multiply(to);
      return Math.atan2(elements[8], elements[0]);
    };
    const first = at(0);
    const second = at(1);
    // the feet sway, but only a rotor is round by a radian in one frame
    const turning = first.flatMap((matrix, i) => (Math.abs(turnOf(matrix, second[i])) > 1 ? [i] : []));
    expect(turning.length).toBeGreaterThan(0);
    const step = turnOf(first[turning[0]], second[turning[0]]);
    let before = first;
    for (let index = 1; index <= framesOf(loop); index++) {
      const now = at(index);
      for (const i of turning) expect(turnOf(before[i], now[i]), `in frame ${index}`).toBeCloseTo(step, 3);
      before = now;
    }
    for (const i of turning) expect(turnOf(first[i], before[i]), 'where it began').toBeCloseTo(0, 3);
  });
});
