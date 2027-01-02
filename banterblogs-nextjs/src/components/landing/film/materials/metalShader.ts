import * as THREE from 'three';
import { THIN } from '../kit/geometry';
import { NOISE_SIZE } from '../kit/noise';

// The layered metal, as patches to three's standard material: weathering read
// from the kit attribute and one tiling noise, panel relief, glowing heat, and
// light that behaves as if it came from something with a size.
//
// Names that start with k are the film's; vKit is (occlusion, edge, heat, seed).

/**
 * Brushed metal: straight lines of one width, a few pixels apart from wherever it is seen. Streaks of every width are the
 * grain of wood. The lines are the slope of the noise's grain less what that is a few texels on, which takes the widest of
 * its waves out of it.
 */
const BRUSH = {
  /** texels from a place to the one it is compared with */
  apart: 2,
  /** repeats of the noise to a unit of surface, times the units a pixel covers */
  perPixel: 0.0068,
  /** the fewest and the most repeats, as powers of two */
  repeats: [-1, 4],
  /** From farther away the lines close up to a sheen: how much is left of them at one repeat to a unit, and with each power more. */
  left: 0.5,
  more: 0.2,
  /** how much slower the noise runs along a line than across: the less, the longer they are */
  along: 0.05,
  /** how much more one line reflects than the next, for a `brush` of 1: under a wide light their slopes alone do not show */
  shine: 1.2,
} as const;

const reported = new Set<string>();

/** Replaces `anchor` in a shader. If a three.js update has moved it, says so instead of silently drawing the plain material. */
export function patchShader(source: string, anchor: string, code: string, label = anchor): string {
  if (source.includes(anchor)) return source.replace(anchor, () => code);
  if (!reported.has(label)) {
    reported.add(label);
    console.error(`[landing film] shader anchor not found in three r${THREE.REVISION}: ${label}`);
  }
  return source;
}

const VERTEX_PARS = /* glsl */ `
attribute vec4 kit;
attribute float thin;
uniform float kPixel;
varying float vThin;
varying vec4 vKit;
varying vec3 vKP;
varying vec3 vKN;
varying vec3 vKW;
varying vec2 vKUv;
varying mat3 vKM;
`;

const VERTEX_MAIN = /* glsl */ `
/* A cable thinner than a pixel is hit by some pixels and missed by the next, and shows as dots. It is widened
   to the least that is always hit, and shaded as something that thin looks: without glints. */
vThin = 1e3;
if ( thin > 0.0 ) {
  mat4 kJ = modelViewMatrix;
#ifdef USE_INSTANCING
  kJ = modelViewMatrix * instanceMatrix;
#endif
  float kS = length( kJ[ 0 ].xyz ), kR = thin * ${THIN.toFixed(3)} * kS, kD = - ( kJ * vec4( transformed, 1.0 ) ).z * kPixel;
  vThin = kR / max( kD, 1e-6 );
  transformed += normal * ( max( kR, kD ) - kR ) / kS;
}
#include <project_vertex>
{
  mat4 kI = modelMatrix;
#ifdef USE_INSTANCING
  kI = modelMatrix * instanceMatrix;
#endif
  vKit = kit;
  vKP = position;
  vKN = normal;
  vKUv = uv;
  vKW = ( kI * vec4( transformed, 1.0 ) ).xyz;
  vKM = mat3( viewMatrix ) * mat3( kI );
}`;

