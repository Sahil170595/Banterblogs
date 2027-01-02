import * as THREE from 'three';
import type { MetalMaterial } from '../../materials/metal';
import { patchShader } from '../../materials/metalShader';
import { SEE_THROUGH } from '../../materials/seeThrough';
import { HOOPS, RAIL, RAIL_APART, ROOF, ROOM, SCREENS, SPOKES_AT, type Hoop } from './room';
import { WHEEL_GLSL, createWheelPlace, type WheelPlace } from './wheelMirror';

// How the bridge is lit from outside. The floor is polished black stone: it
// carries the light that falls through the round window, the shadows of the
// person and the rail, and mirrors both of them, the window with the star clouds
// and the wheel (wheelMirror.ts) in it, and the screens.
// The glass carries a faint picture of the room. All of it is worked out in the
// machine's own frame, so it follows the camera exactly and needs no second
// render.

const COUNT = SCREENS.length;
/**
 * The upper clouds of the band, which are what the floor mirrors: the lower ones stand below the level of the eye. In slopes over
 * the middle of the window: where they begin, are whole, begin to go and have gone, and how far they reach to the sides.
 */
const CLOUDS = { from: 0.1, whole: 0.2, going: 0.22, gone: 0.36, reach: 0.33, light: 0.02 };
/**
 * The stars they are made of, as the floor mirrors them, a layer for each size: how far apart they stand in slopes, how
 * large they are in those and at least in pixels, the turn of their grid, which would show in one alone, and their light.
 */
const STARS = [
  { apart: 0.0023, size: 0.0004, pixels: 0.6, turn: 0.35, light: 0.75 },
  { apart: 0.0034, size: 0.0005, pixels: 0.65, turn: 1.13, light: 1.1 },
  { apart: 0.0083, size: 0.0007, pixels: 0.8, turn: 2.2, light: 2.4 },
];
/** Polished stone draws a light out towards the viewer, by so much. */
const DRAWN_OUT = 1.2;
/**
 * How far out of level the slabs are, across the view and along it, and the long waves in the stone. Along it has to be
 * next to nothing and without waves: near the window the floor is seen so flat that one star would be met there twice.
 */
const TILT = { across: 0.006, along: 0.0005, waves: 0.0015 };
/** The inner faces of the window's hoops, as the light from outside shows them. */
const FACES: readonly (readonly [Hoop, light: readonly [number, number, number]])[] = [
  [HOOPS.ring, [1.6, 0.275, 0.05]],
  // the ring stands in it: only what is before that is seen
  [{ ...HOOPS.brow, back: HOOPS.ring.front }, [1.05, 0.255, 0.053]],
  [HOOPS.lip, [1.1, 0.18, 0.033]],
  [HOOPS.middle, [0.75, 0.17, 0.035]],
];
/** They shine where they are seen flat, and go out the nearer one stands: from which slope on, and up to which. */
const SHINES = { full: 0.27, none: 0.62 };
/** The thin lamp round them, and the outer edge of the brow, which stands before it: radius, and z from the bulkhead. */
const SEAM_LIGHT = [2.1, 0.504, 0.084];
const BROW = { radius: HOOPS.brow.radius + HOOPS.brow.thick, at: HOOPS.brow.front - 0.01 };
/**
 * From the first of these radii, in the face of the wall, to the second there are hoops. The inner one stands behind that
 * face, so a way that climbs to it comes through the face further in, by more the steeper it is.
 */
const FRAME = [HOOPS.middle.radius + HOOPS.middle.back * SHINES.none, HOOPS.seam.radius + 0.06];
/** The light on the rail as the floor mirrors it, from below: on its copper, and on its posts and wires. */
const RAIL_LIGHT = { copper: [0.13, 0.038, 0.013], steel: [0.07, 0.027, 0.012] };
/** How far the person reaches from where they stand, to the sides and up. */
const PERSON = [0.107, 0.559];
/** They are black, and stand between the stone and most of what lands on it: this much of that is left where it mirrors them. */
const LEFT_BEHIND_THEM = 0.25;
/** How high over the middle of the orbit the light that lands on the floor comes from. */
const SOURCE = 3.5;
/** A number as GLSL wants it. */
const f = (x: number) => x.toFixed(5);
const rgb = (light: readonly number[]) => `vec3( ${light.map(f).join(', ')} )`;

