import { PCG } from '../../hole/shaders/common';
import { OVERLAP, SINGLES } from './apart';

// What the light of the galaxy looks like: points, however near one comes. Both patterns lie still in space, each on
// the surface its light comes from, and always at about the size of a pixel.

/** The stars below what a pixel can tell apart: their number goes up and down from one to the next, about 1. */
export const STARDUST = /* glsl */ `
uniform sampler2D tStardust;
float stardust(vec2 at, float pix) {
  float l = log2(pix / 1e-4) - .5, k = floor(l), cell = 1e-4 * exp2(k), px = cell / pix;
  return mix(textureLod(tStardust, at / (cell * 2048.), max(-log2(px) - 1., 0.)).r,
             textureLod(tStardust, at / (cell * 4096.) + .37, 0.).r, l - k);
}
`;
/**
 * The stars of the sky stand on one even sphere between its two sheets of clouds, so far from the origin. With a set on
 * each, every star came twice, side by side, as soon as the lens had moved: short dashes.
 */
export const SPHERE = 6.8;
/** How wide the cells of the stars are, as an angle, in the middle one of their sizes. */
export const CELL = 0.00105;

/** The stars that one can tell apart are no part of the light, but handed on one by one (apart.ts). */
export const STARLIGHT = /* glsl */ `
// how many pixels of the picture a star is wide, to one on a screen of 900 lines
uniform float uPoint;
${PCG}
// The stars that are too many to be told apart, one to a cell, in cells of doubling size: a star of a cell twice as
// large is that much rarer and brighter. Cells under three pixels are not drawn, their light is in the glow; the closer
// one looks, the smaller the cells that are.
const float CELL = ${CELL};
const int FINEST = -6;
${STARDUST}${OVERLAP}${SINGLES}// of the stars that have their place on a surface where a pixel is so wide: together as bright, however many of them are seen
float gainAt(float pix) { return .085 * pow(pix * perStar() / 1e-3, -1.32); }
// toPx: what a step along the surface is on the screen, in pixels. A star is drawn round there, wherever in the
// picture it is and however its surface lies: measured along the surface, stars off the middle were short dashes.
// gain: of a cell that is CELL wide. rounds: the cells of that size there are along x until it begins anew, as a power
// of two; none if it never does. Gives the brightest star in this pixel, if it is brighter than what was met before.
vec3 throng(vec2 at, mat2 toPx, float lum, float pix, float gain, int rounds) {
  vec3 brightest = vec3(0.);
  pix *= perStar();
  int least = clamp(int(ceil(log2(2.2 * pix / CELL))), FINEST, 4);
  for (int j = least; j < min(least + 5, 5); j++) {
    float cell = CELL * exp2(float(j)), px = cell / pix, seen = smoothstep(2.2, 3.4, px);
    if (seen <= 0.) continue;
    vec2 p = at / cell;
    ivec2 i = ivec2(floor(p - .5));
    float mean = gain * pow(2.5, float(j));
    for (int k = 0; k < 4; k++) {
      ivec2 c = i + ivec2(k & 1, k >> 1);
      ivec2 own_ = rounds > 0 ? ivec2(c.x & ((1 << (rounds - j)) - 1), c.y) : c;
      vec3 h = vec3(pcg(uvec3(own_ + 262144, j + 8))) / 4294967296.;
      vec2 r = toPx * ((p - vec2(c) - .02 - .96 * h.xy) * cell);
      float share = shareOf(r * uPoint);
      if (share <= 0.) continue;
      // a steep law. Where there is little light there are few stars, not many faint ones: those would be a grey fog
      float s = mean * max(pow(min(lum, 4.) / (h.z + .004), .8) - .22, 0.) * smoothstep(1., .6, h.z);
      if (s <= 0.) continue;
      vec3 h2 = vec3(pcg(uvec3(own_.yx + 262144, j + 17))) / 4294967296.;
      vec3 tint = mix(vec3(1.22, .93, .70), vec3(.96, 1.01, 1.06), smoothstep(.05, .6, h2.x));
      s *= seen * share;
      if (s <= met.z) continue;
      met = vec3(-r * uPoint, s);
      brightest = tint * s;
    }
  }
  return brightest;
}
// the galaxy in the frame of the camera, and the ray in it, which main() sets
mat3 toCamera;
vec3 ray;
// A step in space, at t along the ray, in pixels of the picture; as wide as a star is there.
vec2 asSeen(vec3 step_, float t) {
  vec3 c = toCamera * step_;
  return (c.xy - ray.xy / ray.z * c.z) / (-ray.z * t * uPix * uRough * uPoint);
}
vec2 pixels(vec3 step_, float t) { return asSeen(straight * step_, t); }
`;