const FRAGMENT_PARS = /* glsl */ `
varying float vThin;
varying vec4 vKit;
varying vec3 vKP;
varying vec3 vKN;
varying vec3 vKW;
varying vec2 vKUv;
varying mat3 vKM;
uniform sampler2D kNoise, kSlope;
uniform vec3 kCore;
uniform vec2 kCoreRange;
uniform vec3 kLightRadius;
uniform float kPower, kTime, kAOAmount, kStage, kDust;
uniform vec2 kMax;
uniform vec4 kRig, kHole;
uniform float kScale, kWear, kWearRough, kDirt, kRoughVar, kBump, kPit, kBrush, kTint, kGlow, kGlowT, kTone, kCrust, kRadial;
uniform vec3 kWearColor, kDirtColor;
#ifdef KIT_RELIEF
uniform sampler2D kRelief;
uniform vec3 kReliefS;
uniform float kPanel;
uniform vec4 kCeramic;
#endif
#ifdef KIT_WIN
uniform sampler2D kWin;
uniform float kWinK, kWinPower;
#endif
float kRad = 0.0;
float kAO = 1.0;

/* noise from three sides, weighted by which way the surface faces */
vec4 kTri( sampler2D t, vec3 p, vec3 w ) {
  return texture2D( t, p.yz ) * w.x + texture2D( t, p.zx ) * w.y + texture2D( t, p.xy ) * w.z;
}
vec3 kTriSlope( vec3 p, vec3 w, vec4 pick ) {
  vec4 a = texture2D( kSlope, p.yz ) - 0.5, b = texture2D( kSlope, p.zx ) - 0.5, c = texture2D( kSlope, p.xy ) - 0.5;
  vec2 x = a.xy * pick.x + a.zw * pick.y, y = b.xy * pick.x + b.zw * pick.y, z = c.xy * pick.x + c.zw * pick.y;
  return w.x * vec3( 0.0, x ) + w.y * vec3( y.y, 0.0, y.x ) + w.z * vec3( z, 0.0 );
}

#ifdef KIT_BRUSH
float kLines( vec2 p ) {
  return texture2D( kSlope, p ).w - texture2D( kSlope, p + vec2( 0.0, ${(BRUSH.apart / NOISE_SIZE).toFixed(6)} ) ).w;
}
/* one width gives way to the next as the lens comes nearer, and two that have nothing in common are weaker together */
float kBrushed( vec2 at, float pixel ) {
  float near = clamp( log2( ${BRUSH.perPixel} / max( pixel, 1e-6 ) ), ${BRUSH.repeats[0].toFixed(1)}, ${BRUSH.repeats[1].toFixed(1)} ), next = fract( near );
  vec2 p = at * vec2( ${BRUSH.along}, 1.0 ) * exp2( near - next );
  float lines = mix( kLines( p + vKit.w ), kLines( p * 2.0 + vKit.w ), next ) / sqrt( 1.0 - 2.0 * next * ( 1.0 - next ) );
  return lines * min( ${BRUSH.left} + ${BRUSH.more} * near, 1.0 );
}
#endif

/* chromaticity of a black body, linear sRGB, brightest channel 1 */
vec3 kBlackbody( float K ) {
  float t = max( K, 900.0 ) * 0.01;
  float g = 0.39008 * log( t ) - 0.63184, b = t > 19.0 ? 0.54321 * log( t - 10.0 ) - 1.19625 : 0.0;
  vec3 c = clamp( vec3( 1.0, g, b ), 0.0, 1.0 );
  return c * c * ( c * 0.6 + 0.4 );
}

/* temper colours of steel, kept inside the ember palette: straw, bronze, umber, slate */
vec3 kTemper( float h ) {
  vec3 c = mix( vec3( 1.0 ), vec3( 1.0, 0.80, 0.50 ), smoothstep( 0.05, 0.3, h ) );
  c = mix( c, vec3( 0.92, 0.47, 0.20 ), smoothstep( 0.28, 0.52, h ) );
  c = mix( c, vec3( 0.42, 0.20, 0.15 ), smoothstep( 0.5, 0.72, h ) );
  return mix( c, vec3( 0.30, 0.31, 0.36 ), smoothstep( 0.72, 0.95, h ) );
}

/* tangent frame from screen derivatives */
mat3 kFrame( vec3 p, vec3 n, vec2 u ) {
  vec3 q0 = dFdx( p ), q1 = dFdy( p );
  vec2 s0 = dFdx( u ), s1 = dFdy( u );
  vec3 a = cross( q1, n ), b = cross( n, q0 ), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float d = max( dot( T, T ), dot( B, B ) ), k = d == 0.0 ? 0.0 : inversesqrt( d );
  return mat3( T * k, B * k, n );
}
`;