export const ROOM_GLSL = /* glsl */ `
uniform float bTime, bPower;
uniform sampler2D bMap;
uniform vec4 bC[${COUNT}], bU[${COUNT}], bV[${COUNT}];
varying vec3 vBP;
varying vec3 vBEye;

/* distance to the line from a to b */
float bSeg( vec2 p, vec2 a, vec2 b ) {
  vec2 q = p - a, d = b - a;
  return length( q - d * clamp( dot( q, d ) / dot( d, d ), 0.0, 1.0 ) );
}

/* the person as a flat shape (kit/figure.ts), p from where they stand: legs, a coat that widens to its hem, shoulders, one arm down and the other on the rail, the head in its collar */
float bPerson( vec2 p ) {
  float d = min( bSeg( p, vec2( 0.036, 0.0 ), vec2( 0.032, 0.2 ) ) - 0.018, bSeg( p, vec2( -0.056, 0.0 ), vec2( -0.042, 0.2 ) ) - 0.018 );
  d = min( d, max( abs( p.x ) - mix( 0.079, 0.05, smoothstep( 0.125, 0.335, p.y ) ), abs( p.y - 0.285 ) - 0.157 ) );
  d = min( d, bSeg( p, vec2( -0.047, 0.437 ), vec2( 0.047, 0.437 ) ) - 0.022 );
  d = min( d, bSeg( p, vec2( 0.061, 0.43 ), vec2( 0.076, 0.25 ) ) - 0.017 );
  d = min( d, bSeg( p, vec2( -0.061, 0.43 ), vec2( -0.088, 0.355 ) ) - 0.018 );
  d = min( d, bSeg( p, vec2( -0.088, 0.355 ), vec2( -0.07, 0.31 ) ) - 0.016 );
  return min( d, bSeg( p, vec2( 0.0, 0.45 ), vec2( 0.0, 0.531 ) ) - 0.0275 );
}

/* how much light passes the window at q (x, y in its plane) when the edge of the shadow is s wide */
float bWindow( vec2 q, float s ) {
  vec2 c = q - vec2( 0.0, ${f(ROOM.eye)} );
  float r = length( c ), m = smoothstep( s, - s, r - ${f(HOOPS.lip.radius)} );
  float bar = smoothstep( 0.022 + s, 0.022 - s, abs( r - ${f(ROOM.clear)} ) ) * min( 1.0, 0.026 / s ),
    a = abs( fract( atan( c.y, c.x ) / 6.28318 * ${f(ROOM.spokes)} ) - 0.5 ) * r * 6.28318 / ${f(ROOM.spokes)};
  bar = max( bar, step( ${f(ROOM.clear)}, r ) * smoothstep( 0.016 + s, 0.016 - s, a ) * min( 1.0, 0.018 / s ) );
  return m * ( 1.0 - bar );
}

/* past the person, from a point of the floor along slope k */
float bPastPerson( vec3 p, vec2 k, float soft ) {
  float away = p.z - ( ${f(ROOM.figure[1])} ), s = 0.004 + soft * away;
  vec2 q = vec2( p.x + k.x * away - ( ${f(ROOM.figure[0])} ), k.y * away );
  /* from most of the floor they are nowhere near the way */
  if ( away <= 0.0 || max( abs( q.x ) - ${f(PERSON[0])}, q.y - ${f(PERSON[1])} ) > s ) return 1.0;
  return 1.0 - smoothstep( s, - s, bPerson( q ) );
}

/* and past the hand rail */
float bPast( vec3 p, vec2 k, float soft ) {
  float away = p.z - ( ${f(ROOM.rail)} ), v = bPastPerson( p, k, soft );
  if ( away <= 0.0 ) return v;
  float s = 0.004 + soft * away;
  return v * ( 1.0 - smoothstep( 0.009 + s, 0.009 - s, abs( k.y * away - ${f(ROOM.railHeight)} ) ) * min( 1.0, 0.011 / s ) );
}

/* how much of the rail is at q in its plane, with edges w wide: of the hand rail, and of the posts and wires under it */
vec2 bRail( vec2 q, float w ) {
  if ( q.y > ${f(ROOM.railHeight + RAIL.bar)} + w || abs( q.x ) > ${f(RAIL.reach)} + w ) return vec2( 0.0 );
  float bar = smoothstep( ${f(RAIL.bar)} + w, ${f(RAIL.bar)} - w, abs( q.y - ${f(ROOM.railHeight)} ) );
  float post = abs( fract( ( q.x + ${f(RAIL.reach)} ) * ${f(1 / RAIL_APART)} + 0.5 ) - 0.5 ) * ${f(RAIL_APART)};
  float wire = abs( abs( q.y - ${f((RAIL.wires[0] + RAIL.wires[1]) / 2)} ) - ${f((RAIL.wires[1] - RAIL.wires[0]) / 2)} );
  post = q.y < ${f(ROOM.railHeight)} ? smoothstep( ${f(RAIL.post)} + w, ${f(RAIL.post)} - w, post ) : 0.0;
  wire = smoothstep( ${f(RAIL.wire)} + w, ${f(RAIL.wire)} - w, wire ) * min( 1.0, ${f(RAIL.wire)} / w );
  return vec2( bar, max( post, wire ) * ( 1.0 - bar ) );
}

/* through the window, whose spokes and hoops stand outside the wall's face */
float bOpen( vec3 p, vec2 k, float soft ) {
  float dw = p.z - ( ${f(ROOM.wall + SPOKES_AT)} );
  return bWindow( p.xy + k * dw, 0.012 + soft * dw );
}

/* the light of the window's hoops along slope k: each shows its inner face, from where the way out is still inside it to where it is no more; w is how wide an edge is */
vec3 bHoops( vec3 p, vec2 k, float w ) {
  vec2 c = p.xy - vec2( 0.0, ${f(ROOM.eye)} );
  float away = p.z - ( ${f(ROOM.wall)} ), r = length( c + k * away );
  if ( r < ${f(FRAME[0])} || r > ${f(FRAME[1])} ) return vec3( 0.0 );
  vec3 s = vec3( 0.0 );
  ${FACES.map(
    ([{ radius, back, front }, light]) =>
      `s += ${rgb(light)} * smoothstep( w, - w, length( c + k * ( away - ${f(front)} ) ) - ${f(radius)} ) * smoothstep( - w, w, length( c + k * ( away - ( ${f(back)} ) ) ) - ${f(radius)} );`,
  ).join('\n  ')}
  s *= smoothstep( ${f(SHINES.none)}, ${f(SHINES.full)}, length( k ) );
  float thin = ${f(HOOPS.seam.thick / 2)};
  float lamp = smoothstep( thin + w, thin - w, abs( length( c + k * ( away - ${f(HOOPS.seam.front)} ) ) - ${f(HOOPS.seam.radius + HOOPS.seam.thick / 2)} ) ) * min( 1.0, thin / w );
  /* the brow before it hides it from whoever looks up too steeply */
  lamp *= smoothstep( - w, w, length( c + k * ( away - ${f(BROW.at)} ) ) - ${f(BROW.radius)} );
  return s + ${rgb(SEAM_LIGHT)} * lamp;
}

/* which way the stone faces: a hair out of level, by two random numbers for its slab and the noise at the place */
vec3 bStone( vec2 slab, float wave ) {
  return normalize( vec3( ( slab.x - 0.5 ) * ${f(TILT.across)} + ( wave - 0.5 ) * ${f(TILT.waves)}, 1.0, ( slab.y - 0.5 ) * ${f(TILT.along)} ) );
}
`;

