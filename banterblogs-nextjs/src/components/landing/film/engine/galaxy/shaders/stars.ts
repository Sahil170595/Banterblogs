import { PCG } from '../../hole/shaders/common';
import { IMAGES } from '../orbits';
import { RADII } from '../sagittarius';
import { NOISE } from './noise';
import { LENSING } from './lensing';
import { UNPACK_SHARES } from './packed';
import { OWN_TIME } from './round';
import { BULGE, DEPTHS, FRAME } from './space';

/** Texels to a row of the map that holds the places of the stars. */
export const PLACES_WIDE = 2048;

/**
 * A place in space for every star, and beside it how bright it is from where the film begins. The first uSparse of them
 * are the single stars of the first screen, which stand anywhere about the plane. The others are the swarm: too faint to
 * be seen from there, in the bulge and in the star clouds, where the lens comes.
 */
export const PLACES_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform int uSparse;
uniform sampler2D tLightRound;
${NOISE}
${FRAME}
${BULGE}
${DEPTHS}
// of the single stars: distance from nearest to farthest; few stand before the rift, and those are bright, as many faint
// ones would lie over its black like noise
const float NEAREST = 1.1, BEHIND = 2.5, FARTHEST = 9.5, BEFORE = .07, BRIGHTER = 3.2;
const float IN_DISK = .8;
// few are bright: light goes with this power of the rank
const float POWER = .74, FAINTEST = .011, BRIGHTEST = 9.;
float laplace(float h, float wide) { return -sign(h - .5) * wide * log(max(1. - 2. * abs(h - .5), 1e-5)); }
vec3 towards(float l, float b) { return vec3(cos(b) * vec2(cos(l), sin(l)), sin(b)); }

