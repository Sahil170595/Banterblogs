import * as THREE from 'three';
import { flagsOf } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { SEE_THROUGH } from '../../materials/seeThrough';

// Light that is drawn, not lit: flat shapes whose shader says how bright they
// are. Each is a function of where the probe is and of time.

export interface Glow<Uniforms> {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly uniforms: Uniforms;
}

/** Seen from both sides, never culled, and no part of shadow or occlusion. It is freed with the machine. */
export function createGlow<Uniforms extends Record<string, THREE.IUniform>>(
  materials: MachineMaterials,
  geometry: THREE.BufferGeometry,
  uniforms: Uniforms,
  vertexShader: string,
  fragmentShader: string,
): Glow<Uniforms> {
  const material = new THREE.ShaderMaterial({
    ...SEE_THROUGH,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader,
    fragmentShader,
  });
  const mesh = new THREE.Mesh(materials.own(geometry), materials.own(material));
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  flagsOf(mesh).noOcclusion = true;
  return { mesh, uniforms };
}

/** Separate quads. Every attribute lists its vertices, four to a quad and in order round it. */
export function quadGeometry(
  attributes: Readonly<Record<string, readonly (readonly number[])[]>>,
): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const [name, vertices] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(vertices.flat(), vertices[0].length));
  }
  const count = geometry.attributes.position.count / 4;
  const corners = [0, 1, 2, 0, 2, 3];
  geometry.setIndex(Array.from({ length: count }, (_, quad) => corners.map((corner) => quad * 4 + corner)).flat());
  return geometry;
}