/** What the floor mirrors of the sky. It reads the metal's noise, so it stands after that. */
const MIRRORED_GLSL = /* glsl */ `
/* how thick the star clouds are at o, the slope from the middle of the window */
float bClouds( vec2 o ) {
  float n = texture2D( kNoise, o * vec2( 1.1, 1.7 ) + 0.13 ).r * 0.5 + texture2D( kNoise, o * vec2( 3.4, 5.2 ) ).r * 0.32 + texture2D( kNoise, o * vec2( 9.1, 12.7 ) + 0.41 ).g * 0.18;
  float c = smoothstep( ${f(CLOUDS.from)}, ${f(CLOUDS.whole)}, o.y ) * smoothstep( ${f(CLOUDS.gone)}, ${f(CLOUDS.going)}, o.y );
  return c * exp( - o.x * o.x * ${f(CLOUDS.reach ** -2)} ) * smoothstep( 0.43, 0.58, n );
}
/* one layer of their stars: px is how large a pixel is there */
vec3 bStars( vec2 o, float px, float apart, float size, float pixels, float turn ) {
  float c = cos( turn ), s = sin( turn );
  vec2 g = mat2( c, s, - s, c ) * o / apart, id = floor( g );
  vec3 h = fract( sin( vec3( dot( id, vec2( 127.1, 311.7 ) ), dot( id, vec2( 269.5, 183.3 ) ), dot( id, vec2( 419.2, 371.9 ) ) ) ) * 43758.5453 );
  /* where it is, as slopes: clear of its neighbours' squares */
  vec2 at = transpose( mat2( c, s, - s, c ) ) * ( id + 0.17 + 0.66 * h.xy ) * apart;
  float radius = max( size, pixels * px ), there = 0.03 + 0.97 * bClouds( at ), t = fract( h.z * 57.3 );
  vec2 d = ( o - at ) * vec2( 1.0, ${f(1 / DRAWN_OUT)} ) / radius;
  float bright = step( h.z, there ) * ( 0.18 + 0.82 * t * t * t ) * min( 1.0, size * size / ( radius * radius ) * 2.0 );
  return mix( vec3( 1.0, 0.54, 0.26 ), vec3( 1.0, 0.86, 0.66 ), fract( t * 13.7 ) ) * bright * exp( - dot( d, d ) );
}
`;

