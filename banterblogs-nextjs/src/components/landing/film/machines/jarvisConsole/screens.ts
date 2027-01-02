import * as THREE from 'three';
import { flagsOf } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { SEE_THROUGH } from '../../materials/seeThrough';
import { SCREENS } from './room';
import { cellOf } from './screenArt';

// The faces of the screens: glass that opens from its middle line, and a
// picture whose blue channel says when each part of it moves.

// cell: which drawing. shape: width, height, kind (0 the chat, 1 the rest), number of the screen
const VERTEX = /* glsl */ `
attribute vec2 cell;
attribute vec4 shape;
uniform float on[${SCREENS.length}];
varying vec2 u, c;
varying vec4 s;
varying float k;
varying vec3 e;
void main() {
  u = uv;
  c = cell;
  s = shape;
  k = on[ int( shape.w ) ];
  vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  vec3 n = normalize( mat3( modelViewMatrix ) * mat3( instanceMatrix ) * vec3( 0.0, 0.0, 1.0 ) );
  e = vec3( abs( dot( n, normalize( p.xyz ) ) ) );
  gl_Position = projectionMatrix * p;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform float t;
varying vec2 u, c;
varying vec4 s;
varying float k;
varying vec3 e;
void main() {
  /* the pane: a rounded rectangle */
  vec2 q = abs( u - 0.5 ) * s.xy, r = vec2( 0.022 ), b = s.xy * 0.5 - r;
  float d = length( max( q - b, 0.0 ) ) + min( max( q.x - b.x, q.y - b.y ), 0.0 ) - r.x, w = fwidth( d ), body = smoothstep( w, - w, d );
  if ( body <= 0.0 ) discard;

  vec2 v = ( u - 0.5 ) * 1.06 + 0.5;
  vec3 i = texture2D( map, ( c + clamp( v, 0.002, 0.998 ) ) * 0.5 ).rgb;
  i *= step( 0.0, min( min( v.x, 1.0 - v.x ), min( v.y, 1.0 - v.y ) ) );
  float open = smoothstep( 0.0, 0.06, k * 1.1 - abs( u.y - 0.5 ) * 2.0 ), ink = i.r * i.r * 0.75 + i.r * 0.25,
    ph = i.b, moves = step( 0.03, ph );
  if ( s.z < 0.5 ) {
    /* the chat is written word by word, and starts again */
    float now = min( 1.05, fract( t / 11.0 ) * 1.5 );
    ink *= mix( 1.0, smoothstep( now + 0.012, now, ph ) * ( 1.0 + 1.2 * smoothstep( 0.05, 0.0, abs( ph - now ) ) ), moves );
  }
  else ink *= mix( 1.0, 0.5 + 1.5 * exp( - fract( t * 0.16 - ph ) * 7.0 ), moves );

  vec3 col = mix( mix( vec3( 1.0, 0.34, 0.09 ), vec3( 1.0, 0.60, 0.29 ), smoothstep( 0.1, 0.85, i.r ) ), vec3( 1.0, 0.18, 0.022 ), smoothstep( 0.05, 0.9, i.g ) ) * ink * 2.7;
  col += vec3( 0.0085, 0.0034, 0.0014 ) * ( 0.5 + 1.1 * u.y );
  float edge = smoothstep( 0.012, 0.0, abs( d + 0.004 ) ), glare = pow( max( 1.0 - e.x, 0.0 ), 3.0 );
  col = col * open + vec3( 1.0, 0.50, 0.20 ) * edge * ( 0.10 + 0.5 * glare )
    + vec3( 1.0, 0.55, 0.26 ) * smoothstep( 0.05, 0.0, abs( abs( u.y - 0.5 ) * 2.0 - k * 1.1 ) ) * step( k, 0.98 ) * step( 0.02, k ) * 1.2;
  gl_FragColor = vec4( col * body, 0.985 * body );
}`;

export interface ScreenFaces {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly uniforms: {
    map: THREE.IUniform<THREE.Texture>;
    /** seconds */
    t: THREE.IUniform<number>;
    /** how far each screen has come on, 0 to 1 */
    on: THREE.IUniform<number[]>;
  };
}

/** A unit square for each screen, to be placed by its instance matrix. */
export function createScreens(materials: MachineMaterials, art: THREE.Texture): ScreenFaces {
  const uniforms = { map: { value: art }, t: { value: 0 }, on: { value: SCREENS.map(() => 0) } };
  const material = materials.own(
    new THREE.ShaderMaterial({ ...SEE_THROUGH, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT }),
  );
  const cells = SCREENS.flatMap((_, i) => cellOf(i));
  const shapes = SCREENS.flatMap(({ width, height }, i) => [width, height, i === 0 ? 0 : 1, i]);
  const square = materials.own(new THREE.PlaneGeometry(1, 1));
  square.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 2));
  square.setAttribute('shape', new THREE.InstancedBufferAttribute(new Float32Array(shapes), 4));
  const mesh = new THREE.InstancedMesh(square, material, SCREENS.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.castShadow = mesh.receiveShadow = false;
  flagsOf(mesh).noOcclusion = true;
  return { mesh, uniforms };
}
