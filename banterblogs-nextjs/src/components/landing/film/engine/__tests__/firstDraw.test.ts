import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { prepare, type Upcoming, withStandIn } from '../firstDraw';
import { Pass, PassRenderer } from '../hole/passes';
import { Stage } from '../stage';

// The first draw with a program, which has to be one that the browser keeps the program for (../firstDraw.ts).

// it photographs its rooms as it is made, which takes a GPU
vi.mock('../darkroom', () => ({ Darkroom: class {} }));

/** Corners as a shader gets them. */
const cornersOf = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
  Array.from({ length: attribute.count }, (_, i) => [attribute.getX(i), attribute.getY(i), attribute.getZ(i), attribute.getW(i)]);

describe('the triangle that every pass is drawn with', () => {
  it('has whole numbers for its corners, exact and not scaled down, four to each', () => {
    const drawn: THREE.Mesh[] = [];
    const renderer = { setRenderTarget: () => {}, render: (mesh: THREE.Mesh) => void drawn.push(mesh) };
    const pass = new Pass('void main() {}', {});
    new PassRenderer(renderer as unknown as THREE.WebGLRenderer, pass).draw(pass, null);
    const { position } = drawn[0].geometry.attributes;
    // floats look the same, and everything is compiled again on every visit
    expect(position.array).toBeInstanceOf(Int8Array);
    expect([position.itemSize, position.normalized]).toEqual([4, false]);
    expect(cornersOf(position)).toEqual([[-1, -1, 0, 1], [3, -1, 0, 1], [-1, 3, 0, 1]]);
  });
});

describe('what stands in for a mesh', () => {
  const standInOf = (mesh: THREE.Mesh<THREE.BufferGeometry>) => {
    let found: THREE.Mesh | undefined;
    withStandIn(mesh, (standIn) => void (found = standIn));
    if (!found) throw new Error('nothing was drawn');
    return found;
  };

  it('has the same material and the same attributes, all in whole numbers', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    mesh.receiveShadow = true;
    const standIn = standInOf(mesh);
    expect(standIn.material).toBe(mesh.material);
    expect(standIn.receiveShadow).toBe(true);
    expect(standIn.frustumCulled).toBe(false);
    expect(Object.keys(standIn.geometry.attributes)).toEqual(Object.keys(mesh.geometry.attributes));
    for (const { array, normalized } of Object.values(standIn.geometry.attributes)) {
      expect(array).toBeInstanceOf(Int8Array);
      expect(normalized).toBe(false);
    }
  });

  it('is one copy where there are copies, and in colours where those have some', () => {
    const copies = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 20);
    expect(standInOf(copies)).toMatchObject({ isInstancedMesh: true, count: 1, instanceColor: null });
    copies.setColorAt(0, new THREE.Color());
    expect((standInOf(copies) as THREE.InstancedMesh).instanceColor).not.toBeNull();
  });
});

describe('programs on their way to their first draw', () => {
  /** a queue that draws only when it is told to */
  const held = () => {
    const turns: (() => void)[] = [];
    const draw = (work: () => void) => new Promise<void>((resolve) => void turns.push(() => resolve(work())));
    return { turns, queue: { send: <T>(work: () => Promise<T>) => work(), draw } };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('draw when they are compiled, a few to a turn, and each once', async () => {
    const { turns, queue } = held();
    const drawn: number[] = [];
    const compiled: (() => void)[] = [];
    const all: Upcoming[] = Array.from({ length: 10 }, (_, i) => ({
      compile: () => new Promise<void>((resolve) => void (compiled[i] = resolve)),
      draw: () => void drawn.push(i),
    }));
    const done = vi.fn();
    const ready = prepare(all, queue).then(done);
    for (const i of [7, 2]) compiled[i]();
    await settle();
    turns.shift()?.();
    expect(drawn).toEqual([7, 2]);
    compiled.forEach((finish) => finish());
    await settle();
    expect(done).not.toHaveBeenCalled();
    while (turns.length) {
      const before = drawn.length;
      turns.shift()?.();
      expect(drawn.length - before).toBeGreaterThan(0);
      expect(drawn.length - before).toBeLessThanOrEqual(4);
    }
    await ready;
    expect([...drawn].sort((a, b) => a - b)).toEqual(all.map((_, i) => i));
  });
});

describe('the stage', () => {
  it('draws first with a mesh alone, and is then as it was', async () => {
    const program = {};
    const seen: THREE.Object3D[][] = [];
    const renderer = {
      shadowMap: { needsUpdate: false },
      properties: { get: () => ({ currentProgram: program }) },
      compileAsync: async () => {},
      setRenderTarget: () => {},
      setClearColor: () => {},
      clear: () => {},
      render: (scene: THREE.Scene) => void seen.push(scene.children.filter(({ visible, type }) => visible && !type.endsWith('Light'))),
    };
    const stage = new Stage(renderer as unknown as THREE.WebGLRenderer, true);
    const before = { children: [...stage.scene.children], shown: stage.scene.children.map(({ visible }) => visible) };
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const twin = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    await Promise.all([stage.compile(mesh), stage.compile(twin)]);
    expect(stage.isNew(mesh)).toBe(true);
    stage.drawFirst(mesh);
    const meshes = seen.flat().filter((one) => one instanceof THREE.Mesh && one.material === mesh.material);
    expect(meshes).toHaveLength(1);
    expect(seen.flat()).not.toContain(stage.machines);
    // the same program: one draw is enough
    expect([stage.isNew(mesh), stage.isNew(twin)]).toEqual([false, false]);
    expect(stage.scene.children).toEqual(before.children);
    expect(stage.scene.children.map(({ visible }) => visible)).toEqual(before.shown);
  });
});
