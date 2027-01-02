import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { nodeById } from '@/lib/ecosystem';
import type { FilmCounts } from '../facts';
import { packAssemblies, setDetail, unpackParts } from '../kit';
import { isInstanced } from '../kit/flags';
import { pinLayout } from '../layouts';
import { MACHINES } from '../machines';
import { HINGE } from '../machines/banterpacks/measures';
import { atJoint } from '../machines/chimeraMultiAgent/docking';
import { MODULES } from '../machines/chimeraMultiAgent/measures';
import { standInMaterials } from '../materials/standIns';

// What the first three machines do: the bridge lands, the furnace opens on a pin
// for every thousand measurements, the wheel closes.

const COUNTS: FilmCounts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
const IDS = ['banterpacks', 'banterhearts', 'chimera-multi-agent'] as const;
/** After its own action, or before it: when each of them is out of frame in its act. */
const OUT_OF_FRAME = { banterpacks: [1], banterhearts: [0, 1], 'chimera-multi-agent': [0] };

function standUp(id: (typeof IDS)[number], counts = COUNTS) {
  setDetail(0.5);
  const packed = packAssemblies(MACHINES[id].build({ detail: 0.5, counts }));
  return MACHINES[id].rig(unpackParts(packed), standInMaterials(), { counts, letters: null });
}

/** The copies made of `material`, `count` of them. */
function copiesOf(root: THREE.Object3D, material: string, count: number): THREE.InstancedMesh {
  const found: THREE.InstancedMesh[] = [];
  root.traverse((object) => {
    if (isInstanced(object) && object.name === material && object.count === count) found.push(object);
  });
  expect(found, `${count} copies in ${material}`).toHaveLength(1);
  return found[0];
}
function placeOf(copies: THREE.InstancedMesh, index: number): THREE.Matrix4 {
  const matrix = new THREE.Matrix4();
  copies.getMatrixAt(index, matrix);
  return matrix;
}
const positionOf = (matrix: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(matrix);

describe.each(IDS)('%s', (id) => {
  it('stands down in its act while it is out of frame, and never anywhere else', () => {
    for (const action of OUT_OF_FRAME[id]) {
      const rig = standUp(id);
      rig.update(action, 3);
      expect(rig.root.visible, 'before it is on stage').toBe(true);
      const stage = new THREE.Group().add(rig.root);
      expect(stage.children).toHaveLength(1);
      rig.update(0.5, 3);
      expect(rig.root.visible, 'half way').toBe(true);
      rig.root.scale.setScalar(0.7);
      rig.update(action, 3);
      expect(rig.root.visible, 'in the line-up').toBe(true);
      rig.root.scale.setScalar(1);
      rig.update(action, 3);
      expect(rig.root.visible, 'out of frame').toBe(false);
    }
  });
});

describe('banterpacks', () => {
  it('lowers its bridge from raised to level', () => {
    const rig = standUp('banterpacks');
    const bridge = rig.root.children.find(({ position }) => position.equals(new THREE.Vector3(...HINGE)));
    if (!bridge) throw new Error('nothing hangs on the hinge');
    rig.update(0, 0);
    expect(bridge.rotation.x).toBeLessThan(-0.5);
    rig.update(0.5, 0);
    expect(bridge.rotation.x).toBeCloseTo(0, 12);
  });
});

describe('banterhearts', () => {
  it('has a pin for every thousand measurements, however many there are', () => {
    for (const measurements of [900_000, MEASUREMENTS.COUNT, MEASUREMENTS.COUNT + 1000, 2_345_678]) {
      const count = Math.floor(measurements / 1000);
      const rig = standUp('banterhearts', { ...COUNTS, measurements });
      rig.update(1, 5);
      const [pins, tips] = [copiesOf(rig.root, 'steel', count), copiesOf(rig.root, 'tip', count)];
      expect(pins.count).toBe(pinLayout(measurements).pins.length);
      const places = new Set(Array.from({ length: count }, (_, i) => positionOf(placeOf(pins, i)).toArray().join()));
      expect(places.size, 'pins on top of each other').toBe(count);
      expect(tips.instanceMatrix.array).toEqual(pins.instanceMatrix.array);
      expect(Array.from(tips.instanceColor?.array ?? [NaN]).every(Number.isFinite)).toBe(true);
    }
  });

  it('has a wall behind its core that is seen from inside only, so that the near half never stands before the core', () => {
    const [[material, { attributes }]] = MACHINES.banterhearts.build({ detail: 1, counts: COUNTS }).liner.geometries();
    expect(material).toBe('steel');
    const outward = new THREE.Vector3();
    const faces = new THREE.Vector3();
    for (let i = 0; i < attributes.position.count; i++) {
      outward.fromBufferAttribute(attributes.position, i).setY(0);
      faces.fromBufferAttribute(attributes.normal, i).setY(0);
      expect(faces.dot(outward)).toBeLessThan(1e-6);
    }
  });

  it('slides its two sleeves apart by the same distance', () => {
    const rig = standUp('banterhearts');
    const heights = () => [0, 1].map((i) => positionOf(placeOf(copiesOf(rig.root, 'ceramic', 2), i)).y);
    rig.update(0, 0);
    expect(Math.max(...heights().map(Math.abs))).toBe(0);
    rig.update(1, 0);
    const [upper, lower] = heights();
    expect(upper).toBeGreaterThan(1.5);
    expect(lower).toBeCloseTo(-upper, 6);
  });
});

describe('chimera-multi-agent', () => {
  /** How far each tunnel's end is from the end of the neighbour's that it should meet. */
  function gaps(action: number): number[] {
    const rig = standUp('chimera-multi-agent');
    rig.update(action, 0);
    const tunnels = copiesOf(rig.root, 'steel', MODULES * 2);
    const end = (index: number) => positionOf(placeOf(tunnels, index).multiply(atJoint()));
    return Array.from({ length: MODULES }, (_, i) => end(i * 2).distanceTo(end(((i + 1) % MODULES) * 2 + 1)));
  }

  it('has a module for every agent that the site says there are', () => {
    const { blurb } = nodeById('chimera-multi-agent');
    expect(MODULES).toBe(Number(/(\d+)-agent/.exec(blurb)?.[1]));
  });

  it('joins every module to the next', () => {
    const SWUNG_OUT = 0.39;
    expect(Math.min(...gaps(SWUNG_OUT)), 'the tunnels are still in').toBeGreaterThan(1);
    expect(Math.max(...gaps(1))).toBeLessThan(1e-5);
  });
});