const SURFACE = /* glsl */ `
vec3 kw = abs( normalize( vKN ) );
kw *= kw;
kw *= kw;
kw /= kw.x + kw.y + kw.z;
vec3 kp = vKP * kScale + vKit.w * vec3( 3.7, 7.1, 5.3 );
vec4 kn = kTri( kNoise, kp, kw );
#ifdef KIT_LITE
vec4 kf = texture2D( kNoise, ( kp.xy + kp.z * vec2( 0.71, 0.57 ) ) * 4.3 );   // one skewed projection instead of three planar ones
#else
vec4 kf = kTri( kNoise, kp * 5.3 + 0.37, kw );
#endif
#ifdef KIT_BRUSH
float kb = kBrushed( vKUv, fwidth( vKUv.y ) );
diffuseColor.rgb *= 1.0 + kb * kBrush * ${BRUSH.shine.toFixed(1)};
#endif
/* a worn edge narrower than a pixel is not drawn as a bright line */
float kSlim = smoothstep( 0.8, 5.0, vThin ), kEdge = max( vKit.y, 0.0 ) * clamp( 1.5 - 1.1 * fwidth( vKit.y ), 0.2, 1.0 ) * kSlim, kCav = max( - vKit.y, 0.0 );
kAO = mix( 1.0, vKit.x, kAOAmount );
#ifdef KIT_RELIEF
vec4 kr = texture2D( kRelief, vKUv * kReliefS.xy + 0.5 );
float krc = ( kr.b - 0.502 ) * 2.0;
kEdge = max( kEdge, krc * 1.2 );
kCav = max( kCav, - krc * 1.3 );
kAO *= 1.0 - 0.75 * saturate( - krc * 1.4 );
/* a few panels are ceramic tiles */
float kPale = smoothstep( 0.80, 0.88, kr.a ) * kCeramic.w;
diffuseColor.rgb *= 1.0 + kPanel * ( min( kr.a, 0.72 ) - 0.5 );
diffuseColor.rgb = mix( diffuseColor.rgb, kCeramic.rgb, kPale );
#endif
float kGr = kn.r * 0.55 + kf.a * 0.25 + kf.g * 0.2;
float kWr = smoothstep( 0.42, 0.66, kEdge * ( 0.28 + kWear * 0.7 ) * step( 0.001, kWear ) + ( kGr * 0.6 + kf.r * 0.25 + kf.g * 0.15 - 0.53 ) * 1.5 * kWear );
kWr = max( kWr, kWear * 0.55 * smoothstep( 0.35, 0.9, kf.b ) * smoothstep( 0.45, 0.6, kn.r ) );
float kDr = saturate( kDirt * ( kCav * 0.9 + ( 1.0 - kAO ) * 0.9 + smoothstep( 0.35, 1.0, kn.r * 0.55 + kf.r * 0.45 ) * 0.3 ) ) * ( 1.0 - kWr );
float kHeat = saturate( vKit.z + kRadial * smoothstep( kCoreRange.y, kCoreRange.x, distance( vKW, kCore ) ) );
diffuseColor.rgb *= 1.0 + kTone * ( fract( vKit.w * 7.31 ) - 0.5 ) + kTone * ( kn.r - 0.5 );
diffuseColor.rgb = mix( diffuseColor.rgb, kWearColor, kWr );
diffuseColor.rgb = mix( diffuseColor.rgb, kDirtColor, kDr * 0.8 );
diffuseColor.rgb *= mix( vec3( 1.0 ), kTemper( saturate( kHeat * kTint + ( kn.r - 0.5 ) * 0.35 * kTint * step( 0.02, kHeat ) ) ), step( 0.001, kTint ) );
`;

const ROUGHNESS = /* glsl */ `
float roughnessFactor = roughness + ( kn.r - 0.5 ) * kRoughVar + ( kf.g - 0.5 ) * kRoughVar * 0.6 + kf.b * 0.12 * kRoughVar;
#ifdef KIT_RELIEF
roughnessFactor += ( kr.a - 0.5 ) * kPanel * 0.35;
#endif
roughnessFactor = mix( roughnessFactor, kWearRough + ( kf.g - 0.5 ) * 0.2, kWr );
roughnessFactor = clamp( mix( 0.85, mix( roughnessFactor, 0.86, kDr ), kSlim ), 0.05, 1.0 );`;

const METALNESS = /* glsl */ `
float metalnessFactor = mix( mix( metalness, 1.0, kWr ), 0.15, kDr * 0.8 );
#ifdef KIT_RELIEF
metalnessFactor *= 1.0 - kPale;
#endif`;

