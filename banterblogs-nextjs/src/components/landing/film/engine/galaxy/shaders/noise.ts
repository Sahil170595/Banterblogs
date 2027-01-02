import { PCG } from '../../hole/shaders/common';

// Noise for what is made once while loading. Gradient noise with its slope beside it, and sums of it that are folded.
// noised() is written after Inigo Quilez, iquilezles.org/articles/gradientnoise, and TURN is the turn between octaves of
// his shaders. The code in his articles is under the MIT License (opensource.org/licenses/MIT), copyright Inigo Quilez.

export const NOISE = /* glsl */ `
${PCG}
vec3 random3(uvec3 v) { return vec3(pcg(v)) / 4294967296.; }
// period: after how many cells the noise comes round again; 0: never
vec3 grad(ivec3 c, int period) {
  if (period > 0) c -= period * ivec3(floor((vec3(c) + .5) / float(max(period, 1))));
  return vec3(pcg(uvec3(c + 65536)) >> 8u) / 8388608. - 1.;
}
// about -1 to 1, with its slope beside it
vec4 noised(vec3 p, int period) {
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  vec3 ga = grad(i, period), gb = grad(i + ivec3(1, 0, 0), period), gc = grad(i + ivec3(0, 1, 0), period),
       gd = grad(i + ivec3(1, 1, 0), period), ge = grad(i + ivec3(0, 0, 1), period),
       gf = grad(i + ivec3(1, 0, 1), period), gg = grad(i + ivec3(0, 1, 1), period), gh = grad(i + ivec3(1, 1, 1), period);
  float a = dot(ga, f), b = dot(gb, f - vec3(1, 0, 0)), c = dot(gc, f - vec3(0, 1, 0)), d = dot(gd, f - vec3(1, 1, 0)),
        e = dot(ge, f - vec3(0, 0, 1)), g = dot(gf, f - vec3(1, 0, 1)), h = dot(gg, f - vec3(0, 1, 1)),
        k = dot(gh, f - vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g,
        k7 = -a + b + c - d + e - g - h + k;
  float v = a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
  vec3 s = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) +
           u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) +
           u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh) +
           du * (vec3(k1, k2, k3) + u.yzx * vec3(k4, k5, k6) + u.zxy * vec3(k6, k4, k5) + u.yzx * u.zxy * k7);
  return vec4(v, s) * 1.25;
}
// No sum has more octaves than this. The compiler cannot know it, so it leaves the loops as loops: unrolled, they took
// some seven seconds longer on a first visit.
uniform int uMost;
const mat3 TURN = mat3(0., .8, .6, -.8, .36, -.48, -.6, -.48, .64);
/** one octave of folded(): half way to a ridge while it is large */
float ridge(float v, float share) { return mix(v, (1. - 2.6 * abs(v)) * .62, share); }
// Plain sums of noise make round lumps. Here every octave is read where the slope of the coarser ones has pushed it to,
// which curls it, and it is bent into ridges.
float folded(vec3 p, int octaves, float gain, float ridges, float curl) {
  float a = 1., s = 0., n = 0.;
  for (int i = 0; i < min(octaves, uMost); i++) {
    vec4 v = noised(p, 0);
    s += a * ridge(v.x, i < 2 ? ridges * .5 : ridges);
    n += a;
    a *= gain;
    p = TURN * (p + cross(v.yzw, vec3(.48, -.36, .8)) * curl) * 2.03 + 7.31;
    curl *= .72;
  }
  return s / n;
}
float smooth_(vec3 p, int octaves, float gain) {
  float a = 1., s = 0., n = 0.;
  for (int i = 0; i < min(octaves, uMost); i++) {
    s += a * noised(p, 0).x;
    n += a;
    a *= gain;
    p = TURN * p * 2.03 + 3.7;
  }
  return s / n;
}
// how far a place is shoved about, in every size: what is laid along a line through it comes out torn
vec2 torn(vec3 q) {
  vec2 w;
  for (int i = 0; i < min(2, uMost); i++) w[i] = smooth_(q + 50. * float(i), 7, .62);
  return w;
}
`;
