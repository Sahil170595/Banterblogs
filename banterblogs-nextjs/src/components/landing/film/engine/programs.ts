import * as THREE from 'three';
import type { FilmCounts } from '../facts';
import { adoptGeometry, isInstanced } from '../kit';
import { NOISE_SIZE } from '../kit/noise';
import { atlasLayout } from '../layouts';
import { createMaterials } from '../materials/createMaterials';
import type { MaterialKey } from '../materials/keys';
import { plateLightMaterial } from '../materials/plateLight';
import type { ProgramQueue } from './programQueue';
import type { Stage } from './stage';
import type { Held, Temporary } from './temporary';

// Compiles every program of the film ahead, on a stand-in for each surface,
// while the workers are still modelling. A program is known by its surface, by
// whether it draws copies, and by whether those are tinted, so a tiny triangle
// in the film's own light is enough; the machines then find theirs ready. One
// that is missing here is no error: the loader compiles what a machine still
// needs when it arrives.

type Drawn = 'one' | 'copies' | 'tinted';

const SURFACES: readonly (readonly [MaterialKey, readonly Drawn[]])[] = [
  ['hull', ['one', 'copies']],
  ['dark', ['one', 'copies']],
  ['steel', ['one', 'copies']],
  ['copper', ['one', 'copies']],
  ['black', ['one', 'copies']],
  ['glassy', ['one']],
  ['ember', ['one']],
  ['dish', ['one', 'copies']],
  ['page', ['copies']],
  ['slab', ['one', 'copies']],
  ['lamp', ['one', 'copies']],
  ['seam', ['one', 'copies', 'tinted']],
  ['tip', ['tinted']],
];
/** Which sides the shadow pass draws, for solid and for thin things. */
const SHADOW_SIDES = [THREE.BackSide, THREE.DoubleSide];

/** Maps of one pixel in the shape of the real ones, which is all that a program depends on. */
function blankMaps() {
  const pixel = new Uint8Array(4);
  const noise = () => new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  const panel = { relief: pixel, windows: pixel, res: 1, size: 1 };
  return {
    noise: { noise: noise(), slope: noise() },
    hull: panel,
    dark: panel,
    page: { relief: pixel, res: [1, 1] as const },
  };
}

export interface ProgramOptions {
  stage: Stage;
  /** the materials of a small GPU */
  lite: boolean;
  counts: FilmCounts;
  temporary: Temporary;
  queue: ProgramQueue;
}

/** What decides, of all that differs between the film's meshes, which program one is drawn with. */
function programOf(mesh: THREE.Mesh<THREE.BufferGeometry>): string {
  const materials = [mesh.material].flat().map(({ uuid }) => uuid);
  const copies = isInstanced(mesh) ? ['copies', mesh.instanceColor ? 'tinted' : ''] : [];
  return [...materials, ...copies, ...Object.keys(mesh.geometry.attributes).sort()].join();
}

/** Compiles what these meshes are drawn with, each program in its turn. */
export async function compileMeshes(
  meshes: Iterable<THREE.Mesh<THREE.BufferGeometry>>,
  stage: Pick<Stage, 'compile'>,
  { send }: ProgramQueue,
): Promise<void> {
  const each = new Map<string, THREE.Mesh>();
  for (const mesh of meshes) each.set(programOf(mesh), mesh);
  await Promise.all([...each.values()].map((mesh) => send(() => stage.compile(mesh))));
}

/** Resolves when all are compiled. The stand-ins must be kept until the machines have taken over their programs. */
export async function compilePrograms({ stage, lite, counts, temporary, queue }: ProgramOptions): Promise<Held> {
  const materials = createMaterials({ maps: blankMaps(), lite, environment: () => stage.environmentShape });
  const set = materials.createSet();
  const standIns: THREE.Mesh<THREE.BufferGeometry>[] = [];
  const geometry = adoptGeometry(new THREE.PlaneGeometry(0.1, 0.1));
  geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(2), 2));
  const own: THREE.Material[] = [];
  const copies: THREE.InstancedMesh[] = [];

  const add = (material: THREE.Material, drawn: Drawn) => {
    const mesh = drawn === 'one' ? new THREE.Mesh(geometry, material) : new THREE.InstancedMesh(geometry, material, 1);
    if (mesh instanceof THREE.InstancedMesh) {
      if (drawn === 'tinted') mesh.setColorAt(0, new THREE.Color());
      mesh.setMatrixAt(0, new THREE.Matrix4());
      mesh.frustumCulled = false;
      copies.push(mesh);
    }
    mesh.receiveShadow = !material.transparent;
    standIns.push(mesh);
  };
  for (const [key, ways] of SURFACES) for (const drawn of ways) add(set.surface(key), drawn);
  const letters = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  add(set.lettering(letters, atlasLayout(counts.reports)), 'copies');
  // a program is its source, so any shape of plate stands for the archive's
  const light = plateLightMaterial({ width: 1, length: 1, radius: 0, inset: 0, half: 1 });
  own.push(light);
  add(light, 'copies');
  for (const side of SHADOW_SIDES) {
    const material = new THREE.MeshDepthMaterial({ side });
    own.push(material);
    add(material, 'one');
    add(material, 'copies');
  }

  const held = temporary.hold(() => {
    for (const mesh of copies) mesh.dispose();
    geometry.dispose();
    for (const material of own) material.dispose();
    materials.dispose();
  });
  const [room] = await Promise.all([stage.warm(queue), stage.prepare([...standIns, stage.links.mesh], queue)]);
  own.push(...room);
  return held;
}
