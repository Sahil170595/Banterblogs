import * as THREE from 'three';
import { Assembly, adoptGeometry, filleted, grid, lathe, rotate, type Detail, type GridPoint } from '../../kit';
import { CORE_TOP } from './measures';

// The core and its pins, and the two shaders they glow with: they are lit by
// their own heat, not by the stage.

const { PI, cos, hypot, sin } = Math;

export function addCore(assembly: Assembly, detail: Detail): void {
  const profile = [
    [0, -CORE_TOP],
    [0.9, -CORE_TOP, 0.1],
    [0.98, 0, 0.5],
    [0.9, CORE_TOP, 0.1],
    [0, CORE_TOP],
  ] as const;
  const core = adoptGeometry(lathe(profile, { seg: detail === 1 ? 56 : 32 }));
  assembly.add(core, 'ember', undefined, { heat: 1 });
}

/** A pin and its tip, along +Z from the axis of the core. */
export function addPin(pin: Assembly, tip: Assembly): void {
  const lying = rotate(PI / 2);
  // as thick as far as the tip: where a row is seen from its side, a thinner neck let the sky through like a comb
  const shank = lathe(
    filleted(
      [
        [0.021, 0],
        [0.021, 0.5],
      ],
      0,
    ),
    { seg: 7, support: 0, fseg: 1 },
  );
  pin.add(shank, 'steel', lying);
  const head = lathe(
    filleted(
      [
        [0, 0.49],
        [0.026, 0.49],
        [0.03, 0.52],
        [0.026, 0.555],
        [0, 0.57],
      ],
      0.01,
    ),
    { seg: 9, support: 0, fseg: 2 },
  );
  tip.add(head, 'tip', lying);
}

/** The liner: how far it stands from the axis, and the ribs on it, half way between two rows of pins. */
const LINER = { radius: 1.33, rib: 0.022, half: 0.02, slope: 0.012 };

/**
 * A dark wall behind the core, as far out as the roots of the pins: without it the sky showed in chips between their
 * rows, beside the core. Only its inside is there, so the near half of it is never in the way.
 */
export function addLiner(liner: Assembly, rows: number, pitch: number, detail: Detail): void {
  const { radius, rib, half, slope } = LINER;
  const profile: [r: number, y: number][] = [[radius, -CORE_TOP]];
  for (let i = 0; i <= rows; i++) {
    const y = (i - rows / 2) * pitch;
    if (Math.abs(y) + half + slope >= CORE_TOP) continue;
    profile.push([radius, y - half - slope], [radius - rib, y - half], [radius - rib, y + half], [radius, y + half + slope]);
  }
  profile.push([radius, CORE_TOP]);
  const around = detail === 1 ? 72 : 40;
  // flat from one point of the profile to the next
  for (const [i, [r1, y1]] of profile.slice(1).entries()) {
    const [r0, y0] = profile[i];
    const long = hypot(r1 - r0, y1 - y0);
    const [nr, ny] = [-(y1 - y0) / long, (r1 - r0) / long];
    const ring = (r: number, y: number) =>
      Array.from({ length: around + 1 }, (_, j): GridPoint => {
        const [c, s] = [cos((j / around) * 2 * PI), sin((j / around) * 2 * PI)];
        return { p: [r * c, y, r * s], n: [nr * c, ny, nr * s] };
      });
    liner.add(grid([ring(r0, y0), ring(r1, y1)]), 'steel');
  }
}

