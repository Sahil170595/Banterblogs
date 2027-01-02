import type * as THREE from 'three';

// Notes that the kit leaves on meshes and geometries for the occlusion, the
// stage and the film to read. They live in three's userData, which is untyped:
// this is the one place that says what is in it.

export interface MeshFlags {
  /** neither shades anything nor is shaded, when the occlusion is worked out */
  noOcclusion?: boolean;
  /** casts a shadow whenever its machine is the one in the key light */
  castsShadow?: boolean;
}
export const flagsOf = (mesh: THREE.Object3D): MeshFlags => mesh.userData;

export interface GeometryFlags {
  /** how much of the index is the full version; what follows it is the far one (farIndex.ts) */
  full?: number;
}
export const geometryFlagsOf = (geometry: THREE.BufferGeometry): GeometryFlags => geometry.userData;

export const isMesh = (object: THREE.Object3D): object is THREE.Mesh<THREE.BufferGeometry> =>
  (object as Partial<THREE.Mesh>).isMesh === true;
export const isInstanced = (object: THREE.Object3D): object is THREE.InstancedMesh<THREE.BufferGeometry> =>
  (object as Partial<THREE.InstancedMesh>).isInstancedMesh === true;
