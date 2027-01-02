import * as THREE from 'three';
import { COME_BY } from '../../engine/onward';
import { TAU, rng, type Vec3 } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import type { MetalMaterial } from '../../materials/metal';
import { patchShader } from '../../materials/metalShader';
import { createGlow, quadGeometry, type Glow } from './glow';

// The light the probe carries: a lamp that slides over the gates as it passes
// them, and the wake behind it.

const { cos, sin } = Math;

/** One moving lamp: its place in the world, and its light. */
export interface Lamp {
  at: THREE.IUniform<THREE.Vector3>;
  glow: THREE.IUniform<THREE.Color>;
}

const LAMP_PARS = 'uniform vec3 pAt, pGlow;';
const LAMP_LIGHT = /* glsl */ `
{
  vec3 d = pAt - vKW;
  float q = dot( d, d );
  d *= inversesqrt( q );
  vec3 n = inverseTransformDirection( normal, viewMatrix ), h = normalize( d + normalize( cameraPosition - vKW ) );
  float s = saturate( dot( n, h ) );
  outgoingLight += pGlow * kAO * (
    diffuseColor.rgb * saturate( dot( n, d ) * 0.85 + 0.15 )
    + vec3( 0.16, 0.13, 0.10 ) * ( pow( s, 14.0 ) * 0.6 + pow( s, 90.0 ) * 2.4 )
  ) / ( q + 0.16 );
}
#include <opaque_fragment>`;

/** Lets surfaces be lit by the lamp as well. Call before they are compiled. */
export function carryLight(surfaces: readonly MetalMaterial[], lamp: Lamp): void {
  for (const surface of surfaces) {
    const compile = surface.onBeforeCompile;
    const programKey = surface.customProgramCacheKey;
    surface.customProgramCacheKey = () => `${programKey.call(surface)}probe`;
    surface.onBeforeCompile = (shader, renderer) => {
      compile.call(surface, shader, renderer);
      shader.uniforms.pAt = lamp.at;
      shader.uniforms.pGlow = lamp.glow;
      const withLamp = patchShader(shader.fragmentShader, '#include <common>', `#include <common>\n${LAMP_PARS}`);
      shader.fragmentShader = patchShader(withLamp, '#include <opaque_fragment>', LAMP_LIGHT);
    };
  }
}

/** The mouth of the probe's bell, seen from the start of the wake. */
const THROAT = { x: 0.09, radius: 0.066 };
/** How far off its axis a spark gets by the end of the wake, at most, in radii of the probe. */
const SPREAD = 0.4;
const SPARKS = 110;
/** How much of the wake the slowest and the fastest spark runs in a second. */
export const PACE = { slow: 0.9, fast: 2.1 } as const;
/**
 * Seconds of its way that a spark is long. In a 30th it has to run no further than that: with gaps between where one was
 * and is they sputter, and do not stream.
 */
export const DRAWN_OUT = 1.2 / 30;
/** They keep to the axis for this share of the wake: seen along it, they would stick out of the line at the bell. */
const TOGETHER = 0.1;
/** So many of the thinnest lines wide, and no wider: a streak has to stay a line when the lens is close. */
export const WIDEST = 2.2;
/** What a quad is: a streak along the axis, which is turned to the lens, or the bell's mouth. */
const LINE = 0;
const SPARK = 1;
const MOUTH = 2;
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/** A spark's own: how far off the axis it gets, where on its way it is at first, and its speed. */
type Own = readonly [y: number, z: number, start: number, speed: number];
const NONE: Own = [0, 0, 0, 0];

// q is the place on a quad, 0 to 1 along it and -1 to 1 across, and what it is
export const WAKE_VERTEX = /* glsl */ `
attribute vec3 q;
attribute vec4 s;
uniform float wakeLength, kPixel;
varying vec3 u;
varying float f, gone;
${COME_BY}// half of a streak's width, so far from the lens
float halfAt( float wide, float away ) {
  float thin = kPixel * away;
  return min( wide + thin, thin * ${WIDEST.toFixed(1)} );
}
void main() {
  u = q;
  gone = 0.0;
  f = 1.0;
  if ( q.z > 1.5 ) {
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    return;
  }
  vec3 from = vec3( 0.0 ), to = vec3( - wakeLength, 0.0, 0.0 );
  float wide = mix( 0.0045, 0.0, q.x );
  if ( q.z > 0.5 ) {
    float pace = mix( ${PACE.slow.toFixed(1)}, ${PACE.fast.toFixed(1)}, s.w );
    gone = fract( s.z + comeBy( pace ) );
    from = vec3( - gone * wakeLength, s.xy * smoothstep( ${TOGETHER.toFixed(1)}, 1.0, gone ) );
    to = from - vec3( pace * ${DRAWN_OUT.toFixed(2)} * wakeLength, 0.0, 0.0 );
    wide = mix( 0.0014, 0.0, q.x );
  }
  vec3 A = ( modelViewMatrix * vec4( from, 1.0 ) ).xyz, B = ( modelViewMatrix * vec4( to, 1.0 ) ).xyz, P = mix( A, B, q.x ),
    side = cross( normalize( B - A ), normalize( P ) );
  // seen along the axis all of it lies in one spot, and close to the lens it is no line any more
  float across = length( side );
  f = smoothstep( 0.02, 0.16, across ) * smoothstep( 0.7, 1.5, - P.z );
  P += side / max( across, 1e-4 ) * q.y * halfAt( wide, max( - P.z, 0.0 ) );
  gl_Position = projectionMatrix * vec4( P, 1.0 );
}`;

