import { PCG } from './common';

// The noise that the sky of the reflected galaxy is made of (../traced.ts), drawn once.

/** Tiling noise: clouds and filaments, one to a channel. */
export const NOISE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 o;
${PCG}
vec2 grad(ivec2 c, ivec2 per, int s) {
  c = ((c % per) + per) % per;
  uvec3 h = pcg(uvec3(uint(c.x), uint(c.y), uint(s)));
  float a = float(h.x) * (6.28318530718 / 4294967296.);
  return vec2(cos(a), sin(a));
}
float pn(vec2 p, ivec2 per, int s) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = dot(grad(i, per, s), f), b = dot(grad(i + ivec2(1, 0), per, s), f - vec2(1, 0)),
        c = dot(grad(i + ivec2(0, 1), per, s), f - vec2(0, 1)),
        d = dot(grad(i + ivec2(1, 1), per, s), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.5;
}
float fbm(vec2 uv, ivec2 f, int oct, int s, float gain) {
  float a = 1., n = 0., v = 0.;
  for (int i = 0; i < oct; i++) {
    v += a * pn(uv * vec2(f), f, s + i * 17);
    n += a;
    a *= gain;
    f *= 2;
  }
  return v / n;
}
float ridge(vec2 uv, ivec2 f, int oct, int s) {
  float a = 1., n = 0., v = 0., w = 1.;
  for (int i = 0; i < oct; i++) {
    float r = 1. - abs(pn(uv * vec2(f), f, s + i * 31)) * 1.35;
    r *= r;
    v += a * r * w;
    w = clamp(r * 1.6, 0., 1.);
    n += a;
    a *= .58;
    f *= 2;
  }
  return v / n;
}
void main() {
  vec2 w = vec2(fbm(vUv, ivec2(3), 4, 101, .5), fbm(vUv, ivec2(3), 4, 202, .5));
  vec2 q = vUv + w * .16;
  vec2 w2 = vec2(fbm(q, ivec2(8), 3, 303, .5), fbm(q, ivec2(8), 3, 404, .5));
  vec2 q2 = q + w2 * .045;
  float dens = fbm(q2, ivec2(4), 7, 11, .56) * 1.7 + .5;
  float fil = ridge(q2, ivec2(5), 6, 47);
  o = clamp(vec4(dens, fil, 0., 1.), 0., 1.);
}
`;
