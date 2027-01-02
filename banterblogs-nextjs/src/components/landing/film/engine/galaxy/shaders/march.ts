import { SOUND } from '../../hole/shaders/common';
import { CLOUDS } from './clouds';
import { HEART } from './heart';
import { BENT, LENSING } from './lensing';
import { PACK } from './packed';
import { shining } from './shining';
import { BULGE, DEPTHS, FRAME, GRAIN_FRAME, TAKES, mapsRead } from './space';
import { STARLIGHT } from './starlight';

export interface March {
  /** layers a wall of dust is made of */
  leaves: 3 | 5;
  /** maps that are magnified are read with care */
  isCrisp: boolean;
  region: Region;
}
/**
 * Where the lens is. Each region has a program of its own, without what is not seen from there. A frame was no slower for
 * such a part, but the driver took twice as long over one program with all of them as over the longest of these, and it
 * compiles them side by side.
 *
 * home: where the film begins, as on the first screen and the last. The maps are drawn from there, so all that a pixel
 * shows is met in one direction, and need not be looked for: that makes the frame faster.
 * stars: anywhere else from where the core is a light far off. The sky is seen whole or through a window, as from home.
 * core: before the core, which falls apart into its stars behind its own dust. The hole in it may bend the sky.
 * middle: at the hole, with the crowd of stars about it. All of the sky behind it is far off, as from home.
 */
export type Region = 'home' | 'stars' | 'core' | 'middle';

// Where the ray meets part n, or a layer of it that lies this much farther off: how far that is, and its bearing. Then
// the light the maps have there.
const MEETS = /* glsl */ `
float meet(int n, float farther, int tries, inout vec2 at) {
  float t = -1.;
  for (int i = 0; i < tries; i++) {
    float r = farOff(n, at) * farther, q = along * along - own + r * r;
    if (q < 0.) return -1.;
    t = sqrt(q) - along;
    at = bearingOf(uEye + d * t);
  }
  return t;
}
vec4 lightAt(vec2 at, float pix) { return mapAt(tLightCore, tLightRound, at, pix, vec4(0.)); }
// a layer of wall n, where the middle of that is so deep in the dust
float layerAt(int n, vec2 at, float pix, float near, float whole) { return deepAt(n, at, mix(pix, max(pix, COARSE), near)); }
`;
// The same from home, where main() has read how far off the walls are, and all the light.
const MEETS_AT_HOME = /* glsl */ `
vec4 wallsHere, lightHere;
float meet(int n, float farther, int tries, inout vec2 at) { return (n < 4 ? wallsHere[n] : farOff(n, at)) * farther; }
vec4 lightAt(vec2 at, float pix) { return lightHere; }
float layerAt(int n, vec2 at, float pix, float near, float whole) { return near > 0. ? deepAt(n, at, mix(pix, max(pix, COARSE), near)) : whole; }
`;
const READ_AT_HOME = /* glsl */ `
  wallsHere = wallsAt(mapUv(at, HALF_ROUND));
  lightHere = mapAt(tLightCore, tLightRound, at, soft, vec4(0.));`;

const HOLE_BENDS = /* glsl */ `void bend() { if (uHole.w > 0.) bendAtHole(); }`;
const WINDOW_BENDS = /* glsl */ `void bend() {
  if (uWindow.w >= HALF_TURN) return;
  float cosine = dot(d, uWindow.xyz), sine = length(cross(d, uWindow.xyz)), seen = atan(sine, cosine);
  open_ = inside(seen, uWindow.w);
  if (open_ <= 0.) return;
  float share = narrow(uWindow.w), h = max(.5 * pixel, 1e-5), stands = throughWindow(seen, share);
  turned(uWindow.xyz, sine, cosine, stands, (throughWindow(seen + h, share) - stands) / h);
}`;

const HEART_FROM = /* glsl */ `
// how much of the dust before the core is left then, as a power of what it lets through
const float CLEARS = .4;
// and by so much its glow outshines what is behind it
const float OUTSHINES = 12.;
// The core, as the lens sees it from where it is. It is there before the sky is, and leaves that all as it was.
vec3 heartFrom() {
  mat3 kept = toCamera, bent = straight;
  vec3 before = d;
  float wide = soft, narrow_ = pixel;
  toCamera = transpose(mat3(uCamToWorld)) * uUpright;
  straight = mat3(1.);
  d = ray * toCamera;
  soft = uPix * uRough;
  vec3 axis = CORE - uNear;
  // before the hole itself there is nothing: that is a good part of the picture
  bool isDark = WITHIN && uHole.w > 0. && dot(d, axis) > 0. && passesAt(length(cross(d, normalize(axis))), uHole.w) < EDGE - pixel * uHole.w;
  vec3 light = isDark ? vec3(0.) : heart();
  toCamera = kept;
  straight = bent;
  d = before;
  soft = wide;
  pixel = narrow_;
  arcs = drawn = 0.;
  longer = 1.;
  return light;
}`;
// The crowd is about the hole, not behind it: most of its light comes here straight. From the middle all else is behind.
const HEART_WITHIN = /* glsl */ `
  if (uBody > 0.) {
    core = heartFrom();
    crowd = T.g;
  }`;
