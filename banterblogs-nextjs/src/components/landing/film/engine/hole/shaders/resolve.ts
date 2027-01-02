import { SKY_APART } from '../../galaxy/shaders/unfolded';
import { COMMON, SOUND } from './common';

// Puts the picture together: the light of the galaxy (../../galaxy), and the
// machines or the archive before it.

/** Colour with a mask for the bloom in alpha, and the distance of what is seen. */
export const RESOLVE_FRAGMENT = /* glsl */ `
${COMMON}
${SOUND}
${SKY_APART}
#define NOTHING 1e9
in vec2 vUv;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oDist;
uniform sampler2D tScene, tSceneDepth;
uniform bool uScene;
uniform vec4 uDepthP;
uniform vec3 uBg;
uniform vec2 uScenePx;
// how far off the stars are for the lens
uniform float uSharpAt;
// How far off the solid thing is that is seen at uv.
float solidAt(vec2 uv) {
  float z = textureLod(tSceneDepth, uv, 0.).r;
  return z > 0. && z < 1. ? length(vec3((uv * 2. - 1. + uProj.zw) / uProj.xy, -1.)) * uDepthP.x / (z * uDepthP.y + uDepthP.z) : NOTHING;
}
// One sample far brighter than its neighbours survives a plain average and turns thin lit edges into dotted lines. So
// each of the four taps is weighted by how it will look once it is graded. covered: how much of the pixel solid things
// fill, which has nothing to do with how bright they are: weighted as well, the edges of the brightest have steps.
void addTap(vec4 s, inout vec4 sum, inout float weight, inout float covered) {
  float k = 1. / (1. + max(s.x, max(s.y, s.z)));
  sum += s * k;
  weight += k;
  covered += s.w * .25;
}
vec4 sceneAt(vec2 uv, out float covered) {
  vec4 a = vec4(0.);
  float w = 0.;
  covered = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 s = textureLod(tScene, uv + (vec2(i & 1, i >> 1) - .5) * uScenePx, 0.);
    if (isSound(s.rgb)) addTap(s, a, w, covered);
  }
  return a / max(w, 1e-6);
}
vec4 sceneAt(vec2 uv) {
  float covered;
  return sceneAt(uv, covered);
}
// A silhouette before bright stars is mixed as the two will look, not as light adds up: otherwise a half covered
// pixel stays nearly as bright as they are, and the edge shows steps.
vec3 edgeMix(vec3 back, vec3 front, float a) {
  back /= 1. + max(back.r, max(back.g, back.b));
  front /= 1. + max(front.r, max(front.g, front.b));
  vec3 c = mix(back, front, a);
  return c / max(1. - max(c.r, max(c.g, c.b)), .02);
}
// Whether light beside an outline goes on behind it, and can be read a step farther out: clear of the solid thing's own
// soft edge. Across a thin gap that is the soft edge of the next solid thing, which is no light behind this one: added
// here, it turned the gap into a row of dots.
bool goesOn(vec2 at, vec2 step_) {
  return min(solidAt(at + step_), solidAt(at + step_ * 2.)) >= NOTHING;
}
void main() {
  vec3 col = uBg + skyAt(vUv);
  float covered = 0.;
  vec4 cov = uScene ? sceneAt(vUv, covered) : vec4(0.);
  float own = uScene ? solidAt(vUv) : NOTHING;
  // seam: the edge of something solid, shared with whatever is behind it
  bool nr = own < NOTHING, seam = false;
  // see-through light beside an outline: it goes on behind the solid thing
  vec4 beside = vec4(0.);
  if (uScene && covered > .02 && covered < .98) {
    vec2 e1_ = vec2(uScenePx.x * 2., 0.), e2_ = vec2(0., uScenePx.y * 2.);
    float found = 0.;
    for (int i = 0; i < 4; i++) {
      vec2 at = vUv + (i < 2 ? e1_ : e2_) * (i % 2 == 0 ? 1. : -1.);
      float there = solidAt(at);
      own = min(own, there);
      vec2 step_ = (at - vUv) * .5;
      if (there < NOTHING || !goesOn(at, step_)) continue;
      beside += sceneAt(at + step_);
      found += 1.;
    }
    beside /= max(found, 1.);
    beside = beside.a > .6 ? vec4(0.) : beside;
    seam = own < NOTHING;
    if (seam) nr = false;
  }
  if (nr) col = col * (1. - cov.a) + cov.rgb;
  oDist = vec4(nr ? own : uSharpAt, 0., 0., 1.);
  // the sky is made of points: neither bloom nor grain nor fringe may lie over it (shaders/lens.ts)
  o = vec4(col, nr ? 1. : 0.);
  // see-through things without a depth: spinning rotors, light
  if (uScene && !nr && !seam && cov.a > .002 && textureLod(tSceneDepth, vUv, 0.).r >= 1.)
    o = vec4(o.rgb * (1. - cov.a) + cov.rgb, cov.a);
  if (seam) {
    o.rgb = o.rgb * (1. - beside.a) + beside.rgb;
    o.rgb = edgeMix(o.rgb, cov.rgb / max(cov.a, 1e-4), covered);
    o.a = covered;
  }
}
`;
