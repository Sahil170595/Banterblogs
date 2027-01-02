import * as THREE from 'three';
import { isInstanced } from '../kit';
import type { ProgramQueue } from './programQueue';

// The first draw with a program. It is done out of sight, and in such a way that the browser keeps the program for the
// next visit. Chrome on Windows puts one on the disk for certain only when a draw has made its driver compile a part of
// it once more; of what was compiled before its first draw, as everything is here, it loses much when it is closed, and
// the slowest above all. Every vertex shader is compiled for numbers that come as floats. So the first draw hands it
// whole numbers, which are just as exact: the shader is compiled for those too, mostly in 5 to 30 ms, and the program is
// kept. With floats here everything works as well, but on the first visit after the browser was closed up to half of the
// film is compiled again.

/** One triangle over a whole target. w is what a vec3 leaves out, and is there because D3D has no bytes by threes. */
const CORNERS = [-1, -1, 0, 1, 3, -1, 0, 1, -1, 3, 0, 1];

export const wholeCorners = () => new THREE.BufferAttribute(new Int8Array(CORNERS), 4);

/** What stands in for this geometry at a first draw. It has the same attributes, which is all that a program knows of it. */
export function wholeLike({ attributes }: THREE.BufferGeometry): THREE.BufferGeometry {
  const corners = wholeCorners();
  const like = new THREE.BufferGeometry();
  for (const name of Object.keys(attributes)) like.setAttribute(name, corners);
  return like;
}

/** Calls `draw` with what stands in for a mesh: one triangle of the same material, and one copy of it if that has copies. */
export function withStandIn(mesh: THREE.Mesh<THREE.BufferGeometry>, draw: (standIn: THREE.Mesh) => void): void {
  const geometry = wholeLike(mesh.geometry);
  const copies = isInstanced(mesh) ? new THREE.InstancedMesh(geometry, mesh.material, 1) : null;
  if (isInstanced(mesh) && mesh.instanceColor) copies?.setColorAt(0, new THREE.Color());
  const standIn = copies ?? new THREE.Mesh(geometry, mesh.material);
  standIn.frustumCulled = false;
  standIn.receiveShadow = mesh.receiveShadow;
  try {
    draw(standIn);
  } finally {
    geometry.dispose();
    copies?.dispose();
  }
}

/** A program on its way to its first draw. */
export interface Upcoming {
  compile(): Promise<unknown>;
  draw(): void;
}

/** First draws to a turn of the queue: each may keep the GPU process for 30 ms, and after a turn the GPU is waited for. */
const TO_A_TURN = 4;

/** Compiles them all, and draws once with each as soon as it is there. */
export async function prepare(all: readonly Upcoming[], { send, draw }: Pick<ProgramQueue, 'send' | 'draw'>): Promise<void> {
  /** compiled, and not yet drawn with */
  let next: Upcoming[] = [];
  let turn = Promise.resolve();
  const inTurn = (one: Upcoming) => {
    if (next.length % TO_A_TURN === 0) {
      const some: Upcoming[] = (next = []);
      turn = draw(() => {
        // whoever is compiled from here on needs another turn
        if (next === some) next = [];
        for (const each of some) each.draw();
      });
    }
    next.push(one);
    return turn;
  };
  await Promise.all(
    all.map(async (one) => {
      await send(() => one.compile());
      await inTurn(one);
    }),
  );
}
