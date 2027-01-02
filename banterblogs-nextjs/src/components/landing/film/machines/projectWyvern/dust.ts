import * as THREE from 'three';
import { COME_BY } from '../../engine/onward';
import { flagsOf, lerp, rng, TAU } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { SEE_THROUGH } from '../../materials/seeThrough';

// Grit that the rotors blow off the deck: it starts all round the grate, runs
// outward low over the plates, slows down, and is gone before the rim. Nearly all
// of it is finer than a pixel and shows by what it covers of one, so a few grains
// glint and the rest are only just there. Never a veil over the deck.

/** Drawn last of all the craft: the grains lie over the rotors' discs. */
const RENDER_ORDER = 4;
/** Seconds that a grain is drawn over. A streak fades to both ends, so it is longer than a picture stands, and goes on from the last. */
export const SHUTTER = 1 / 16;
/** What is fainter is not drawn: the hole drops pixels with an alpha under 0.002. */
const LEAST = 0.004;
/** This much is taken from what each covers, and with it the faintest are gone: by the thousand they would lie on the deck as a film. */
const FAINT = 0.012;
/** No grain covers more of a pixel than this, or a large one close to the grate would outshine the paint. */
const MOST = 0.55;
/** Radius of a grain, and how rare the large ones are: the power its random number is raised to. */
const SIZE = { fine: 0.0007, coarse: 0.0032, rare: 2.6 };
/** How much more of a pixel a grain covers than its size would: as fine as they are, nobody would see them. */
const GLINT = 10;
/** The thinnest streak, in half pixels: under this it would flicker on its way over them. */
const THINNEST = 1.5;
/** How often a second a grain goes its way: what is fine flies with the wind, and what is coarse lags behind. */
const PACE = { fine: 2, coarse: 1 };
/** Where the wash picks them up, from the middle: about the grate. */
const FROM = [0.8, 1.9] as const;
/** The share of the way to the farthest place that the laziest still go. */
const LAZIEST = 0.3;
/** How high the liveliest hop, before the end of the way takes its share (the top is near 0.06). */
const HOP = 0.1;
/** How far apart two that start alike may end, in radians to a unit of their way: one turns aside by half of it at most. */
const STRAY = 0.22;

export const DUST_VERTEX = /* glsl */ `
// when a grain starts, its bearing, and from where to where it goes
attribute vec4 path;
// how often a second it goes its way, its radius, how high it hops, and how it strays
attribute vec4 own;
uniform float k, floorY, kPixel;
varying vec2 u;
varying vec3 light;
varying float along, shown;
${COME_BY}// how far out a grain is, and how high, at p of its way: fast at first, and slower as the wash spreads
vec2 placeAt( float p ) {
  float left = 1.0 - p;
  return vec2( mix( path.w, path.z, left * left ), 0.01 + own.z * left * sin( 3.1415927 * p ) );
}
// what falls on it so far out: the glow of the grate, and a little from all round
vec3 lightAt( float r ) { return vec3( 0.12, 0.08, 0.055 ) + vec3( 3.0, 1.25, 0.45 ) / ( 0.8 + r * r * r ); }
vec3 seenAt( vec2 place ) {
  float a = path.y + own.w * place.x;
  return ( modelViewMatrix * vec4( cos( a ) * place.x, floorY + place.y, sin( a ) * place.x, 1.0 ) ).xyz;
}
void main() {
  float p = fract( path.x + comeBy( own.x ) );
  vec2 here = placeAt( p );
  vec3 A = seenAt( here ), B = seenAt( placeAt( min( p + own.x * ${SHUTTER.toFixed(5)}, 1.0 ) ) ), middle = 0.5 * ( A + B ), way = B - A;
  // only as long as it looks from here
  way -= middle * dot( way, middle ) / dot( middle, middle );
  float run = length( way ), radius = max( own.y, ${THINNEST.toFixed(2)} * kPixel * - middle.z ), fills = own.y / radius;
  way /= max( run, 1e-5 );
  along = 1.0 + 0.5 * run / radius;
  u = position.xy * vec2( along, 1.0 );
  light = lightAt( here.x );
  // what is smaller than a pixel, or gone by before the shutter is shut, covers that much less of it
  shown = k * ${GLINT.toFixed(1)} * fills * fills / along * smoothstep( 0.0, 0.1, p ) * smoothstep( 1.0, 0.6, p ) - ${FAINT};
  // out of the picture, if there is nothing to see of it
  gl_Position = shown < ${LEAST} ? vec4( 2.0, 2.0, 2.0, 1.0 )
    : projectionMatrix * vec4( middle + ( way * u.x + normalize( cross( way, middle ) ) * u.y ) * radius, 1.0 );
}`;

// a round speck where it stands, and where it is fast a streak that fades to both ends
const FRAGMENT = /* glsl */ `
varying vec2 u;
varying vec3 light;
varying float along, shown;
void main() {
  vec2 q = vec2( max( abs( u.x ) - along + 1.0, 0.0 ), u.y );
  float speck = max( 1.0 - dot( q, q ), 0.0 ), end = u.x / along, streak = 1.0 - end * end * ( 1.0 - 1.0 / along ),
    a = min( shown * speck * speck * streak, ${MOST} );
  if ( a < ${LEAST} ) discard;
  gl_FragColor = vec4( light * a, a );
}`;

export interface Dust {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** how much of it there is, 0 to 1 */
  amount: THREE.IUniform<number>;
}

/** Each grain's own numbers, as the shader has them. They start one after the other, so that the stream never has a gap. */
export function grainsOf(count: number, reach: number): { path: Float32Array; own: Float32Array } {
  const random = rng(17);
  const path = new Float32Array(count * 4);
  const own = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const from = lerp(FROM[0], FROM[1], Math.sqrt(random()));
    const to = lerp(from, reach, lerp(LAZIEST, 1, random()));
    path.set([(i + random()) / count, random() * TAU, from, to], i * 4);
    const coarse = random() ** SIZE.rare;
    const pace = lerp(PACE.fine, PACE.coarse, Math.min(Math.sqrt(coarse) + 0.5 * random(), 1));
    own.set([pace, lerp(SIZE.fine, SIZE.coarse, coarse), HOP * random() ** 3, STRAY * (random() - 0.5)], i * 4);
  }
  return { path, own };
}

/** One square for each grain. */
function grains(count: number, reach: number): THREE.InstancedBufferGeometry {
  const { path, own } = grainsOf(count, reach);
  const geometry = new THREE.InstancedBufferGeometry();
  const square = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(square, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('path', new THREE.InstancedBufferAttribute(path, 4));
  geometry.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4));
  geometry.instanceCount = count;
  return geometry;
}

/** floor: height of the deck. reach: how far out the grains get. */
export function dust(
  materials: MachineMaterials,
  count: number,
  { floor, reach }: { floor: number; reach: number },
): Dust {
  const amount = { value: 0 };
  const material = materials.own(
    new THREE.ShaderMaterial({
      ...SEE_THROUGH,
      uniforms: {
        k: amount,
        floorY: { value: floor },
        kPixel: materials.uniforms.kPixel,
        kClock: materials.uniforms.kClock,
      },
      vertexShader: DUST_VERTEX,
      fragmentShader: FRAGMENT,
    }),
  );
  const mesh = new THREE.Mesh(grains(count, reach), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER;
  flagsOf(mesh).noOcclusion = true;
  return { mesh, amount };
}
