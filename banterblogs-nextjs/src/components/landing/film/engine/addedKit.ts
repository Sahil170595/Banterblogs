import type * as THREE from 'three';
import { isMesh, type Parts } from '../kit';

/**
 * The kit's data on the meshes a rig makes itself, which are not among the parts it was given, in the order they stand
 * in it. The worker works out their occlusion, and the page copies it in.
 */
export function addedKit(root: THREE.Object3D, parts: Parts): THREE.TypedArray[] {
  const given = new Set(Object.values(parts).flatMap((group) => group.map(([, geometry]) => geometry)));
  const added: THREE.TypedArray[] = [];
  root.traverse((object) => {
    if (!isMesh(object) || given.has(object.geometry)) return;
    const { kit } = object.geometry.attributes;
    if (kit) added.push(kit.array);
  });
  return added;
}