const FLOOR_GLSL = /* glsl */ `
{
  vec3 p = vBP, V = normalize( vBP - vBEye );
  /* slabs, each a hair out of level */
  vec2 g = vec2( p.x / 0.62 + 0.5, p.z / 0.92 ), cell = floor( g ), e = abs( fract( g ) - 0.5 );
  float rnd = fract( sin( dot( cell, vec2( 12.98, 78.23 ) ) ) * 437.58 ), rnd2 = fract( rnd * 91.7 );
  vec2 w = fwidth( g ) * 0.75 + 0.006;
  float seam = max( smoothstep( 0.5 - w.x, 0.5, e.x ), smoothstep( 0.5 - w.y, 0.5, e.y ) );
  vec4 nz = texture2D( kNoise, p.xz * vec2( 0.9, 0.5 ) ), nf = texture2D( kNoise, p.xz * 3.1 );
  float grime = 0.62 + 0.55 * nz.r - 0.25 * nf.b;
  vec3 R = reflect( V, bStone( vec2( rnd, rnd2 ), nz.g ) );
  /* slope to the middle of the orbit, which is at the height of the floor */
  vec2 h = vec2( - p.x, 0.0000 - p.y ) / ( p.z + ${f(ROOM.hole)} );
  vec3 lit = vec3( 0.0 );

  /* light that lands: five points along an arc, so shadows spread the way they do from a wide source */
  float L = 0.0;
  for ( int i = 0; i < 5; i ++ ) {
    float a = ( float( i ) - 2.0 ) * 0.62;
    vec2 k = h + vec2( sin( a ), cos( a ) ) * ${f(SOURCE / ROOM.hole)};
    if ( k.y > 0.0 ) L += bOpen( p, k, 0.016 ) * bPast( p, k, 0.016 ) * k.y;
  }

  /* light that glances off: the hoops of the window, and in it the stars with the wheel before them */
  float fres = 0.05 + 0.95 * pow( 1.0 - saturate( - V.y ), 5.0 ), away = p.z - ( ${f(ROOM.wall)} );
  vec2 even = V.xy / min( V.z, -0.05 );
  float px = max( length( dFdx( even ) ), length( dFdy( even ) ) );
  if ( R.z < -0.05 && R.y > 0.0 ) {
    vec2 r = R.xy / - R.z, sky = r - h;
    float past = bPastPerson( p, r, 0.004 ), before = p.z - ( ${f(ROOM.rail)} );
    L *= mix( ${f(LEFT_BEHIND_THEM)}, 1.0, past );
    vec2 rail = before > 0.0 ? bRail( p.xy + r * before, max( px * 0.8, 0.003 ) * before + 0.001 ) : vec2( 0.0 );
    float drift = 0.9 + 0.2 * texture2D( kNoise, vec2( p.x * 0.35 - bTime * 0.013, bTime * 0.021 ) ).r;
    vec3 s = bHoops( p, r, px * max( away, 0.0 ) * 0.8 + 0.0005 ) * past;
    float clear = bOpen( p, r, 0.004 ) * past;
    if ( clear > 0.0 ) {
      vec4 wheel = bWheelOn > 0.0 ? bWheelFrom( p, R, px ) : vec4( 0.0 );
      vec3 stars = vec3( 1.0, 0.76, 0.52 ) * bClouds( sky ) * ${f(CLOUDS.light)}
        ${STARS.map(({ apart, size, pixels, turn, light }) => `+ bStars( sky, px, ${f(apart)}, ${f(size)}, ${f(pixels)}, ${f(turn)} ) * ${f(light)}`).join('\n        ')};
      s += clear * ( stars * ( 1.0 - wheel.a ) * 1.6 + wheel.rgb );
    }
    s = s * ( 1.0 - rail.x - rail.y ) + past * ( ${rgb(RAIL_LIGHT.copper)} * rail.x + ${rgb(RAIL_LIGHT.steel)} * rail.y );
    lit += s * fres * grime * drift;
  }
  lit += vec3( 1.0, 0.43, 0.13 ) * L * 0.03 * grime * ( 0.75 + 0.5 * rnd );

  /* and the screens, a little softer the further they are from the stone */
  for ( int i = 0; i < ${COUNT}; i ++ ) {
    if ( bC[ i ].w < 0.01 ) continue;
    vec3 c = bC[ i ].xyz - p, u = bU[ i ].xyz, v = bV[ i ].xyz, m = cross( u, v );
    float d = dot( R, m );
    if ( abs( d ) < 1e-5 ) continue;
    float t = dot( c, m ) / d;
    if ( t <= 0.0 ) continue;
    vec3 q = R * t - c;
    vec2 x = vec2( dot( q, u ) / dot( u, u ), dot( q, v ) / dot( v, v ) );
    float s = 0.012 + 0.02 * t;
    vec2 k = smoothstep( vec2( 1.0 + s ), vec2( 1.0 - s ), abs( x ) );
    if ( k.x * k.y <= 0.0 ) continue;
    vec3 ink = textureLod( bMap, ( vec2( bU[ i ].w, bV[ i ].w ) + clamp( x * 0.5 + 0.5, 0.02, 0.98 ) ) * 0.5, 0.6 + 0.5 * t ).rgb;
    lit += mix( vec3( 1.0, 0.62, 0.34 ), vec3( 1.0, 0.30, 0.07 ), ink.g ) * ( ink.r * 1.5 + 0.03 ) * k.x * k.y * bC[ i ].w * fres * 0.85 * grime;
  }

  lit *= 1.0 - 0.85 * seam;
  outgoingLight = outgoingLight * 0.22 * ( 1.0 - 0.6 * seam ) + lit * bPower;
}
`;