const NORMAL = /* glsl */ `
{
  vec3 g = kTriSlope( kp, kw, vec4( kBump, 0.0, 0.0, 0.0 ) );
#ifndef KIT_LITE
  if ( kPit > 0.0 ) g += kTriSlope( kp * 5.3 + 0.37, kw, vec4( kPit * 0.6, kPit, 0.0, 0.0 ) );
#endif
  g -= vKN * dot( g, vKN );
  normal = normalize( normal - vKM * g );
#if defined( KIT_BRUSH ) || defined( KIT_RELIEF )
  mat3 kT = kFrame( - vViewPosition, normal, vKUv );
#ifdef KIT_BRUSH
  normal = normalize( normal + kT[ 1 ] * kb * kBrush );
#endif
#ifdef KIT_RELIEF
  vec2 kq = ( kr.rg - 0.498 ) * 2.0;
  normal = normalize( normal + ( kT[ 0 ] * kq.x * sign( kReliefS.x ) + kT[ 1 ] * kq.y * sign( kReliefS.y ) ) * kReliefS.z );
#endif
#endif
}`;

const EMISSION = /* glsl */ `
#ifdef KIT_WIN
{
  vec3 kwn = texture2D( kWin, vKUv * kReliefS.xy + 0.5 ).rgb;
  totalEmissiveRadiance += kwn * kwn * kWinK * kWinPower;
}
#endif
if ( kGlow > 0.0 ) {
  float kd = 0.5 + 0.5 * sin( kTime * 0.7 + kn.r * 9.0 + vKit.w * 6.0 );
  float open = smoothstep( 0.3, 0.72, kn.r ), crack = 1.0 - smoothstep( 0.0, 0.05 + 0.4 * open, kn.a + ( kf.r - 0.5 ) * 0.3 ), scale = smoothstep( 0.2, 0.8, kf.r * 0.7 + kf.g * 0.3 );
  float field = mix( 1.0, saturate( crack * ( 0.35 + 0.65 * open ) + open * 0.45 * scale + 0.22 * scale + kd * 0.05 ), kCrust );
  float K = mix( 700.0, kGlowT, pow( saturate( kHeat ), 0.8 ) * field ) * mix( 0.72, 1.0, saturate( kPower ) );
  float e = pow( max( K - 720.0, 0.0 ) / 1500.0, 3.2 );
  totalEmissiveRadiance += kBlackbody( K ) * e * kGlow * kPower;
  diffuseColor.rgb *= 1.0 - 0.6 * saturate( e );
}`;

const OCCLUSION = /* glsl */ `
{
  float a = kAO;
  reflectedLight.indirectDiffuse *= a;
  float nv = saturate( dot( geometryNormal, geometryViewDir ) );
  /* beside the edge of a part it may come out under 0, and three.js takes a power of it */
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( nv, max( a, 0.0 ), material.roughness ) * mix( 1.0, a, 0.6 );
  reflectedLight.directDiffuse *= mix( 1.0, a, 0.35 );
  reflectedLight.directSpecular *= mix( 1.0, a, 0.35 );
}`;

/** The light of the dust before a far machine. */
const DUST = [0.014, 0.0095, 0.0065];
/** A machine is in the way of its own light: across its ball, from the first of these to the second, it gets that (kHole). */
const BODY_LIT = [-0.3, 0.16];
/* Reflected light has a ceiling, or single pixels would flare in the bloom. It is lower towards the rim. A machine that
   is not told where the hole is has no way to it, and the direction of no way is no number. */
const CEILING = /* glsl */ `{
  vec3 e = min( totalEmissiveRadiance, vec3( kMax.y ) ), l = max( outgoingLight - totalEmissiveRadiance, vec3( 0.0 ) ) * kStage;
  float kC = mix( 0.22, kMax.x, smoothstep( 0.02, 0.34, abs( dot( normal, normalize( vViewPosition ) ) ) ) );
  if ( kHole.w > 0.0 ) l *= mix( 1.0, smoothstep( ${BODY_LIT[0].toFixed(2)}, ${BODY_LIT[1].toFixed(2)}, dot( vKW - kRig.xyz, normalize( kHole.xyz - kRig.xyz ) ) / kRig.w ), kHole.w );
  l *= kC / max( kC, max( l.r, max( l.g, l.b ) ) );
  outgoingLight = mix( l + e, vec3( ${DUST.join(', ')} ), kDust );
}
#include <opaque_fragment>`;

