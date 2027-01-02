import { OVERLAP, STAR } from './apart';
import { BENT, LENSING } from './lensing';
import { FRAME } from './space';
import { CELL, SPHERE, STARDUST } from './starlight';

// How the picture gets the light of the galaxy, which may be worked out for fewer pixels than the picture has: the glow
// smoothed, with a grain as fine as the picture's own pixels, and over it the single stars (apart.ts).

/** Reads what march.ts has packed (packed.ts), and lays light and stars out in a texture each. */
export const UNFOLD_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D tSeen;
layout(location = 0) out vec4 light;
layout(location = 1) out vec4 star;
void main() {
  uvec4 v = texelFetch(tSeen, ivec2(gl_FragCoord.xy), 0);
  // beside the light, how much of it has a grain
  light = vec4(vec3(v.x & 511u, v.x >> 9 & 511u, v.x >> 18 & 511u) * exp2(float(v.x >> 27) - 24.), float(v.w >> 16 & 255u) / 255.);
  star = vec4(uvec4(v.y, v.y >> 8, v.y >> 16, v.y >> 24) & 255u) / 255.;
}
`;

/** What the picture is put together with (hole/shaders/resolve.ts). */
export const SKY_APART = /* glsl */ `
uniform sampler2D tSky, tStars;
// a pixel of the light, in widths of a star, and over how many of them a star reaches
uniform vec2 uWidths;
uniform int uReach;
// how the galaxy stands, where the lens is in it, and pixels to the width of a star
uniform mat3 uFrame;
uniform vec3 uEye;
uniform float uPoint;
${OVERLAP}
${STAR}
${STARDUST}
${FRAME}
${LENSING}
${BENT}
// how much blue there is to so much green, squared: the redder a star is, by itself or by the dust before it, the less
const float BLUE = .9;
const float SPHERE = ${SPHERE.toFixed(1)};
// how fast the light of a star falls off, by its own widths squared, and the same as a power of two
const float FALLS = 1.55, HALVES = FALLS * 1.442695;
// The stars about this pixel of the picture. This is done for every pixel, nine times and more, and so it asks nothing and
// works out no more than one power for each.
vec3 starsAt(vec2 uv) {
  vec2 p = uv * vec2(textureSize(tStars, 0));
  ivec2 middle = ivec2(p);
  p -= vec2(middle) - SHARED;
  vec3 sum = vec3(0.);
  for (int y = -uReach; y <= uReach; y++)
    for (int x = -uReach; x <= uReach; x++) {
      vec4 star = texelFetch(tStars, middle + ivec2(x, y), 0);
      vec2 r = (vec2(x, y) + star.zw * SPANS - p) * uWidths;
      sum += (star.x > 0. ? exp2(star.x * POWERS + DIMMEST - dot(r, r) * HALVES) : 0.) * vec3(1., star.y, BLUE * star.y * star.y);
    }
  return sum;
}
// how wide the cells of the stars are, and once round
const float CELL = ${CELL}, ROUND = 6.2831853;
// The grain where the hole draws the sky out: in the rings that the stars stand in there (shining.ts), or it would be brush
// strokes. Between two sizes of those it is some of each. That alone would be paler than either, so what goes up and
// down about 1 is made as strong again.
// fine: how wide a star is, as an angle.
float dustInRings(float fine) {
  float k = log2(ROUND * ringAcross * ringSlope / CELL), part = fract(k), wide = CELL * exp2(floor(k)) / ROUND;
  float some = mix(stardust(vec2(ringAt.x * wide, ringAt.y), fine * max(wide / ringAcross, ringSlope)),
                   stardust(vec2(ringAt.x * wide * 2., ringAt.y), fine * max(wide * 2. / ringAcross, ringSlope)), part);
  return 1. + (some - 1.) / length(vec2(1. - part, part));
}
// The grain of the glow. It lies on the sky with the stars, and past the hole it is bent as they are: where it was not, it
// went another way than they do, and the bright clouds flickered for as long as one scrolled. The window on the way out
// bends it too little to be told.
float dustIn(vec2 uv) {
  vec3 v = viewRay(uv * 2. - 1.);
  float point = uPoint * -dot(v, uCamToWorld[2].xyz);
  d = v * uFrame;
  pixel = uPix;
  if (uHole.w > 0.) bendAtHole();
  float along = dot(uEye, d), t = sqrt(max(along * along - dot(uEye, uEye) + SPHERE * SPHERE, 0.)) - along;
  float dust = drawn < 1. ? stardust(bearingOf(uEye + d * t), t * pixel * point / SPHERE) : 0.;
  return drawn > 0. ? mix(dust, dustInRings(uPix * point), drawn) : dust;
}
// less than this of its grain is not seen
const float EVEN = .02;
vec3 skyAt(vec2 uv) {
  vec4 light = textureLod(tSky, uv, 0.);
  if (light.a > EVEN) light.rgb *= 1. + light.a * (dustIn(uv) - 1.);
  return light.rgb + starsAt(uv);
}
`;
