import * as THREE from 'three';
import { HALF_PI, flagsOf } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { SEE_THROUGH } from '../../materials/seeThrough';

// A turning rotor: what a shutter makes of blades. A disc that goes round, and
// whose shine stands still.

const VERTEX = /* glsl */ `
varying vec2 u;
varying vec3 w;
void main() {
  u = position.xz;
  vec4 q = modelMatrix * instanceMatrix * vec4( position, 1.0 );
  vec3 o = ( modelMatrix * instanceMatrix * vec4( 0.0, position.y, 0.0, 1.0 ) ).xyz;
  w = q.xyz - o;
  gl_Position = projectionMatrix * viewMatrix * q;
}`;

const FRAGMENT = /* glsl */ `
uniform float k, n, r0, r1;
uniform vec3 lamp;
varying vec2 u;
varying vec3 w;
void main() {
  float r = length( u ), q = ( r - r0 ) / ( r1 - r0 ), a = atan( u.y, u.x ) / 6.2831853 * n, trail = fract( a ),
    width = mix( 0.1, 1.0, smoothstep( 0.05, 0.75, k ) );
  float blade = smoothstep( width, width * 0.35, trail ) * smoothstep( 0.0, 0.03, trail ), full = smoothstep( 0.55, 1.0, k ),
    cover = mix( blade, 0.62 + 0.38 * blade, full ) * smoothstep( 0.0, 0.05, q ) * smoothstep( 1.0, 0.985, q );
  float face = dot( normalize( w ), lamp ), shine = pow( abs( face ), 14.0 ) + 0.35 * pow( abs( face ), 3.0 ), rings = 0.95 + 0.05 * sin( q * 23.0 );
  float dark = k * cover * mix( 0.55, 0.40, full ), tip = smoothstep( 0.90, 0.93, q ) * smoothstep( 0.985, 0.97, q );
  vec3 c = vec3( 0.30, 0.20, 0.13 ) * dark * ( 0.25 + 1.9 * shine * rings ) + vec3( 1.5, 0.36, 0.07 ) * tip * k * cover * 0.85;
  gl_FragColor = vec4( c, dark );
}`;

export interface RotorSmear {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 0 the blades stand still, 1 full speed */
  spin: THREE.IUniform<number>;
}

export interface RotorSmearOptions {
  /** as many as the rotor has */
  blades: number;
  inner: number;
  outer: number;
}

/** Where the light on the discs comes from, in the world. */
const LAMP = new THREE.Vector3(-0.7, 0, 0.7).normalize();
/** Drawn after the solid parts, and before the dust. */
const RENDER_ORDER = 3;

/** `count` discs that turn with their instance matrices. */
export function rotorSmear(
  materials: MachineMaterials,
  count: number,
  { blades, inner, outer }: RotorSmearOptions,
): RotorSmear {
  const spin = { value: 0 };
  const material = materials.own(
    new THREE.ShaderMaterial({
      ...SEE_THROUGH,
      side: THREE.DoubleSide,
      uniforms: {
        k: spin,
        n: { value: blades },
        r0: { value: inner },
        r1: { value: outer },
        lamp: { value: LAMP },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    }),
  );
  const disc = new THREE.RingGeometry(inner, outer, 64, 1).rotateX(-HALF_PI);
  const mesh = new THREE.InstancedMesh(disc, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER;
  flagsOf(mesh).noOcclusion = true;
  return { mesh, spin };
}