const HEART_BEHIND = /* glsl */ `
  if (uBody > 0.) {
    // what is left of the rift lets more of it through, the nearer the lens is: it comes out of the dust as one flies in
    T = pow(T, vec3(mix(1., CLEARS, uClose)));
    if (T.r > NOTHING) core = heartFrom();
    rest.w = T.g;
    crowd = T.g;
  }`;

/**
 * Looks into the galaxy along every pixel: through the walls of dust, the glowing gas, the star clouds and their haze,
 * and into the bulge, from the nearest to the farthest. Each lies at its own place in space, so the lens can pass them.
 * Beside the light it leaves the star in that (apart.ts), and how much comes through each of them, by which the other
 * single stars are dimmed (stars.ts).
 */
export const marchFragment = ({ leaves, isCrisp, region }: March): string => {
  const isAllFar = region === 'home' || region === 'middle';
  const isNearCore = region === 'core' || region === 'middle';
  return /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
in vec2 vUv;
out uvec4 o;
uniform mat4 uCamToWorld;
uniform vec4 uProj;
uniform mat3 uFrame;
uniform vec3 uEye;
uniform float uPix;
uniform bool uScene;
// pixels of the picture to one of these
uniform float uRough;
uniform sampler2D tScene;
uniform vec2 uScenePx;
// layers a wall of dust is made of
const int LEAVES = ${leaves};
// how near the lens is to the core, 0 to 1: from far the bulge is what the design says, from near it is a place
uniform float uClose;
// how far it has left the star clouds before the core behind, 0 to 1
uniform float uAmid;
// how far it has come among the dust
uniform float uAmong;
// how much of the sky there is, 0 to 1, of the light of the core, of the stars in that, and of the glow between those
uniform float uSky, uHeart, uBody, uGlow;
// Where the lens is and how the galaxy stands, for the core. In the middle the sky is drawn from elsewhere.
uniform vec3 uNear;
uniform mat3 uUpright;
const bool WITHIN = ${region === 'middle'};
${SOUND}
${FRAME}
${GRAIN_FRAME}
${TAKES}
${BULGE}
${DEPTHS}
${mapsRead(isCrisp)}
${LENSING}
${BENT}
${STARLIGHT}
${PACK}

// what is left of the light that comes along the ray
vec3 T;
float along, own;
// what the fine structure is on the whole
vec4 even;
// how wide a pixel is for dust and for light that is no star: read the wider, the more it is drawn out
float soft;

// of a pixel, as an angle from the origin
float seenFrom(float t, float r) { return t * soft / r; }

// how far from the origin each part is, about; the fine structure keeps one size on it
const float ABOUT[9] = float[9](5.75, 4.1, 2.6, 1.5, 5.1, 6.3, 6.5, 7.35, 7.);
// Coarser than this, as an angle from the origin, the maps are read once the lens is near: their fine structure is
// flat. In its place comes the same in space, as strong as they had it.
const float COARSE = .011;
${isAllFar ? MEETS_AT_HOME : MEETS}
const vec2 NEARING = vec2(2.8, 1.1);
// of dust, heaps, frayed edges and haze: how strong the next five octaves are against five of them
const vec4 WEAKER = vec4(.093, .21, .37, .125);
// The fine tears that go on where the maps end, down to a pixel, or, from near, where they are read coarsely.
struct Fine { vec4 on, in_; };
Fine fineAt(vec3 p, float about, float wide, float near) {
  Fine f = Fine(vec4(0.), vec4(0.));
  float size = .0084 * about, seen = smoothstep(.09, .03, wide / size);
  if (seen * (1. - near) > 0.) f.on = (grainAt(p, size, wide) - even) * seen * (1. - near);
  if (near > 0.) f.in_ = (grainAt(p, .09 * about, wide) - even + WEAKER * (grainAt(p, .0029 * about, wide) - even)) * near;
  return f;
}

// ---- dust
// of each wall: half its depth, how much it takes, and what its folds do to that
const vec4 DEEPNESS = vec4(.035, .05, .06, .06), MUCH = vec4(1.5, 3.4, 1.6, 1.8), FOLDS = vec4(3.2, 3.4, 3.2, 3.2);
// Its middle layer has the outline the design says; the others are torn away from that, and end a little sooner.
const float LAYERS[5] = float[5](0., -1., 1., -.5, .5), SHARE[5] = float[5](.4, .1, .1, .2, .2);
const float TORN = 1.7, SOONER = .3;
// a texel of the map about the core, as an angle; where that is larger than a pixel, the outline is drawn as sharp
const float TEXEL = .00034;
// nearer than this a wall is gone
const vec2 GONE = vec2(.03, .2);
// A thin skirt, then the edge itself, then ever more to look through.
float edgeOf(float s, float sharp) {
  return .09 * exp(min(s, 0.) * 2.6) + .28 * smoothstep(-.02 * sharp, .08 * sharp, s) + .24 * smoothstep(0., .24, s) + .39 * smoothstep(0., .5, s);
}
// less light than this is none
const float NOTHING = .0004;
vec3 wall(int n, inout vec2 at) {
  if (T.r < NOTHING) return vec3(0.);
  float mid = meet(n, 1., 2, at);
  if (mid < GONE.x) return vec3(0.);
  float r = length(uEye + d * mid), pix = seenFrom(mid, r), near = smoothstep(NEARING.x, NEARING.y, mid);
  float whole = near < 1. ? deepAt(n, at, pix) : 0.;
  if (near > 0.) whole = mix(whole, deepAt(n, at, max(pix, COARSE)), near);
  if (whole < -2.3 && mid > 1.5) return vec3(0.);
  float fold = mapAt(tFoldCore, tFoldRound, at, mix(pix, max(pix, COARSE), near), vec4(.5))[n] - .5, tau = 0.;
  for (int i = 0; i < LEAVES; i++) {
    float x = LAYERS[i], t = mid, s = whole;
    vec2 there = at;
    vec3 p = uEye + d * mid;
    if (i > 0) {
      t = meet(n, 1. + x * DEEPNESS[n], 2, there);
      if (t < GONE.x) continue;
      p = uEye + d * t;
      s = layerAt(n, there, pix, near, whole) - SOONER * x * x;
      s += TORN * abs(x) * (grainAt(p, .20 * ABOUT[n], t * soft).r - even.r);
    }
    Fine f = fineAt(p, ABOUT[n], t * soft, near);
    s += .3 * f.on.r + 2.3 * f.in_.r;
    if (s > -1.6) tau += SHARE[i] * edgeOf(s, clamp(pix / TEXEL, .2, 1.)) * exp(2. * f.in_.b) * smoothstep(GONE.x, GONE.y, t);
  }
  if (LEAVES < 5) tau *= 1. / .6;
  vec3 kept = exp(-tau * MUCH[n] * exp(FOLDS[n] * (fold - .12)) * TAKES);
  // dust gives back a little of the light about it: a dull brown, most where it is thin
  vec3 dull = vec3(1., .60, .37) * .0068 * exp(-abs(at.y) * 6.) * (.35 + .65 * exp(-at.x * at.x * 5.)) * (1. - kept) * (.25 + .75 * kept) * (1. - arcs);
  vec3 seen = T * dull;
  T *= kept;
  return seen;
}

// ---- light${shining(isNearCore)}
// solid things hide the sky wholly here
bool isHidden() {
  for (int i = 0; i < 4; i++)
    if (textureLod(tScene, vUv + (vec2(i & 1, i >> 1) - .5) * uScenePx * uRough, 0.).a < .985) return false;
  return true;
}
const float GAIN = 1.16;
${isNearCore ? HOLE_BENDS + CLOUDS + HEART + HEART_FROM : WINDOW_BENDS}
void main() {
  o = packed_(vec3(0.), vec3(0.), vec4(1.), vec4(1.));
  vec4 walls, rest;
  if (uScene && isHidden()) return;
  ray = normalize(vec3((vUv * 2. - 1. + uProj.zw) / uProj.xy, -1.));
  toCamera = transpose(mat3(uCamToWorld)) * uFrame;
  d = ray * toCamera;
  pixel = soft = uPix * uRough;
  T = vec3(1.);
  even = grainAt(vec3(.5), 1., 2.);
  vec3 core = vec3(0.);
  float crowd = 1.;${region === 'middle' ? HEART_WITHIN : ''}
  bend();
  soft = pixel * longer;
  if (open_ <= 0.) {
    o = packed_(vec3(0.), vec3(0.), vec4(0.), vec4(0., crowd, 0., 0.));
    return;
  }
  along = dot(uEye, d);
  own = dot(uEye, uEye);
  vec3 col = vec3(0.);
  vec2 at = bearingOf(uEye + d * 2.);${isAllFar ? READ_AT_HOME : ''}
  for (int n = 3; n >= 0; n--) {
    if (n == 0) col += glowing(at);
    col += wall(n, at);
    walls[3 - n] = T.g;
  }
  if (T.r > NOTHING) col += shining(at);
  rest = T.gggg;
  // in the glow of the core one sees the sky behind it no sooner than that goes
  col *= uSky${isNearCore ? ' / (1. + OUTSHINES * glare)' : ''};${region === 'core' ? HEART_BEHIND : ''}
  rest.y = crowd;
  col = (col + core) * open_ * GAIN;
  if (!isSound(col)) col = vec3(0.);
  rest.z = dusty * open_ * GAIN / max(brightness(col), 1e-6);
  o = packed_(col, lone * open_ * GAIN, walls, rest);
}
`;
};