const int THROWS = 12;
// share of the swarm that belongs to the bulge, and how far that reaches along the plane and out of it
const float IN_BULGE = .7;
const vec3 REACHES = vec3(1.9, 1.9, .95);
// share of the swarm in the crowd in the very middle, and how wide that is
const float IN_CROWD = .1, CROWD = .06;
vec3 inCrowd(vec3 g) {
  float up = g.x * 2. - 1., turn = g.y * TAU;
  return CORE + vec3(sqrt(1. - up * up) * vec2(cos(turn), sin(turn)), up * .7) * min(CROWD * pow(g.z / (1.002 - g.z), .55), 1.2);
}
// Each throws some places and keeps one, the likelier the more light there is.
vec3 inBulge(uvec2 id) {
  vec3 kept = CORE;
  float sum = 0.;
  for (int i = 0; i < min(THROWS, uMost); i++) {
    vec3 g = random3(uvec3(id, 10 + i)), k = random3(uvec3(id, 200 + i));
    float up = g.x * 2. - 1., turn = g.y * TAU, away = pow(g.z, 1.4);
    vec3 c = vec3(sqrt(1. - up * up) * vec2(cos(turn), sin(turn)), up) * away * REACHES;
    // as many throws fall on a shell as the power above says
    float w = bulgeAt(c) * away * away * pow(away + 1e-3, .286);
    sum += w;
    if (k.y * sum < w) kept = CORE + c;
  }
  return kept;
}
vec3 inClouds(uvec2 id) {
  vec2 kept = vec2(0.);
  float sum = 0.;
  for (int i = 0; i < min(THROWS, uMost); i++) {
    vec3 g = random3(uvec3(id, 10 + i)), k = random3(uvec3(id, 200 + i));
    vec2 at = vec2(k.x < .7 ? laplace(g.x, .45) : (g.x - .5) * TAU, laplace(g.y, .07));
    if (abs(at.x) > 3.14 || abs(at.y) > .3) continue;
    float odds = (.7 * exp(-abs(at.x) / .45) / .9 + .3 / TAU) * exp(-abs(at.y) / .07), light = textureLod(tLightRound, mapUv(at, HALF_ROUND), 1.).g;
    float w = min(light * light * light * 24., 3.) / odds;
    sum += w;
    if (k.y * sum < w) kept = at;
  }
  vec3 h = random3(uvec3(id, 7));
  return towards(kept.x, kept.y) * farOff(h.y < textureLod(tShining, mapUv(kept, HALF_ROUND), 0.).z ? FAR_CLOUDS : NEAR_CLOUDS, kept) * (1. + laplace(h.x, .035));
}
void main() {
  uvec2 id = uvec2(gl_FragCoord.xy);
  vec3 h = random3(uvec3(id, 5)), g = random3(uvec3(id, 6));
  if (int(id.y) * ${PLACES_WIDE} + int(id.x) >= uSparse) {
    o = vec4(h.z < IN_CROWD ? inCrowd(g) : h.y < IN_BULGE ? inBulge(id) : inClouds(id), min(.00022 / pow(h.x + 1e-5, .72), .03));
    return;
  }
  bool isBefore = h.y < BEFORE;
  float away = isBefore ? NEAREST * pow(BEHIND / NEAREST, g.x) : BEHIND * pow(FARTHEST / BEHIND, g.x);
  float thick = mix(.3, .05, min(1., log(away / NEAREST) / 1.4)), b = h.z < IN_DISK ? clamp(laplace(g.y, thick), -1.5, 1.5) : asin(g.y * 2. - 1.);
  o = vec4(towards(g.z * TAU, b) * away, min(FAINTEST * (isBefore ? BRIGHTER : 1.) / pow(h.x + 1e-6, POWER), BRIGHTEST));
}
`;

const POINT_VERTEX = /* glsl */ `
precision highp usampler2D;
uniform mat4 viewMatrix, projectionMatrix;
uniform mat3 uFrame;
uniform vec3 uEye;
uniform usampler2D tSeen;
uniform float uShare;
${OWN_TIME}
// the lens is in the middle of the galaxy, and all of the sky is far
uniform bool uWithin;
out vec3 c;
out float sharp, halo;
// fainter than this nobody sees it
const float LEAST = .0015;
const float RED = .86 / 1.06, BLUE = 1.35 / 1.06;
void hide() {
  gl_Position = vec4(2., 2., 2., 1.);
  gl_PointSize = 0.;
}
${DEPTHS}
${UNPACK_SHARES}
${LENSING}
// how much light comes through from there: what stands before it is told by its own place, not by its distance
float through(vec2 screen, vec3 p) {
  float r = length(p);
  vec2 at = mapUv(bearingOf(p), HALF_ROUND);
  uvec4 seen = texelFetch(tSeen, clamp(ivec2(screen * vec2(textureSize(tSeen, 0))), ivec2(0), textureSize(tSeen, 0) - 1), 0);
  vec4 a = shares(seen.z), b = shares(seen.w);
  if (r > 7.45) return b.w;
  if (r > 7.16) return b.x;
  vec4 walls = wallsAt(at);
  if (r > sheetsAt(at).x - HAZE_BEFORE) return b.x;
  return r > walls.x ? a.w : r > walls.y ? a.z : r > walls.z ? a.y : r > walls.w ? a.x : 1.;
}
// farther from right behind the hole than this, the second image of a star is too faint to see
const float SECOND = 1.2;
// Where a star at q is seen, past the hole or through the window. hole: the way to that in the frame of q.
// isSecond: of its two images, the faint one on the other side.
vec3 seenPast(vec3 q, vec3 hole, float share, bool isSecond, out float gain) {
  float far = length(q);
  bool isPast = uHole.w > 0.;
  gain = 1.;
  if (!isPast && uWindow.w >= HALF_TURN) return q;
  vec3 axis = isPast ? hole : uWindow.xyz, side = q / far - axis * dot(q / far, axis);
  float sine = length(side), stands = atan(sine, dot(q, axis) / far), seen;
  if (isPast) {
    if (isSecond) {
      seen = -seenAt(-stands, uHole.w, share, gain);
      gain *= smoothstep(SECOND, .45 * SECOND, stands);
    } else {
      if (stands > 1.5 || share <= 0. || sine < 1e-7) return q;
      seen = seenAt(stands, uHole.w, share, gain);
    }
  } else {
    seen = inWindow(stands, narrow(uWindow.w));
    // what is drawn together is fainter by as much, or many stars would add up to a fog
    float drawn = sin(seen) / max(sine, 1e-6);
    gain = inside(seen, uWindow.w) * drawn * drawn;
  }
  return far * (axis * cos(seen) + side / sine * sin(seen));
}
// Where a star at q is seen that stands in the crowd about the hole, nearer than that or farther off, and so is bent less.
// from: where the lens is from the hole, in its radii, as q is.
vec3 seenAmong(vec3 q, vec3 from, bool isSecond, out float gain) {
  float far = length(from), off = length(q);
  vec3 axis = -from / far;
  q = seenPast(q, axis, clamp(1. - far * dot(q, axis) / (off * off), 0., 1.), isSecond, gain);
  // one that is nearer than the hole and right before it would look like a star inside of it, or like dust on the screen
  if (dot(normalize(q), axis) > sqrt(1. - pow(EDGE / far, 2.) * (1. - 1. / far))) gain = 0.;
  return q;
}
// of the light of the crowd about the hole, how much comes through
float throughCrowd(vec2 screen) {
  return shares(texelFetch(tSeen, clamp(ivec2(screen * vec2(textureSize(tSeen, 0))), ivec2(0), textureSize(tSeen, 0) - 1), 0).w).y;
}
// a star at q from the lens that shines so bright. frame: of q in the world. kind: 0 to 1, its colour. isNear: it belongs
// to the crowd about the hole, before all of the sky
void put(mat3 frame, vec3 q, float light, float kind, bool isNear) {
  vec4 v = vec4(mat3(viewMatrix) * (frame * q), 1.);
  gl_Position = projectionMatrix * v;
  if (v.z > -1e-4 || any(greaterThan(abs(gl_Position.xy), vec2(gl_Position.w * 1.02)))) {
    hide();
    return;
  }
  gl_Position.z = 0.;
  if (light < LEAST) {
    hide();
    return;
  }
  vec2 screen = gl_Position.xy / gl_Position.w * .5 + .5;
  float T = !isNear ? through(screen, uEye + q) : throughCrowd(screen);
  float L = light * T;
  if (L < LEAST) {
    hide();
    return;
  }
  vec3 tint = kind < .22 ? vec3(1., .62, .34) : kind < .55 ? vec3(1., .82, .60) : vec3(1., .95, .88);
  c = tint * light * pow(vec3(T), vec3(RED, 1., BLUE));
  // a point is a point: only the brightest are a little wider, and have a tight glow
  float sz = mix(.50, .66, smoothstep(.5, 6., L)) * mix(1., min(uShare, 1.25), smoothstep(.2, 1.6, L));
  halo = smoothstep(1.2, 7., L);
  sharp = 1. / (2. * sz * sz);
  gl_PointSize = halo > 0. ? 15. * uShare : max(sz * 7., 3.);
}
`;

const POINT_HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform float uSky;
`;