const WAKE_FRAGMENT = /* glsl */ `
uniform float t, k;
varying vec3 u;
varying float f, gone;
void main() {
  if ( u.z > 1.5 ) {
    // the throat: white heat in the middle, dull red at the wall, never still
    vec2 p = u.xy;
    float r = length( p ), s = atan( p.y, p.x ),
      n = 0.5 + 0.5 * sin( s * 3.0 + 5.0 * sin( r * 7.0 - t * 5.0 ) + t * 3.0 ) * sin( s * 7.0 - t * 2.0 + r * 9.0 ),
      h = clamp( 1.12 - r * ( 0.95 + 0.35 * n ), 0.0, 1.0 );
    vec3 c = mix( vec3( 0.16, 0.012, 0.002 ), vec3( 1.0, 0.20, 0.025 ), smoothstep( 0.0, 0.45, h ) );
    c = mix( c, vec3( 2.6, 1.35, 0.62 ), smoothstep( 0.35, 1.0, h ) );
    gl_FragColor = vec4( c * ( 0.35 + 0.65 * k ), 1.0 ) * smoothstep( 1.0, 0.96, r );
    return;
  }
  // max: at a multisampled edge they read past their ends, and a negative number has no power
  float y = max( 1.0 - u.y * u.y, 0.0 ), x = max( 1.0 - u.x, 0.0 ), a;
  if ( u.z > 0.5 ) a = y * x * x * smoothstep( 0.0, 0.12, u.x ) * smoothstep( 0.0, 0.04, gone ) * pow( 1.0 - gone, 1.5 ) * 1.7;
  else {
    float n = 0.75 + 0.25 * sin( u.x * 46.0 + t * 38.0 ) * sin( u.x * 17.0 + t * 23.0 );
    a = y * y * pow( x, 2.2 ) * n;
  }
  a *= f;
  vec3 c = mix( vec3( 1.0, 0.24, 0.035 ), vec3( 1.0, 0.62, 0.30 ), clamp( a * 1.3, 0.0, 1.0 ) ) * a * 3.0 * k;
  // the hole drops pixels with an alpha under 0.002: the glow must never end there
  gl_FragColor = vec4( c, clamp( a, 0.003, 0.018 ) );
}`;

/** The wake lies along -X behind its origin: one thin line, and the sparks that stream back in it. */
export function createWake(
  materials: MachineMaterials,
  length: number,
  radius: number,
): Glow<{ t: THREE.IUniform<number>; k: THREE.IUniform<number> }> {
  const random = rng(11);
  const position: Vec3[] = [];
  const q: Vec3[] = [];
  const s: Own[] = [];
  const addStreak = (kind: number, own: Own) => {
    for (const [end, across] of CORNERS) {
      // the shader puts it in place
      position.push([0, 0, 0]);
      q.push([(end + 1) / 2, across, kind]);
      s.push(own);
    }
  };
  addStreak(LINE, NONE);
  for (let i = 0; i < SPARKS; i++) {
    const angle = random() * TAU;
    const off = SPREAD * radius * random() ** 2;
    addStreak(SPARK, [off * cos(angle), off * sin(angle), (i + random()) / SPARKS, random()]);
  }
  for (const [z, y] of CORNERS) {
    position.push([THROAT.x, y * THROAT.radius, z * THROAT.radius]);
    q.push([z, y, MOUTH]);
    s.push(NONE);
  }
  return createGlow(
    materials,
    quadGeometry({ position, q, s }),
    { t: { value: 0 }, k: { value: 0 }, wakeLength: { value: length }, kPixel: materials.uniforms.kPixel, kClock: materials.uniforms.kClock },
    WAKE_VERTEX,
    WAKE_FRAGMENT,
  );
}
