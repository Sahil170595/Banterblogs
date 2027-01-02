// The galaxy in space. Lengths are in units of which there are eight from where the film begins (the origin) to the
// core; x runs to the core, y to the left of that, z out of the plane. The design says what is seen in every direction
// from the origin; here every part of it is given a place: how far off it is there, how that rises and falls, and how
// deep it is. Seen from the origin it all falls into the design again, and from anywhere else it does not.

/** Bearing and height over the plane as angles from the origin, and how a map of them is laid out. */
export const FRAME = /* glsl */ `
#define TAU 6.28318530718
#define DEG 57.2957795
const vec3 CORE = vec3(8., 0., 0.);
// half the width and height of the map about the core, and of the one all round
const vec2 HALF_CORE = vec2(.69813, .34907), HALF_ROUND = vec2(3.14159265, .32725);
vec2 mapUv(vec2 at, vec2 half_) { return at / (2. * half_) + .5; }
vec2 bearingOf(vec3 p) { return vec2(atan(p.y, p.x), asin(clamp(p.z / length(p), -1., 1.))); }
`;

/** The old stars about the core: a body with a heart. */
export const BULGE = /* glsl */ `
// light of one unit of way, at c from the core
float bulgeAt(vec3 c) {
  c *= c;
  return 1.42 * exp(-2.1 * pow(dot(c, vec3(.388, .388, 2.05)), .82)) + 5.17 * exp(-1.7 * pow(dot(c, vec3(1.695, 1.695, 6.1)), .6));
}
// All of it along a ray from the lens on, read the closer the nearer it is to the core.
const float REACH = 3.;
const int READ = 14;
float bulgeAlong(vec3 eye, vec3 d, float from) {
  vec3 e = d * vec3(1., 1., 4.);
  float mid = dot(e, CORE - eye) / dot(e, d), sum = 0.;
  for (int i = 0; i < READ; i++) {
    float s = (float(i) + .5) / float(READ) * 2. - 1., wide = REACH * (2.4 * s * s + .2) * 2. / float(READ),
          t = mid + REACH * s * (.8 * s * s + .2);
    sum += bulgeAt(eye + d * t - CORE) * wide * clamp((t - from) / wide + .5, 0., 1.);
  }
  return sum;
}
`;

/** Of the fine structure that comes round again: how it is turned, so that no seam runs along the plane. */
export const GRAIN_FRAME = /* glsl */ `
const mat3 SKEW = mat3(.7391, .3862, -.5519, -.6122, .7317, -.2994, .2882, .5592, .7774);
// what is stored of a sum of noise
const float KEPT = .8;
`;

/** How deep inside the dust a place is, is kept from the first of these on, over so much. */
export const DEEP = /* glsl */ `
const vec2 DEEP = vec2(-2.4, 4.);
`;

/** What dust takes of red, green and blue. It reddens what it half hides. */
export const TAKES = /* glsl */ `
const vec3 TAKES = vec3(.86, 1.06, 1.35);
`;

/**
 * How far off each part of the design is. The four walls of the rift are kept from the farthest to the nearest. Then
 * come the glowing gas, the haze before the star clouds, those clouds in two sheets, and what the bulge is seen through.
 */
export const DEPTHS = /* glsl */ `
const int GAS = 4, HAZE = 5, NEAR_CLOUDS = 6, FAR_CLOUDS = 7, OLD = 8;
const float GAS_AT = 5.1, HAZE_BEFORE = .2, OLD_AT = 7.;
// beside how far off the star clouds are: the share of them that is on the farther sheet
uniform sampler2D tWalls, tShining;
const vec4 WALLS_FAR = vec4(5.75, 4.1, 2.6, 1.5);
const vec2 CLOUDS_FAR = vec2(6.5, 7.35);
vec4 wallsAt(vec2 uv) { return WALLS_FAR * (1. + textureLod(tWalls, uv, 0.)); }
vec2 sheetsAt(vec2 uv) { return CLOUDS_FAR * (1. + textureLod(tShining, uv, 0.).xy); }
float farOff(int n, vec2 at) {
  vec2 uv = mapUv(at, HALF_ROUND);
  if (n < 4) return wallsAt(uv)[n];
  if (n == GAS || n == OLD) return n == GAS ? GAS_AT : OLD_AT;
  vec2 clouds = sheetsAt(uv);
  return n == HAZE ? clouds.x - HAZE_BEFORE : n == NEAR_CLOUDS ? clouds.x : clouds.y;
}
`;

/**
 * Reading the maps the design was worked out into, and the fine structure that goes on where they end. isCrisp: maps that
 * are magnified are read with care. It is written into the program: asked in it, the driver took up to twice as long.
 */
export const mapsRead = (isCrisp: boolean): string => /* glsl */ `
uniform sampler2D tLightCore, tLightRound, tDustCore, tDustRound, tFoldCore, tFoldRound;
uniform sampler3D tGrain;
// texels along the block of fine structure
uniform float uGrain;
const bool CRISP = ${isCrisp};
// Catmull-Rom in five taps: a map read at about its own size keeps its edges.
vec4 crisp(sampler2D t, vec2 uv, float lod) {
  vec4 s = textureLod(t, uv, lod);
  if (!CRISP || lod > .5) return s;
  vec2 size = vec2(textureSize(t, 0)), p = uv * size, c = floor(p - .5) + .5, f = p - c,
       w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)),
       w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, a = (c - 1.) / size, b = (c + w2 / w12) / size, e = (c + 2.) / size;
  s = textureLod(t, b, 0.) * w12.x * w12.y + textureLod(t, vec2(a.x, b.y), 0.) * w0.x * w12.y +
           textureLod(t, vec2(e.x, b.y), 0.) * w3.x * w12.y + textureLod(t, vec2(b.x, a.y), 0.) * w12.x * w0.y +
           textureLod(t, vec2(b.x, e.y), 0.) * w12.x * w3.y;
  return clamp(s / (w12.x * w12.y + w0.x * w12.y + w3.x * w12.y + w12.x * w0.y + w12.x * w3.y), 0., 1.);
}
float lodOf(sampler2D t, float half_, float pix) { return max(log2(pix * float(textureSize(t, 0).x) / (2. * half_)) - .35, 0.); }
// pix: of a pixel there, as an angle from the origin. empty: what there is towards the poles, where the maps end
vec4 mapAt(sampler2D core, sampler2D round_, vec2 at, float pix, vec4 empty) {
  vec2 in_ = abs(at) / HALF_CORE;
  float m = smoothstep(.98, .94, max(in_.x, in_.y));
  vec4 c = vec4(0.);
  if (m > 0.) c = crisp(core, mapUv(at, HALF_CORE), lodOf(core, HALF_CORE.x, pix)) * m;
  if (m < 1.) {
    vec4 all = crisp(round_, mapUv(at, HALF_ROUND), lodOf(round_, HALF_ROUND.x, pix));
    c += mix(empty, all, smoothstep(1., .8, abs(at.y) / HALF_ROUND.y)) * (1. - m);
  }
  return c;
}
${DEEP}float deepAt(int n, vec2 at, float pix) { return mapAt(tDustCore, tDustRound, at, pix, vec4(0.))[n] * DEEP.y + DEEP.x; }
// size: of the block, in units; wide: of a pixel there
vec4 grainAt(vec3 p, float size, float wide) {
  return (textureLod(tGrain, SKEW * p / size, max(log2(wide * uGrain / size), 0.)) - .5) / KEPT;
}
`;