/** Hands the point and the camera to the fragment shader in the machine's own frame. */
const VARYINGS = 'varying vec3 vBP;\nvarying vec3 vBEye;';
const OWN_FRAME = /* glsl */ `
vBP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
{
  mat4 bI = inverse( modelMatrix );
  vBP = position;
  vBEye = ( bI * vec4( cameraPosition, 1.0 ) ).xyz;
}`;

/** The light of the room, shared by the floor and the glass. */
export interface RoomLight extends WheelPlace {
  bTime: THREE.IUniform<number>;
  bPower: THREE.IUniform<number>;
  /** the screens' drawings */
  bMap: THREE.IUniform<THREE.Texture>;
  /** for every screen: its middle and how far it is on; half its width and half its height as vectors, each with a coordinate of its drawing */
  bC: THREE.IUniform<THREE.Vector4[]>;
  bU: THREE.IUniform<THREE.Vector4[]>;
  bV: THREE.IUniform<THREE.Vector4[]>;
}

export const createRoomLight = (art: THREE.Texture): RoomLight => ({
  ...createWheelPlace(),
  bTime: { value: 0 },
  bPower: { value: 1 },
  bMap: { value: art },
  bC: { value: SCREENS.map(() => new THREE.Vector4()) },
  bU: { value: SCREENS.map(() => new THREE.Vector4(1, 0, 0, 0)) },
  bV: { value: SCREENS.map(() => new THREE.Vector4(0, 1, 0, 0)) },
});

