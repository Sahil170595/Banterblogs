import { PCG } from './common';

// The galaxy before it is traced, made once: what turbulence has done to its
// gas, its arms seen from above, and noise in space for everything with a height.

const NOISE = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
#define PI 3.14159265359
#define TAU 6.28318530718
in vec2 vUv;
${PCG}
vec3 corner(ivec3 c, int s) { return vec3(pcg(uvec3(c + 4096 + s * 131))) * (2. / 4294967296.) - 1.; }
// per: it comes round again after so many cells; 0: never
float gn(vec3 p, int s, int per) {
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec4 a, b;
  for (int k = 0; k < 8; k++) {
    ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2), c = i + o;
    if (per > 0) c = ((c % max(per, 1)) + per) % max(per, 1);
    float v = dot(corner(c, s), f - vec3(o));
    if (k < 4) a[k] = v;
    else b[k - 4] = v;
  }
  vec4 m = mix(a, b, u.z);
  vec2 n = mix(m.xz, m.yw, u.x);
  return mix(n.x, n.y, u.y);
}
float gn(vec3 p, int s) { return gn(p, s, 0); }
float fbm(vec3 p, int oct, int s, float gain) {
  float a = 1., n = 0., v = 0.;
  for (int i = 0; i < oct; i++) {
    v += a * gn(p, s + i * 7);
    n += a;
    a *= gain;
    p *= 2.03;
  }
  return v / n;
}
// sharp crests: threads of dust
float ridge(vec3 p, int oct, int s, float gain) {
  float a = 1., n = 0., v = 0., w = 1.;
  for (int i = 0; i < oct; i++) {
    float r = 1. - min(abs(gn(p, s + i * 7)) * 2.6, 1.);
    r *= r;
    v += a * r * w;
    w = clamp(r * 1.8, 0., 1.);
    n += a;
    a *= gain;
    p *= 2.03;
  }
  return v / n;
}
`;

/** The eddies of the gas, seen from above. */
export const EDDY_FRAGMENT = /* glsl */ `
${NOISE}
out vec4 o;
uniform float uHalf;
float stream(vec2 p) {
  float r = length(p), in_ = smoothstep(.2, 3., r);
  return (gn(vec3(p * .8, 1.3), 11) * .30 + gn(vec3(p * 1.9, 4.1), 23) * .16 + gn(vec3(p * 4.4, 7.7), 37) * .055 +
          gn(vec3(p * 9.5, 2.7), 41) * .016) * (.25 + .75 * in_);
}
void main() {
  vec2 p = (vUv * 2. - 1.) * uHalf;
  const vec2 e = vec2(.004, 0.);
  o = vec4((stream(p + e.yx) - stream(p - e.yx)) / .008, -(stream(p + e.xy) - stream(p - e.xy)) / .008, 0., 1.);
}
`;

/** Where the gas at each place came from: every pass goes back twice as far as the one before. */
export const DRIFT_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform sampler2D tFlow;
uniform float uStep, uHalf;
uniform bool uBegin;
void main() {
  vec2 a = textureLod(tFlow, vUv, 0.).xy;
  o = vec4(uBegin ? -a * uStep : a + textureLod(tFlow, vUv + a / (2. * uHalf), 0.).xy, 0., 1.);
}
`;

