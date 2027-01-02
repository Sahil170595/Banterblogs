import * as THREE from 'three';
import { TAU, rng, type Vec2, type Vec3 } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { createGlow, quadGeometry, type Glow } from './glow';

// What makes the run fast: a flash at each gate, lamps that chase along the
// track, and hot ions that stream through the bore.

const { cos, sin, sqrt } = Math;

type Dial = THREE.IUniform<number>;

const FLASH_FRAGMENT = /* glsl */ `
uniform float t;
varying vec2 u;
varying float s, lit, z;
void main() {
  if ( lit <= 0.0 || s >= 1.0 ) discard;
  // as quick as a root, but for its start: that would be a leap
  float r = length( u ), a = atan( u.y, u.x ), e = 0.3 + 0.68 * s / sqrt( s + 0.01 ), w = 0.012 + 0.008 * s, q = ( r - e ) / w,
    i = exp( - q * q ) * ( 0.86 + 0.14 * sin( a * 5.0 + t * 9.0 ) );
  i *= lit * ( 1.0 - s ) * ( 1.0 - s ) * smoothstep( 1.0, 0.93, r ) * smoothstep( 0.9, 2.2, z );
  gl_FragColor = vec4( mix( vec3( 1.0, 0.22, 0.03 ), vec3( 1.0, 0.50, 0.19 ), i ) * i * 1.9, 0.014 );
}`;