const CORE_VERTEX = /* glsl */ `
varying vec3 n, v, p;
void main() {
  vec4 q = modelViewMatrix * vec4( position, 1.0 );
  n = normalMatrix * normal;
  v = -q.xyz;
  p = position;
  gl_Position = projectionMatrix * q;
}`;
/** Smooth heat, brightest where it faces the lens, with broad cells that drift slowly upwards. */
const CORE_FRAGMENT = /* glsl */ `
uniform float heat, t;
varying vec3 n, v, p;
void main() {
  float f = max( 0.0, dot( normalize( n ), normalize( v ) ) );
  vec3 q = p * vec3( 2.1, 1.4, 2.1 ) - vec3( 0.0, t * 0.07, 0.0 );
  float a = sin( q.x + 1.7 * sin( q.y * 1.3 + q.z ) ) * sin( q.z * 1.2 + 1.3 * sin( q.x * 0.9 - q.y ) );
  q = q * 2.3 - t * 0.04;
  a = ( a + 0.5 * sin( q.x + sin( q.y * 1.1 - q.z ) ) * sin( q.z + 1.2 * sin( q.x ) ) ) / 1.5;
  float T = heat * ( 0.18 + 0.72 * f * f ) + 0.24 * a;
  vec3 c = mix( vec3( 0.10, 0.005, 0.0006 ), vec3( 0.52, 0.055, 0.004 ), smoothstep( 0.0, 0.42, T ) );
  c = mix( c, vec3( 1.05, 0.225, 0.022 ), smoothstep( 0.36, 0.78, T ) );
  c = mix( c, vec3( 1.6, 0.62, 0.17 ), smoothstep( 0.80, 1.15, T ) );
  gl_FragColor = vec4( c, 1.0 );
}`;

const PIN_VERTEX = /* glsl */ `
varying vec3 n, v;
varying float r; // distance from the axis of the core
void main() {
  vec4 w = instanceMatrix * vec4( position, 1.0 ), p = modelViewMatrix * w;
  n = normalMatrix * mat3( instanceMatrix ) * normal;
  v = -p.xyz;
  r = length( w.xz );
  gl_Position = projectionMatrix * p;
}`;
/**
 * No part of a pin is nearer to the axis than this. On an edge a GPU may work out a varying from outside the triangle:
 * `r` then came out so low that the glow, an exponential of it, had no end. The lens blurs one such pixel into a disc.
 */
const NEAREST_TO_AXIS = 0.8;
/** Dark steel with one highlight, lit by the core below it, and glowing where it is hot. */
const PIN_FRAGMENT = /* glsl */ `
uniform float heat, takes;
uniform vec3 sun, metal;
varying vec3 n, v;
varying float r;
void main() {
  vec3 N = normalize( n ), V = normalize( v ), H = normalize( sun + V );
  float d = max( 0.0, dot( N, sun ) ),
        s = pow( max( 0.0, dot( N, H ) ), 18.0 ),
        e = 1.0 - max( 0.0, dot( N, V ) ),
        off = max( r, ${NEAREST_TO_AXIS.toFixed(2)} ),
        hot = heat * exp( -( off - 0.96 ) * 6.5 );
  vec3 c = metal * ( 0.35 + 1.5 * d )
         + vec3( 0.55, 0.50, 0.44 ) * s * 0.7 * takes
         + vec3( 0.55, 0.13, 0.03 ) * takes * heat * exp( -( off - 0.98 ) * 2.4 ) * ( 0.35 + e );
  c += mix( vec3( 0.75, 0.085, 0.008 ), vec3( 1.7, 0.72, 0.26 ), smoothstep( 0.35, 0.95, hot ) )
     * smoothstep( 0.04, 0.75, hot );
  gl_FragColor = vec4( c, 1.0 );
}`;

/** What the pins are made of, and the liner behind them, and how much each takes of the light that falls on it. */
const STEEL = { metal: new THREE.Color(0.05, 0.047, 0.044), takes: 1 };
const COPPER = { metal: new THREE.Color(0.06, 0.026, 0.013), takes: 0.3 };
/** The light the pins' highlight comes from, in the frame of the lens. */
const PIN_SUN = new THREE.Vector3(-0.52, 0.66, 0.54).normalize();

/** The core's surface, and how to make the pins'. `heat` is 0 to about 1 for both, `time` is in seconds. */
export function furnaceMaterials() {
  const heat = { value: 0.8 };
  const time = { value: 0 };
  const lit = ({ metal, takes }: typeof STEEL) =>
    new THREE.ShaderMaterial({
      uniforms: { heat, sun: { value: PIN_SUN.clone() }, metal: { value: metal }, takes: { value: takes } },
      vertexShader: PIN_VERTEX,
      fragmentShader: PIN_FRAGMENT,
    });
  return {
    heat,
    time,
    core: new THREE.ShaderMaterial({
      uniforms: { heat, t: time },
      vertexShader: CORE_VERTEX,
      fragmentShader: CORE_FRAGMENT,
    }),
    makePin: () => lit(STEEL),
    makeLiner: () => lit(COPPER),
  };
}
