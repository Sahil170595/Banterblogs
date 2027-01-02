import { DESIGN } from './design';
import { NOISE } from './noise';
import { BULGE, DEEP, FRAME, GRAIN_FRAME } from './space';

// What is worked out once, while the film loads.

/** What the maps of the sky are made of: the light of the stars, that of glowing gas, and the dust before them. */
export type SkyPart = 'light' | 'gas' | 'dust';

const COMMON = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 o;
uniform vec2 uHalf;
uniform int uOctaves;
${FRAME}
${BULGE}
${DEEP}
${NOISE}
${DESIGN}
// The lens of the first screen stood beside the middle of the spheres the design was drawn on: from there every one of
// them lay a little elsewhere, the nearer the more. Where it stood, and how far off each of them was.
const vec3 STOOD = vec3(-46.14, -.12, 1.72);
const float LIGHT_AT = 3000.;
const vec4 WALLS_AT = vec4(480., 260., 165., 105.);
vec3 seenOn(vec3 d, float far) {
  float b = dot(STOOD, d);
  return (STOOD + d * (sqrt(b * b - dot(STOOD, STOOD) + far * far) - b)) / far;
}
vec2 degrees_(vec3 d) { return vec2(atan(d.y, d.x), asin(clamp(d.z, -1., 1.))) * DEG; }
float grainOf(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

const LIGHT = /* glsl */ `
// the old stars of the bulge, and those of its heart, so many degrees along the plane and out of it: a power of a number
// under 0 is none on some GPUs, so all of these are of a distance
vec2 oldAt(float along, float up) {
  return vec2(exp(-2.1 * pow(pow(abs(along) / 11.5, 2.) + pow(abs(up) / 5., 2.), .82)),
              exp(-1.7 * pow(pow(abs(along) / 5.5, 2.) + pow(abs(up) / 2.9, 2.), .6)));
}
// The haze before the star clouds is four layers of noise, and the cells of that stand upright in this sky. Where a layer
// is as steep as these it ends along their sides, and at two bearings several of them did so together: a bright cloud was
// cut off along a straight line, like a tile. So each is read a little aside, in radians, by a finer noise: half as far
// across the plane as along it, so that every cloud stays where it is, and every other layer another way.
const float SHOVED = .021, SHOVED_ACROSS = .5, SHOVED_FINE = 36.;
vec2 shoveAt(vec3 d) { return SHOVED * vec2(smooth_(d * SHOVED_FINE + 5., 5, .62), smooth_(d * SHOVED_FINE + 23., 5, .62)); }
vec3 hazeReadAt(vec3 d, int layer, vec2 shove) {
  vec2 aside = layer == 0 || layer == 2 ? shove : -shove.yx;
  return d + vec3(0., aside.x, SHOVED_ACROSS * aside.y);
}
// how much more or less than the smooth bulge there is, the young light of the disk, and the haze before both
vec3 lightAt(vec3 own) {
  vec3 d = seenOn(own, LIGHT_AT);
  vec2 at = degrees_(d);
  float l = turn_(at.x), b = at.y, out_ = nearer(l);
  float big = smooth_(d * 5. + 11., 4, .5), wob = smooth_(d * 9. + 31., 5, .55), bb = b + wob * 2.6, ll = l + big * 5.;
  float along = .80 + .3 * exp(-abs(l) / 34.) + .35 * out_, thick = 1.75 + .75 * exp(-abs(l) / 14.) + 1.55 * out_ + big * 1.6;
  float disk = exp(-pow(abs(bb) / thick, 1.4)) * along;
  // single star clouds, where the dust lets one look far along the disk; torn, or they would be ovals
  float clouds = 0.;
  vec2 shove = 2.3 * vec2(smooth_(d * 9. + 2., 6, .62), smooth_(d * 9. + 17., 6, .62));
  for (int i = 0; i < min(CLOUDS_N, uMost); i++) {
    vec4 n = CLOUDS[i];
    vec2 r = (vec2(turn_(ll - n.x), bb - n.y) + shove * n.z) / vec2(n.z, n.z * .55);
    clouds += n.w * exp(-pow(dot(r, r), .72));
  }
  float halo = exp(-abs(b) / 5.5) * (.45 + .55 * exp(-abs(l) / 30.));
  float heaps = folded(d * vec3(10., 10., 17.) + 3., uOctaves, .73, .35, .10);
  float heap = exp((7.2 - 1.6 * out_) * heaps + 1.2 * big - .55 + .25 * out_);
  // the edges of the star clouds are frayed down to single stars, or they would be puffs of smoke
  float fray = exp((2.6 + 2.6 * out_) * (folded(d * 42. + 13., uOctaves, .82, .5, .10) - .04));
  float old = dot(vec2(2.6, 4.8), oldAt(ll, bb)) * (.3 + .7 * heap), smoothed = bulgeAlong(vec3(0.), own, 0.);
  float young = (.34 * disk + .46 * clouds) * heap * fray * (1. + .3 * out_) + (.012 + .012 * out_) * halo * exp(3. * heaps);

  // lanes close to the plane, too far to be a wall of their own, and torn haze high up out of the plane
  vec2 w = torn(d * 10. + 49.);
  float ready = 1.6 * lane(vec2(l, (b - .2) * 1.45) + w * vec2(5., 3.), 0., .9) + 1.1 * smooth_(d * 8. + 23., 3, .55);
  float k = mix(1., .68, out_), f = folded(d * 15. * k + 5.3, uOctaves, .62, .72, .10), s = 6. * (f - .16) + ready - 1.45, haze = 0.;
  if (s > -1.6) {
    float in_ = folded((d * 15. * k + 5.3) * 1.9 + 5.2, uOctaves - 1, .64, .85, .12);
    haze = 1.3 * exp(2.6 * (in_ - .12)) *
           (.09 * exp(min(s, 0.) * 2.6) + .28 * smoothstep(-.02, .08, s) + .24 * smoothstep(0., .24, s) + .39 * smoothstep(0., .5, s));
  }
  float reach = 5. * exp(-pow(abs(b) / (8.2 + 6. * out_), 2.)) - 5. + 4. * smooth_(d * 7. + 3., 3, .55), sum = 0.;
  vec2 aside = shoveAt(d);
  for (int i = 0; i < min(4, uMost); i++)
    sum += exp(min(24. * (folded(hazeReadAt(d, i, aside) * (15. + 6. * float(i)) * k + 77. + 9. * float(i), uOctaves, .66, .8, .10) - .17) + reach, 2.));
  return vec3(old / max(smoothed, 1e-4), young, haze + .20 * sum);
}
vec4 shownAt(vec3 d, float g) {
  vec3 light = lightAt(d);
  return vec4(vec3(pow(light.xy / vec2(8., 24.), vec2(1. / 3.)), 1. - exp(-.5 * light.z)) + g, 0.);
}
`;

const DUST = /* glsl */ `
// how deep inside each wall a direction lies, or the folds in them
uniform bool uFolds;
// what decides whether there is dust on wall n is large and slow; each reads it at another place
void dustAt(int n, vec3 own, out float s, out float in_) {
  vec3 d = seenOn(own, WALLS_AT[n]);
  vec2 p = degrees_(d);
  float out_ = nearer(p.x), k = mix(1., .68, out_);
  float slow = n % 2 == 0 ? smooth_(d * 7. + 3., 3, .55) : smooth_(d * 8. + 23., 3, .55);
  vec2 w = torn(d * (n == 1 ? 8. : n == 2 ? 10. : 7.) + (n == 1 ? 29. : n == 2 ? 49. : 9.));
  float ready, bias, fine, at_;
  if (n == 0) {
    ready = 1.7 * lane(p + w * vec2(7., 5.), .15, 1.2) + 1.2 * slow;
    bias = 1.15, fine = 9., at_ = 0.;
  } else if (n == 1) {
    ready = 1.8 * lane(p + w * vec2(6., 4.4), -.05, .72) + 1.7 * slow;
    bias = 1.15, fine = 11., at_ = 11.7;
  } else if (n == 2) {
    // an arm is never one stroke: it is broken into clouds, some of them all but gone
    ready = 2.3 * max(arms(p + w * 3.4), .60 * lane(p + w.yx * vec2(5., 3.), .3, .6)) *
                (.45 + .85 * smoothstep(-.22, .25, smooth_(d * 22. + 60., 5, .62))) + .8 * slow;
    bias = 1.5, fine = 14., at_ = 19.7;
  } else {
    ready = 1.6 * lane(p + w.yx * vec2(6., 5.), .5, 1.9) + 1.2 * slow;
    bias = 2., fine = 8., at_ = 33.1;
  }
  vec3 q = d * fine * k + at_;
  s = 6. * (folded(q, uOctaves, .62, .72, .10) - .16) + ready - bias;
  in_ = !uFolds || s < -1.6 ? 0. : folded(q * 1.9 + 5.2, uOctaves - 1, .64, .85, .12);
}
vec4 shownAt(vec3 d, float g) {
  vec4 deep, fold;
  for (int n = 0; n < min(4, uMost); n++) dustAt(n, d, deep[n], fold[n]);
  return (uFolds ? fold + .5 : (deep - DEEP.x) / DEEP.y) + g;
}
`;

const GAS = /* glsl */ `
// A cloud of glowing gas is no ball: it is so much longer than wide. It lies on a lane of dust, as those do along the
// plane, each askew by as much as this, in radians. Pieces of it are strewn, and its edges torn, by so many of its sizes.
const vec2 LONGER = vec2(.6, 1.7);
const float ASKEW = .6, STREWN = 2.4, TORN_BY = 1.3;
vec2 alongOwn(vec2 r, int cloud) {
  float turned = ASKEW * sin(2.4 * float(cloud)), c = cos(turned), s = sin(turned);
  return LONGER * vec2(c * r.x + s * r.y, c * r.y - s * r.x);
}
// dust runs through it: from so much noise on, and so dense
const vec2 VEINED = vec2(.12, 12.);
// farther out than this, squared and in its sizes, there is none of it
const float NO_GAS = 20.;
float gasAt(vec3 own) {
  vec3 d = seenOn(own, LIGHT_AT);
  vec2 at = degrees_(d);
  float gas = 0.;
  for (int i = 0; i < min(NEBULAE_N, uMost); i++) {
    vec3 n = NEBULAE[i];
    vec2 r = vec2(turn_(at.x - n.x), at.y - n.y) / n.z;
    float m = dot(r, r);
    if (m > NO_GAS) continue;
    r += STREWN * vec2(smooth_(d * (8. / n.z) + 41., 3, .5), smooth_(d * (8. / n.z) + 57., 3, .5));
    r += TORN_BY * vec2(smooth_(d * (22. / n.z) + 3.1, 6, .66), smooth_(d * (22. / n.z) + 8.7, 6, .66));
    r = alongOwn(r, i);
    m = dot(r, r);
    // a hollow lit from inside, its walls torn; no two of them alike
    float g = smooth_(d * (34. / n.z) + float(i), 3, .5), f = folded(d * (40. / n.z) + float(i) * 5.7, min(uOctaves, 7), .76, .9, .12);
    float vein = folded(d * (15. / n.z) + 71. + float(i), min(uOctaves, 7), .62, .72, .10);
    gas += exp(-1.9 * m * (1. + 1.6 * g) + 15. * (f - .27) + 3. * g - VEINED.y * max(vein - VEINED.x, 0.));
  }
  return sqrt(1. - exp(-.5 * gas));
}
vec4 shownAt(vec3 d, float g) { return vec4(0., 0., 0., gasAt(d) + g); }
`;

const MAIN = /* glsl */ `
void main() {
  vec2 at = (vUv - .5) * 2. * uHalf;
  vec3 d = vec3(cos(at.y) * vec2(cos(at.x), sin(at.x)), sin(at.y));
  o = shownAt(d, (grainOf(gl_FragCoord.xy) - .5) / 255.);
}
`;

const SHOWS: Record<SkyPart, string> = { light: LIGHT, gas: GAS, dust: DUST };
/**
 * What every direction from the origin has to show. The driver takes some four times as long over all of it in one program
 * as over the longest of these, and it compiles them at the same time. Each has one output: one with several is compiled
 * again at its first draw, and the page stands still meanwhile. Light and gas lie in one map, each in channels that the
 * other leaves at nothing, so they are added up there.
 */
export const designFragment = (part: SkyPart): string => `${COMMON}${SHOWS[part]}${MAIN}`;

/** How far off each part of the design is, in every direction from the origin. */
export const DEPTHS_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
layout(location = 0) out vec4 oWalls;
layout(location = 1) out vec4 oShining;
${FRAME}
${NOISE}
// Of the walls and of the two sheets of star clouds: how far off, and by which share of that they come nearer and go
// farther. That is slow: from the side, what lies on a steep slope would be seen drawn out along it.
// What is kept is that share alone: a half float of the whole way has steps, and where the lens looks along a sheet
// each of them would be a cut through its clouds.
const vec4 SWAY = vec4(.05, .09, .11, .12);
const float SWAY_CLOUDS = .035;
float sway(vec3 d, float seed) { return clamp(2.2 * smooth_(d * 1.9 + seed, 2, .35), -1., 1.); }
void main() {
  vec2 at = (vUv - .5) * 2. * HALF_ROUND;
  vec3 d = vec3(cos(at.y) * vec2(cos(at.x), sin(at.x)), sin(at.y));
  vec4 walls;
  for (int n = 0; n < min(4, uMost); n++) walls[n] = SWAY[n] * sway(d, 17. * float(n) + 5.);
  oWalls = walls;
  vec2 clouds = SWAY_CLOUDS * vec2(sway(d, 91.), sway(d, 113.));
  // which of the two sheets a star cloud belongs to
  oShining = vec4(clouds, smoothstep(-.12, .12, smooth_(d * 7. + 131., 4, .5)), 1.);
}
`;

/** One slice of the block of fine structure, which comes round again on every side: five octaves in each channel. */
export const GRAIN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 o;
uniform float uSlice;
${NOISE}
${GRAIN_FRAME}
const int FIRST = 4;
// turned by right angles only, or it would not close
const mat3 QUARTER = mat3(0., 1., 0., 0., 0., 1., 1., 0., 0.);
float round_(vec3 p, float gain, float ridges, float curl) {
  float a = 1., s = 0., n = 0.;
  int period = FIRST;
  p *= float(FIRST);
  for (int i = 0; i < min(5, uMost); i++) {
    vec4 v = noised(p, period);
    s += a * ridge(v.x, ridges);
    n += a;
    a *= gain;
    p = QUARTER * (p + cross(v.yzw, vec3(.48, -.36, .8)) * curl) * 2. + 7.31;
    period *= 2;
    curl *= .72;
  }
  return s / n;
}
void main() {
  vec3 p = vec3(vUv, uSlice);
  // of the dust, of the heaps of starlight, of their frayed edges, of the thin torn haze among them
  o = vec4(round_(p, .62, .72, .10), round_(p + .37, .73, .35, .10), round_(p + .61, .82, .5, .10), round_(p + .83, .66, .8, .10)) * KEPT + .5;
}
`;

/** The grain of the stars that nothing resolves: most places have few, a few have many. Its mean is 1. */
export const STARDUST_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
out vec4 o;
${NOISE}
void main() {
  float h = random3(uvec3(gl_FragCoord.xy, 41)).x;
  o = vec4(.45 * pow(max(h, .003), -.55), 0., 0., 1.);
}
`;
