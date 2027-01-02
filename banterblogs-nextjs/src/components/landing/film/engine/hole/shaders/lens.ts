import { SOUND } from './common';

// What the lens, the shutter and the film stock do to the finished light.

const LENS = /* glsl */ `
uniform sampler2D tHdr, tDof;
uniform bool uDof;
vec4 lens(vec2 uv) {
  vec4 c = textureLod(tHdr, uv, 0.);
  if (uDof) {
    vec4 b = textureLod(tDof, uv, 0.);
    c.rgb = mix(c.rgb, b.rgb, b.a);
  }
  return c;
}
`;

/** Bloom, down: half the size, thirteen taps. The first step weights by brightness, so no single pixel flickers. */
export const BLOOM_DOWN_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform bool uFirst;
${LENS}
vec3 S(float x, float y) {
  vec2 q = vUv + vec2(x, y) * uTexel;
  return uFirst ? min(lens(q).rgb, vec3(24.)) : textureLod(tSrc, q, 0.).rgb;
}
float W(vec3 c) { return uFirst ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
void main() {
  vec3 a = S(-2., -2.), b = S(0., -2.), c = S(2., -2.), d = S(-1., -1.), e = S(1., -1.), f = S(-2., 0.),
       g = S(0., 0.), h = S(2., 0.), i = S(-1., 1.), j = S(1., 1.), k = S(-2., 2.), l = S(0., 2.), m = S(2., 2.);
  vec3 A = (d + e + i + j) * .25, B = (a + b + f + g) * .25, C = (b + c + g + h) * .25, D = (f + g + k + l) * .25,
       E = (g + h + l + m) * .25;
  vec4 w = .125 * vec4(W(B), W(C), W(D), W(E));
  float z = .5 * W(A);
  o = vec4((A * z + B * w.x + C * w.y + D * w.z + E * w.w) / (z + w.x + w.y + w.z + w.w), 1.);
}
`;

/** Bloom, up: each level is spread over the finer one. */
export const BLOOM_UP_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D tSrc, tBase;
uniform vec2 uTexel;
uniform float uSpread;
void main() {
  vec3 s = vec3(0.);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++)
      s += texture(tSrc, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
  o = vec4(mix(texture(tBase, vUv).rgb, s / 16., uSpread), 1.);
}
`;

/** Depth of field: the picture at a smaller size, with the blur of each pixel in alpha, negative before the focus. */
export const BLUR_SIZE_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D tHdr, tDist;
uniform vec2 uTexel;
uniform float uFocus, uAperture, uMaxC;
${SOUND}
float coc(float d) { return clamp(uAperture * (1. / uFocus - 1. / max(d, .03)), -uMaxC, uMaxC); }
void main() {
  vec3 a = vec3(0.);
  float w = 0., c = 1e3;
  for (int i = 0; i < 4; i++) {
    vec2 q = vUv + (vec2(i & 1, i >> 1) - .5) * uTexel;
    c = min(c, coc(textureLod(tDist, q, 0.).r));
    vec3 s = textureLod(tHdr, q, 0.).rgb;
    if (!isSound(s)) continue;
    float k = 1. / (1. + max(s.r, max(s.g, s.b)) * .4);
    a += s * k;
    w += k;
  }
  o = vec4(a / max(w, 1e-6), c);
}
`;

/**
 * Depth of field in one pass on a golden spiral, after D. Gustafsson: a sample counts when its own blur reaches this
 * pixel.
 */
export const BLUR_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uMaxC, uStepC;
void main() {
  vec4 c = textureLod(tSrc, vUv, 0.);
  float sz = abs(c.a), tot = 1., nearC = 0.;
  vec3 acc = c.rgb;
  float r = uStepC, an = 0.;
  for (int i = 0; i < 140; i++) {
    if (r > uMaxC) break;
    an += 2.39996323;
    vec4 s = textureLod(tSrc, vUv + vec2(cos(an), sin(an)) * uTexel * r, 0.);
    float cs = abs(s.a);
    if (s.a > c.a) cs = min(cs, sz * 2.);
    float m = smoothstep(r - .6, r + .6, cs);
    acc += mix(acc / tot, s.rgb, m);
    nearC += s.a < -.6 && s.a < c.a - .3 ? m : 0.;
    tot += 1.;
    r += uStepC / r;
  }
  o = vec4(acc / tot, clamp(max(smoothstep(.35, 1.1, sz), nearC / tot * 4.), 0., 1.));
}
`;

/** Shutter, bloom, streak, exposure, tone and grain. uRush is the centre of the blur, its length and its taps. */
export const COMPOSITE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 o;
uniform sampler2D tBloom, tStreak;
uniform float uExposure, uBloom, uVeil, uVignette, uAspect, uGrain, uFringe, uStreak, uSeed;
uniform vec3 uWhite;
uniform vec4 uRush;
${LENS}
// The blur at this place, in shares of the picture's width and height. What is shorter than this share of the way to its
// centre is none.
const float FAINTEST = .0005;
vec2 rushAt(vec2 uv) { return (uv - uRush.xy) * max(uRush.z - FAINTEST, 0.); }
// Read between its pixels a picture is soft, however short the blur is. So over the first pixels of its length, this many,
// the sharp picture goes over into the blurred one.
const float SETS_IN = 2.;
float blurredBy(vec2 rush, vec2 pixels) { return smoothstep(0., SETS_IN, length(rush * pixels)); }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float gh(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Ember: a filmic shoulder on the luminance keeps texture; a share of each channel by itself lets hot colour travel
// from ember to gold to warm white.
vec3 curve(vec3 x) { return x * (1. + x / 49.) / (1. + x); }
// hot: how far a saturated colour keeps its hue; dust before stars must go brown, not orange
vec3 ember(vec3 c, float hot) {
  float l = max(lum(c), 1e-5);
  c *= 1.12 * pow(clamp(l / .4, .12, 4.), .28);
  l = max(lum(c), 1e-5);
  vec3 a = c * (curve(vec3(l)).x / l), b = curve(c * 1.15);
  float m = max(max(c.r, max(c.g, c.b)), 1e-5), keep = hot * (1. - smoothstep(.15, .40, c.g / max(c.r, 1e-5)));
  c = mix(mix(a, b, .8), c * (curve(vec3(m * 1.15)).x / m), keep);
  m = max(c.r, max(c.g, c.b));
  c = m > 1. ? mix(c / m, vec3(1.), clamp((m - 1.) * .35, 0., .6)) : c;
  return min(c, 1.) * uWhite;
}
// The red and the blue of a lens come from beside the pixel. At an outline, which is solid in part, that would be the light
// of a star behind it: red and blue without the green, a violet dot on the metal.
const float SOLID = .98;
vec3 fringed(vec3 c, vec4 red, vec4 blue) { return min(red.a, blue.a) > SOLID ? vec3(red.r, c.g, blue.b) : c; }
void main() {
  vec2 q = vUv - .5;
  vec4 t = lens(vUv);
  vec3 c = t.rgb;
  vec2 dv = rushAt(vUv);
  float blurred = blurredBy(dv, vec2(textureSize(tHdr, 0)));
  if (blurred < 1. && uFringe > 0. && t.a > .5) {
    vec2 f = q * dot(q, q) * uFringe;
    c = fringed(c, lens(vUv + f), lens(vUv - f));
  }
  // centred on the pixel and tapered, so that a streak fades instead of ending in an edge; its grain is new each frame
  if (blurred > 0.) {
    float n = uRush.w, j = gh(gl_FragCoord.xy + uSeed * vec2(97., 263.)), w = 0.;
    vec3 a = vec3(0.);
    for (float i = 0.; i < 24.; i++) {
      if (i >= n) break;
      float k = (i + j) / n * 2. - 1., q = 1. - k * k;
      vec3 s = lens(vUv + dv * k * .5).rgb;
      q *= q / (1. + max(s.r, max(s.g, s.b)) * .25);
      a += s * q;
      w += q;
    }
    c = mix(c, a / w, blurred);
  }
  // a faint glow goes to amber dust, never to maroon
  vec3 b = texture(tBloom, vUv).rgb;
  {
    float bl = lum(b);
    b = mix(b, bl * vec3(1.48, .92, .57), .94 * (1. - smoothstep(.02, .8, bl)));
  }
  c = mix(c, b, uBloom * mix(uVeil, 1., t.a));
  // tapered to nothing and with a soft knee: cut off, it was a grey slab beside the disk
  if (uStreak > 0.) {
    vec3 s = vec3(0.);
    float w = 0.;
    for (int i = -7; i <= 7; i++) {
      float x = float(i) / 7.5, k = 1. - x * x;
      k *= k * k;
      s += textureLod(tStreak, vUv + vec2(x * .34, 0.), 0.).rgb * k;
      w += k;
    }
    float l = lum(s / w);
    c += l * l / (l + .3) * vec3(1.35, .93, .6) * uStreak * t.a;
  }
  c *= uExposure;
  vec2 v = q * vec2(uAspect, 1.);
  c *= 1. - uVignette * smoothstep(.35, 1.15, length(v));
  c = ember(c, t.a);
  c = mix(12.92 * c, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  float l = lum(c), gr = gh(gl_FragCoord.xy + uSeed * vec2(611., 317.)) +
                         gh(gl_FragCoord.xy * .73 + uSeed * vec2(211., 97.)) - 1.;
  c += gr * uGrain * t.a * (.3 + .7 * (1. - l)) * smoothstep(.0, .1, l + .015);
  float n = ign(gl_FragCoord.xy) + ign(gl_FragCoord.yx + 47.) - 1.;
  o = vec4(c + n / 255., 1.);
}
`;