/* The environment is seen from inside a ball the size of the machine, not from infinitely far away. */
const BALL_REFLECTION = `reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
  {
    vec3 q = ( vKW - kRig.xyz ) / kRig.w;
    float b = dot( q, reflectVec ), d = b * b - dot( q, q ) + 1.0;
    if ( d > 0.0 && dot( q, q ) < 1.0 ) reflectVec = normalize( q + reflectVec * ( sqrt( d ) - b ) );
  }`;

/* The highlight of a light with a radius: the nearest point of the light to the mirror direction, its energy spread out. */
const SIZED_HIGHLIGHT = `vec3 kR = reflect( - geometryViewDir, geometryNormal ), kC = dot( directLight.direction, kR ) * kR - directLight.direction;
	vec3 kL = normalize( directLight.direction + kC * saturate( kRad / max( length( kC ), 1e-4 ) ) );
	float kA = pow2( material.roughness ), kE = kA / saturate( kA + kRad * 0.5 );
	vec3 specularBRDF = BRDF_GGX( kL, geometryViewDir, geometryNormal, material ) * kE * kE;`;

/** The hole's light comes to every machine from where the hole is in the picture, and not from one place for all. Shaders of three's that know nothing of it have no kHole. */
const FROM_THE_HOLE = ['vec3 lVector = pointLight.position - geometryPosition;', 'vec3 lVector = pointLight.position + mat3( viewMatrix ) * kHole.xyz - geometryPosition;'] as const;

/** What each kind of light says about its size, after the line of three's that reads its colour. */
const LIGHT_SIZES = [
  ['light.color = directionalLight.color;', 'kRad = kLightRadius.z;'],
  [
    'light.color = pointLight.color;',
    'kRad = kLightRadius.x / lightDistance; lightDistance = max( lightDistance, kLightRadius.x * 2.4 );',
  ],
  ['light.color = spotLight.color * spotAttenuation;', 'kRad = kLightRadius.y / lightDistance;'],
] as const;

function patchLights(fragment: string): string {
  const chunk = THREE.ShaderChunk;
  const reflection = patchShader(
    chunk.envmap_physical_pars_fragment,
    'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',
    BALL_REFLECTION,
  );
  const lights = LIGHT_SIZES.reduce(
    (source, [anchor, size]) => patchShader(source, anchor, `${anchor} ${size}`),
    patchShader(chunk.lights_pars_begin, ...FROM_THE_HOLE),
  );
  const highlight = patchShader(
    chunk.lights_physical_pars_fragment,
    'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
    SIZED_HIGHLIGHT,
  );
  const withReflection = patchShader(fragment, '#include <envmap_physical_pars_fragment>', reflection);
  const withLights = patchShader(withReflection, '#include <lights_pars_begin>', lights);
  return patchShader(withLights, '#include <lights_physical_pars_fragment>', highlight);
}

/** Multisampling would extrapolate normals past the edge of bevels narrower than a pixel, which sparkles. */
const atCentroid = (chunk: string) =>
  patchShader(chunk, 'varying vec3 vNormal;', 'centroid varying vec3 vNormal;', 'vNormal varying');

export function metalVertexShader(source: string): string {
  const patches: [string, string][] = [
    ['#include <common>', `#include <common>${VERTEX_PARS}`],
    ['#include <project_vertex>', VERTEX_MAIN],
    ['#include <normal_pars_vertex>', atCentroid(THREE.ShaderChunk.normal_pars_vertex)],
  ];
  return patches.reduce((shader, [anchor, code]) => patchShader(shader, anchor, code), source);
}

export function metalFragmentShader(source: string): string {
  const patches: [string, string][] = [
    ['#include <common>', `#include <common>${FRAGMENT_PARS}`],
    ['#include <normal_pars_fragment>', atCentroid(THREE.ShaderChunk.normal_pars_fragment)],
    ['#include <color_fragment>', `#include <color_fragment>${SURFACE}`],
    ['#include <roughnessmap_fragment>', ROUGHNESS],
    ['#include <metalnessmap_fragment>', METALNESS],
    ['#include <normal_fragment_maps>', NORMAL],
    ['#include <emissivemap_fragment>', EMISSION],
    ['#include <aomap_fragment>', OCCLUSION],
    ['#include <opaque_fragment>', CEILING],
  ];
  return patchLights(patches.reduce((shader, [anchor, code]) => patchShader(shader, anchor, code), source));
}