/** The stars of the whole galaxy, each at its own place. */
export const STARS_VERTEX = /* glsl */ `
${POINT_HEAD}
uniform sampler2D tPlaces;
// the first so many are the single stars of the first screen; how bright the others are, the swarm
uniform int uSparse, uAll;
uniform float uSwarm, uTwinkles;
// how many of them twinkle and by how much: on the way, and where the reader stays
const vec2 GLINT = vec2(.06, .35), TWINKLE = vec2(.6, .8);
${FRAME}
${POINT_VERTEX}
void main() {
  // past the hole every star is seen twice
  int id = gl_VertexID % uAll;
  vec4 s = texelFetch(tPlaces, ivec2(id % ${PLACES_WIDE}, id / ${PLACES_WIDE}), 0);
  vec3 q = s.xyz - uEye;
  float away = length(q), kind = fract(float(id) * .61803399), glint = fract(float(id) * .7548777);
  // nearer than from where the film begins it is brighter, but never a lamp
  float light = min(s.w * pow(length(s.xyz) / max(away, .02), 1.8), 6.) * smoothstep(.02, .06, away);
  vec2 twinkle = mix(GLINT, TWINKLE, uTwinkles);
  if (glint < twinkle.x) {
    float there, time = timeOf(kind, there);
    light *= 1. + there * twinkle.y * sin(time * (.9 + 1.7 * kind) + kind * 40.) * sin(time * .37 + kind * 91.);
  }
  float gain;
  q = seenPast(q, uHole.xyz, 1., gl_VertexID >= uAll, gain);
  if (id >= uSparse) light *= uSwarm;
  // Drawn together and made brighter they would be beads, all alike: most stay faint, a few are bright.
  if (uWithin) light *= .3 + 6. * pow(fract(float(id) * .5698403), 7.);
  put(uFrame, q, light * gain * uSky, kind, false);
}`;

/** Finer sets about the lens: a cube of stars at every size, which goes on for ever because it comes round again. */
export const NEAR_STARS_VERTEX = /* glsl */ `
${POINT_HEAD}
uniform int uEach;
// where the lens is, how the galaxy stands, and how much there is of these
uniform vec3 uNear;
uniform mat3 uUpright;
uniform float uFinest, uPassing;
// and where it is from the hole, in the radii of that; so many of them are one unit
uniform vec3 uFrom;
const float RADII = ${RADII.toFixed(1)};
${FRAME}
${BULGE}
${POINT_VERTEX}
${PCG}
void main() {
  int set = gl_VertexID / uEach;
  float size = uFinest * pow(3., float(set));
  vec3 h = vec3(pcg(uvec3(gl_VertexID, set, 3))) / 4294967296., k = vec3(pcg(uvec3(gl_VertexID, set, 4))) / 4294967296.;
  vec3 q = (fract(h - uNear / size + .5) - .5) * size, p = uNear + q;
  float away = length(q), rim = smoothstep(.5, .34, away / size), r = length(p);
  float crowd = .05 * exp(-abs(p.z) / .5) + .25 * bulgeAt(p - CORE);
  if (k.x > crowd || rim <= 0. || uPassing <= 0.) {
    hide();
    return;
  }
  float light = min(.014 / pow(k.y + .002, .8) * pow(.2 * size / max(away, .01 * size), 1.5), 6.) * smoothstep(.012, .05, away / size), gain = 1.;
  if (uHole.w > 0.) q = seenAmong(q * RADII, uFrom, false, gain) / RADII;
  put(uUpright, q, uPassing * light * gain * rim, k.z, uWithin);
}`;

