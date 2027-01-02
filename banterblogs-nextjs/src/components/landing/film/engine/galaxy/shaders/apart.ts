// The light may be worked out for fewer pixels than the picture has. Drawn with it, a star of throng() would be as much
// wider than a star is: a fat soft spot. So the stars are kept apart from the glow. Each pixel of that light holds the one
// star that stands in it, the brightest if there are more, with its place to a small part of the pixel. The picture draws
// it from that (unfolded.ts), as wide as any other.

/** By how much of a pixel of the light two of them overlap. */
export const OVERLAP = /* glsl */ `
const float SHARED = .2;
`;

/**
 * What throng() and those who use it need to hand a star on. perStar(): the pixel that tells which stars are too small to
 * be seen, as a share of the one that is worked out. handOn(): keeps the star that throng() has met, if none was brighter.
 */
export const SINGLES = /* glsl */ `
// the star of this pixel, and where it stands, from the middle of that
vec3 lone = vec3(0.);
vec2 loneAt = vec2(0.);
// where the brightest star stands that throng() has met since the last call of handOn(), and how bright that is
vec3 met = vec3(0.);
// A star is looked for in four cells about a pixel, so no cell may be smaller than that: this many pixels of the picture.
const float LEAST_CELL = 2.2;
float perStar() { return max(1. / uRough, 1. / LEAST_CELL); }
// How much of a star that stands there, from the middle of this pixel, is handed on by it. By the edge of a pixel each of
// two has a share: every pixel works out for itself where a star stands, never quite alike, and so it would be in both or
// in neither, and blink as it goes over.
float shareOf(vec2 at) {
  vec2 in_ = clamp((.5 + SHARED - abs(at)) / (2. * SHARED), 0., 1.);
  return in_.x * in_.y;
}
void handOn(vec3 light) {
  if (dot(light, vec3(1.)) > dot(lone, vec3(1.))) {
    lone = light;
    loneAt = met.xy;
  }
  met = vec3(0.);
}
// The grain of the glow would be as coarse. So here the glow is even, and the picture gives it its grain: this is how much
// of the light that is for.
float dusty = 0.;
float brightness(vec3 light) { return dot(light, vec3(.3, .5, .2)); }
`;

/** A star as four numbers from 0 to 1, for a byte each: how bright, as a power of two, how much green to its red, and where. */
export const STAR = /* glsl */ `
// less light than 2 to the first power is none, and the most is 2 to the sum of both
const float DIMMEST = -9., POWERS = 15.;
// so far from one side of its pixel to the other a star may stand
const float SPANS = 1. + 2. * SHARED;
vec4 starIn(vec3 light, vec2 at) {
  float bright = (log2(max(light.x, 1e-9)) - DIMMEST) / POWERS;
  return bright > 0. ? vec4(bright, light.y / light.x, at / SPANS + .5) : vec4(0.);
}
`;