/** Turns one of the film's own surfaces into the floor. Call before it is compiled. */
export function polishFloor(material: MetalMaterial, light: RoomLight): void {
  const compile = material.onBeforeCompile;
  // the shader works out the stone's own gloss: the film's lamps would show in it as large bright discs
  material.envMapIntensity = 0;
  material.roughness = 1;
  material.color.setRGB(0.006, 0.0055, 0.005);
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, light);
    const vertex = patchShader(shader.vertexShader, '#include <common>', `#include <common>\n${VARYINGS}`);
    const fragment = patchShader(shader.fragmentShader, '#include <common>', `#include <common>\n${ROOM_GLSL}`);
    shader.vertexShader = patchShader(vertex, '#include <project_vertex>', `#include <project_vertex>\n${OWN_FRAME}`);
    shader.fragmentShader = patchShader(
      patchShader(fragment, 'void main() {', `${WHEEL_GLSL}${MIRRORED_GLSL}
void main() {`),
      '#include <opaque_fragment>',
      `${FLOOR_GLSL}#include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => 'bridge-floor';
}

/** The strip of light under a roof rib, as a pane mirrors it: it dies away towards its ends, where a cut would show. */
const ribReflection = (z: number) => /* glsl */ `
  {
    float t = ( ${f(z)} - vBP.z ) / R.z;
    if ( t > 0.0 ) {
      vec2 q = vBP.xy + R.xy * t;
      float d = abs( length( q - vec2( 0.0, ${ROOF.axis} ) ) - ${f(ROOF.radius)} );
      c += vec3( 1.0, 0.56, 0.24 ) * smoothstep( 0.05, 0.0, d ) * smoothstep( 0.6, 2.2, q.y ) * 0.4;
    }
  }`;

const GLASS_VERTEX = /* glsl */ `
${VARYINGS}
varying vec3 vBN;
varying vec2 vBUv;
void main() {
  ${OWN_FRAME}
  vBN = normal;
  vBUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const glassFragment = (litRibs: readonly number[]) => /* glsl */ `
#define saturate(a) clamp( a, 0.0, 1.0 )
${ROOM_GLSL}
varying vec3 vBN;
varying vec2 vBUv;
void main() {
  vec3 V = normalize( vBP - vBEye ), n = normalize( vBN );
  if ( dot( n, V ) > 0.0 ) n = - n;
  vec3 R = reflect( V, n );
  float fres = 0.04 + 0.96 * pow( 1.0 - saturate( - dot( n, V ) ), 5.0 );
  vec3 c = vec3( 0.0 );
  ${litRibs.map(ribReflection).join('')}
  vec2 e = min( vBUv, 1.0 - vBUv );
  float rim = exp( - min( e.x, e.y ) * 26.0 );
  c = c * fres + vec3( 1.0, 0.52, 0.22 ) * rim * 0.05 * ( 0.4 + fres * 3.0 );
  c *= smoothstep( 0.35, 1.5, distance( vBP, vBEye ) ); /* a pane the camera flies through is not there */
  gl_FragColor = vec4( c * bPower, 0.012 );
}`;

/**
 * Glass adds light and hides nothing. It shows the lamps of the ribs at `litRibs` (z), and brightens towards its edge.
 */
export const createGlass = (light: RoomLight, litRibs: readonly number[]): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    ...SEE_THROUGH,
    side: THREE.DoubleSide,
    uniforms: { ...light },
    vertexShader: GLASS_VERTEX,
    fragmentShader: glassFragment(litRibs),
  });
