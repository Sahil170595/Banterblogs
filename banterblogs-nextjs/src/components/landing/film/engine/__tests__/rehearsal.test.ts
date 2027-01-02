import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Machine } from '../../kit';
import { standInMaterials } from '../../materials/standIns';
import { Stage } from '../stage';

// A machine is drawn into a thumbnail before it is shown. The stage has to be
// as it was afterwards, above all when that fails.

// it photographs its rooms as it is made, which takes a GPU
vi.mock('../darkroom', () => ({ Darkroom: class {} }));

function setUp() {
  // nothing is drawn: the rehearsal's own draw is stood in for
  const renderer = { shadowMap: { needsUpdate: false } } as unknown as THREE.WebGLRenderer;
  const stage = new Stage(renderer, true);
  const onStage = new THREE.Group();
  stage.machines.add(onStage);
  const rig = new Machine('echo', {}, standInMaterials()).finish({ bounds: 4, update: () => {} });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  const folded = new THREE.Group();
  folded.visible = mesh.visible = false;
  rig.root.add(folded.add(mesh));
  const looks = () => [stage.hall, stage.machines, onStage, mesh, folded].map(({ visible }) => visible);
  return { stage, rig, mesh, looks };
}

describe('a rehearsal', () => {
  it('shows the machine to the GPU alone, and leaves everything as it was', () => {
    const { stage, rig, mesh, looks } = setUp();
    const before = looks();
    let during: boolean[] = [];
    vi.spyOn(stage.lights, 'rehearse').mockImplementation(() => void (during = looks()));
    stage.rehearse(rig, [mesh], false);
    expect(during).toEqual([true, true, false, true, true]);
    expect(looks()).toEqual(before);
    expect(rig.root.parent).toBe(stage.machines);
    expect(rig.root.visible).toBe(false);
  });

  it('leaves everything as it was when it fails, and the machine off the stage', () => {
    const { stage, rig, mesh, looks } = setUp();
    const before = looks();
    vi.spyOn(stage.lights, 'rehearse').mockImplementation(() => {
      throw new Error('no memory');
    });
    expect(() => stage.rehearse(rig, [mesh], false)).toThrow('no memory');
    expect(looks()).toEqual(before);
    expect(mesh.frustumCulled).toBe(true);
    expect(rig.root.parent).toBeNull();
  });
});