/** From above: old stars, young ones, dust, and how far the dust stands off the plane. */
export const ARMS_FRAGMENT = /* glsl */ `
${NOISE}
out vec4 o;
uniform sampler2D tDrift;
uniform float uHalf;
const float WIND = 2.9;
float turn(float a) { return mod(a + PI, TAU) - PI; }
// Some GPUs have no number for a power of less than nothing, and that would spread over the whole map as it is made
// smaller. Their cosine may come out a little under -1, and a lane has two sides.
float crestAt(float a, float steep) { return pow(max(.5 + .5 * cos(a), 0.), steep); }
float laneAt(float two, float four, float r) {
  return exp(-pow(abs(turn(two + .95) / .55), 2.)) + .7 * exp(-pow(abs(turn(four + .9) / .6), 2.)) * smoothstep(2., 4.5, r);
}
void main() {
  vec2 p = (vUv * 2. - 1.) * uHalf, q = p + textureLod(tDrift, vUv, 0.).xy, q2 = p + textureLod(tDrift, vUv, 0.).xy * .4;
  float r = max(length(p), .02), rq = max(length(q), .02), l = log(rq), l2 = log(max(length(q2), .02));
  float th = atan(q.y, q.x) + WIND * l, th2 = atan(q2.y, q2.x) + WIND * l2;
  // in turns along the arms: noise that is long along them and short across
  vec3 along = vec3(cos(th), sin(th), l * .55), soft = vec3(cos(th2), sin(th2), l2 * .7);
  // and one that is wound less tightly: the spurs that leave an arm on its outer side
  float ts = atan(q.y, q.x) + 1.25 * l;
  vec3 spur = vec3(cos(ts), sin(ts), l * 1.1);
  float wob = fbm(soft * 1.4, 3, 5, .5) * 1.3;
  float two = th2 * 2. + wob, four = th2 * 4. + wob * 2. + 1.9;
  float arm = crestAt(two, 2.6), minor = crestAt(four, 3.) * smoothstep(2.5, 5., r) * .5;
  float body = max(arm, minor), edge = 1. - smoothstep(7.6, 11.4, r + 1.6 * wob);
  float grain = fbm(vec3(p * 4., 2.), 5, 61, .75), clouds = fbm(along * 6., 5, 71, .66), patches_ = fbm(soft * 3.5, 4, 81, .55);
  float old = exp(-r / 2.5) * (.045 + 1.5 * body * max(1. + 2.2 * patches_, .1)) * max(1. + 1.1 * clouds, .05) * max(1. + .9 * grain, .1);
  // young stars in knots along the crest of an arm
  float crest = crestAt(two - .15, 4.) + .6 * crestAt(four - .15, 5.) * smoothstep(2.5, 5., r);
  float knots = smoothstep(.16, .52, fbm(vec3(q2 * 1.7, 5.), 5, 91, .70) + .35 * clouds + .16);
  float young = exp(-r / 5.2) * crest * (.10 + 3.4 * knots * knots) * smoothstep(1.2, 2.8, r) * max(1. + 1.4 * grain, .1);
  // dust: a lane on the inner side of each arm, spurs across it, threads everywhere
  float lane = laneAt(two, four, r);
  float spurs = ridge(spur * 4.2, 6, 101, .66), threads = ridge(along * vec3(5., 5., 3.) + 3., 6, 111, .66), lumps = fbm(vec3(q * 1.5, 9.), 5, 121, .62);
  float cuts = smoothstep(.30, .85, spurs), lines = smoothstep(.25, .85, threads);
  float dust = lane * (.35 + 2.4 * lines + 1.2 * max(lumps + .1, 0.)) + (.10 + .9 * body) * cuts * 1.5 + .55 * lines * max(.25 + 1.6 * lumps, 0.);
  dust *= smoothstep(.35, 1.6, r) * exp(-pow(r / 8.2, 3.)) * (1.15 - .4 * smoothstep(2., 9., r));
  // a small spiral of dust goes on into the bulge
  dust += 1.1 * smoothstep(.15, .4, r) * smoothstep(1.9, .8, r) * smoothstep(.40, .8, ridge(vec3(cos(th), sin(th), l * .4) * 2.6, 5, 131, .62));
  float lift = fbm(vec3(q2 * .9, 3.), 3, 141, .5) * (.6 + .06 * r);
  o = vec4(old * edge, young * edge, max(dust, 0.), lift);
}
`;

/** One slice of the noise in space: clouds, threads and billows, one to a channel, each coming round at its edges. */
export const SPACE_FRAGMENT = /* glsl */ `
${NOISE}
out vec4 o;
uniform float uSlice;
float puffs(vec3 p, int cells, int s) {
  vec3 x = p * float(cells);
  ivec3 c = ivec3(floor(x));
  float d = 1.;
  for (int i = 0; i < 27; i++) {
    ivec3 n = c + ivec3(i % 3, (i / 3) % 3, i / 9) - 1, w = ((n % cells) + cells) % cells;
    vec3 at = vec3(n) + .5 + .5 * corner(w, s) - x;
    d = min(d, dot(at, at));
  }
  return 1. - sqrt(d);
}
void main() {
  vec3 p = vec3(vUv, uSlice);
  float a = 0., k = 1., n = 0., b = 0.;
  for (int i = 0; i < 5; i++) {
    int f = 4 << i;
    a += k * gn(p * float(f), 201 + i, f);
    b += k * (1. - min(abs(gn(p * float(f) + .37, 301 + i, f)) * 2.6, 1.));
    n += k;
    k *= .55;
  }
  float w = puffs(p, 5, 401) * .55 + puffs(p, 10, 411) * .3 + puffs(p, 20, 421) * .15;
  o = clamp(vec4(a / n * 1.6 + .5, b / n, w, 1.), 0., 1.);
}
`;