/** A ring in the plane of every gate that runs outward as the probe goes through. k: how far each has run, and how much of its light it has, 0 to 1. */
export function createFlashes(
  materials: MachineMaterials,
  places: readonly number[],
  radius: number,
): Glow<{ k: THREE.IUniform<THREE.Vector2[]>; t: Dial }> {
  const corners: Vec2[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const position = places.flatMap((x) => corners.map(([u, v]): Vec3 => [x, v * radius, u * radius]));
  const q = places.flatMap((_, i) => corners.map(([u, v]): Vec3 => [u, v, i]));
  const vertex = /* glsl */ `
attribute vec3 q;
uniform vec2 k[${places.length}];
varying vec2 u;
varying float s, lit, z;
void main() {
  u = q.xy;
  s = k[ int( q.z ) ].x;
  lit = k[ int( q.z ) ].y;
  vec4 p = modelViewMatrix * vec4( position, 1.0 );
  z = - p.z;
  gl_Position = projectionMatrix * p;
}`;
  const uniforms = { k: { value: places.map(() => new THREE.Vector2()) }, t: { value: 0 } };
  return createGlow(materials, quadGeometry({ position, q }), uniforms, vertex, FLASH_FRAGMENT);
}

const CHASE_VERTEX = /* glsl */ `
varying vec2 u;
void main() {
  u = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

// where the lamps are too close together to draw one by one, they become an even line
const CHASE_FRAGMENT = /* glsl */ `
uniform float t, x, k;
varying vec2 u;
void main() {
  float s = u.x / 0.235, f = abs( fract( s ) - 0.5 ), w = fwidth( s ),
    dash = mix( smoothstep( 0.30 + w, 0.30 - w, f ), 0.6, clamp( w * 1.4, 0.0, 1.0 ) ),
    d = u.x - x, run = exp( - fract( u.x * 0.11 - t * 0.9 ) * 6.0 ), g = ( d - 1.2 ) / 1.7, near = exp( - g * g ),
    a = dash * ( 0.10 + ( 0.85 * run + 1.6 * near ) * k );
  gl_FragColor = vec4( mix( vec3( 1.0, 0.30, 0.05 ), vec3( 1.0, 0.64, 0.32 ), clamp( a, 0.0, 1.0 ) ) * a * 2.2, 0.02 );
}`;

/** A row of lamps along the track, as far to either side of its middle as `reach`. */
export interface LampRow {
  y: number;
  z: number;
  reach: number;
}

/** The rows light up ahead of the probe, which is at x, and ripple with time. */
export function createChase(
  materials: MachineMaterials,
  rows: readonly LampRow[],
): Glow<{ t: Dial; x: Dial; k: Dial }> {
  const HALF_WIDTH = 0.018;
  const position = rows.flatMap(({ y, z, reach }): Vec3[] => [
    [-reach, y, z - HALF_WIDTH],
    [reach, y, z - HALF_WIDTH],
    [reach, y, z + HALF_WIDTH],
    [-reach, y, z + HALF_WIDTH],
  ]);
  const uv = rows.flatMap(({ reach }): Vec2[] => [
    [-reach, 0],
    [reach, 0],
    [reach, 1],
    [-reach, 1],
  ]);
  const uniforms = { t: { value: 0 }, x: { value: 0 }, k: { value: 0 } };
  return createGlow(materials, quadGeometry({ position, uv }), uniforms, CHASE_VERTEX, CHASE_FRAGMENT);
}

const IONS_FRAGMENT = /* glsl */ `
varying float a, v, h;
void main() {
  float i = a * max( 1.0 - v * v, 0.0 ) * max( 1.0 - h, 0.0 );
  gl_FragColor = vec4( vec3( 1.0, 0.42, 0.12 ) * i * 1.5, 0.012 );
}`;

/** Each ion is a streak from A to B, turned to the lens; s is its place across the bore, its start and its speed. */
const ionsVertex = (from: number, to: number) => /* glsl */ `
attribute vec4 s;
uniform float t, k, x;
varying float a, v, h;
void main() {
  float L = ${(to - from).toFixed(3)}, at = ${from.toFixed(3)} + mod( s.z * L + t * ( 5.0 + 6.0 * s.w ), L ), len = 0.35 + 1.1 * s.w;
  vec4 A = modelViewMatrix * vec4( at, s.xy, 1.0 ), B = modelViewMatrix * vec4( at - len, s.xy, 1.0 );
  vec4 P = mix( A, B, position.x );
  vec2 d = B.xy / - B.z - A.xy / - A.z;
  d /= max( length( d ), 1e-5 );
  P.xy += vec2( - d.y, d.x ) * position.y * ( 0.0022 + 0.0007 * - P.z ) * ( 1.0 - 0.7 * position.x );
  float z = min( - A.z, - B.z ),
    e = smoothstep( 0.0, 1.6, at - ( ${from.toFixed(3)} ) ) * smoothstep( 0.0, 1.6, ${to.toFixed(3)} - at );
  h = position.x;
  a = k * e * smoothstep( 0.35, 1.1, z ) * smoothstep( 13.0, 5.0, z ) * ( 0.25 + 0.75 * s.w );
  v = position.y;
  gl_Position = projectionMatrix * P;
  if ( z < 0.2 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`;

/** Hot ions in the bore between two radii, always at speed, even when nobody scrolls. */
export function createIons(
  materials: MachineMaterials,
  count: number,
  [from, to]: Vec2,
  [inner, outer]: Vec2,
): Glow<{ t: Dial; k: Dial; x: Dial }> {
  const random = rng(5);
  const places = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const angle = random() * TAU;
    const r = sqrt(inner * inner + (outer * outer - inner * inner) * random());
    const start = random();
    const speed = random();
    places.set([r * cos(angle), r * sin(angle), start, speed], i * 4);
  }
  const streak = quadGeometry({
    position: [
      [0, -1, 0],
      [1, -1, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', streak.getAttribute('position'));
  geometry.setIndex(streak.getIndex());
  geometry.setAttribute('s', new THREE.InstancedBufferAttribute(places, 4));
  geometry.instanceCount = count;
  const uniforms = { t: { value: 0 }, k: { value: 0 }, x: { value: 0 } };
  return createGlow(materials, geometry, uniforms, ionsVertex(from, to), IONS_FRAGMENT);
}