/**
 * The crowd about Sagittarius A*. As many stars stand in every shell that is twice as wide as the one before, so there
 * are always some to fly past. The first of them are no part of it: they are the few bright ones that go round the hole
 * (../orbits.ts), each as often as it is seen.
 */
export const CROWD_VERTEX = /* glsl */ `
${POINT_HEAD}
// where the lens is from the hole, in its radii, and the galaxy in the world
uniform vec3 uFrom;
uniform mat3 uUpright;
// how much of the crowd there is
uniform float uCrowd;
// Fainter than this they are not drawn: close to the hole they would be a carpet of specks before the band.
uniform float uThin;
${FRAME}
${POINT_VERTEX}
${PCG}
vec3 random(int id, int kind) { return vec3(pcg(uvec3(id, kind, 77))) / 4294967296.; }
vec3 onSphere(vec2 h) {
  float up = h.x * 2. - 1., turn = h.y * TAU;
  return vec3(sqrt(1. - up * up) * vec2(cos(turn), sin(turn)), up);
}
// Of the bright ones: which way each is seen and how wide it is, and its light. No glow about them, or they would be lamps.
const int BRIGHT = ${IMAGES};
uniform vec4 uWays[BRIGHT];
uniform vec3 uLights[BRIGHT];
void putBright(vec4 way, vec3 light) {
  vec4 v = vec4(mat3(viewMatrix) * (uUpright * way.xyz), 1.), place = projectionMatrix * v;
  if (way.w <= 0. || v.z > -1e-4 || any(greaterThan(abs(place.xy), vec2(place.w * 1.02)))) {
    hide();
    return;
  }
  gl_Position = vec4(place.xy, 0., place.w);
  c = light * throughCrowd(place.xy / place.w * .5 + .5);
  float wide = way.w * max(uShare, 1.);
  halo = 0.;
  sharp = 1. / (2. * wide * wide);
  gl_PointSize = 7. * wide;
}
// the nearest and the farthest of the crowd, and how round it is
const vec2 REACHES = vec2(24., 4500.);
const float ROUND = .8;
// hardly a white one among the old
const float OLD_KINDS = .62;
void main() {
  if (gl_VertexID < BRIGHT) {
    putBright(uWays[gl_VertexID], uLights[gl_VertexID]);
    return;
  }
  vec3 h = random(gl_VertexID, 3), k = random(gl_VertexID, 4);
  float r = REACHES.x * pow(REACHES.y / REACHES.x, h.z), far = length(uFrom), gain;
  vec3 q = onSphere(h.xy) * vec3(1., 1., ROUND) * r - uFrom;
  float off = length(q);
  // a steep law: most are faint, or they would be as even as sand. The brightest are those about the hole, not those
  // about the lens: one sees where the crowd is, all the way in.
  float light = min(.0125 / pow(k.x + .0003, 1.22) - .012, 9.) * mix(.45, 1.25, smoothstep(1.7, .5, r / far));
  light *= pow(r / max(off, .1 * r), .72) * smoothstep(.03, .14, off / far);
  q = seenAmong(q, uFrom, false, gain);
  put(uUpright, q, uCrowd * clamp(light * gain - uThin, 0., 8.), k.y * OLD_KINDS, true);
}`;

export const STARS_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec3 c;
in float sharp, halo;
uniform sampler2D tSceneDepth;
uniform vec2 uPicture;
uniform float uShare;
uniform bool uScene;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 d;
void main() {
  if (uScene) {
    float z = textureLod(tSceneDepth, gl_FragCoord.xy / uPicture, 0.).r;
    if (z > 0. && z < 1.) discard;
  }
  float size = halo > 0. ? 15. * uShare : max(sqrt(.5 / sharp) * 7., 3.);
  vec2 p = (gl_PointCoord - .5) * size;
  float r = length(p) / uShare;
  o = vec4(c * (exp(-dot(p, p) * sharp) + halo * .022 * exp(-r * .62) * smoothstep(7.4, 4.5, r)), 0.);
  d = vec4(0.);
}`;
