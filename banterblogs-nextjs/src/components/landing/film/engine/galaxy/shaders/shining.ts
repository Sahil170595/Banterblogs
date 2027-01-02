import { SPHERE } from './starlight';

/**
 * What shines along a ray (march.ts): glowing gas, the haze, and the star clouds with the bulge behind them, as single
 * stars and as the glow between those. hasRings: the lens is where the hole draws the sky out into rings about it.
 */
export const shining = (hasRings: boolean): string => /* glsl */ `
// What is this near is not a glow any more, but stars one by one.
const vec2 PASSING = vec2(.2, 1.1);
// from among the dust it is one of many things, not a lamp
const float PALER = .16;
// hydrogen, behind dust: a dull red. More yellow in it, and it would be an ember.
const vec3 GLOWS_RED = vec3(.9, .155, .055);
vec3 glowing(vec2 at) {
  float t = meet(GAS, 1., 2, at), here = smoothstep(1.6, 3.4, t);
  if (here <= 0.) return vec3(0.);
  float gas = lightAt(at, seenFrom(t, GAS_AT)).a;
  if (gas < .01) return vec3(0.);
  Fine f = fineAt(uEye + d * t, GAS_AT, t * soft, smoothstep(NEARING.x, NEARING.y, t));
  return T * GLOWS_RED * mix(1., PALER, uAmong) * (1. - drawn) * gas * gas * 1.5 * here * exp(6. * f.on.a + 9. * f.in_.a);
}
vec3 hazeAt(vec2 at) {
  float t = meet(HAZE, 1., 3, at);
  if (t < GONE.x) return vec3(1.);
  float r = length(uEye + d * t), pix = seenFrom(t, r), near = smoothstep(NEARING.x, NEARING.y, t);
  float haze = -2. * log(max(1. - lightAt(at, mix(pix, max(pix, COARSE), near)).b, .004));
  Fine f = fineAt(uEye + d * t, ABOUT[HAZE], t * soft, near);
  haze *= exp(1.1 * f.on.a + 14. * f.in_.a - .5 * near) * smoothstep(.3, 1.5, t);
  return exp(-haze * vec3(.74, 1., 1.27));
}
// The light of lum in all, as single stars and as the glow of those that nothing resolves; the nearer one comes, the more
// of it falls apart into stars. Off the bright clouds there is no glow at all: single stars on black.
const float SPHERE = ${SPHERE.toFixed(1)};
// where the sky is drawn out: how much of the glow is left, and how much brighter its stars are for the rest
const float HAZE_LEFT = .3, FALLS_APART = .7, ROUND = 6.2831853;
const vec2 PRESSED = vec2(3., 8.);
// The stars in rings, and how bright the glow between them is there. As many stand round a ring as make their cells square
// in the picture: a power of two, so that they close, and between two of those it is some of each.
vec4 ringed(float lum) {
  float fine = uPix * uRough, k = log2(ROUND * ringAcross * ringSlope / CELL), whole = floor(k), part = k - whole;
  vec4 sum = vec4(0.);
  for (int i = 0; i < 2; i++) {
    int rounds = clamp(int(whole) + i, 6, 18);
    float wide = CELL * exp2(float(rounds)) / ROUND, pix = fine * max(wide / ringAcross, ringSlope);
    vec2 at = vec2(ringAt.x * wide, ringAt.y);
    // its clouds are torn in rings as well, or it would be one even dusting
    vec3 p = vec3(cos(ringAt.x) * wide, sin(ringAt.x) * wide, at.y);
    float torn = 7. * (grainAt(p + 1.7, 1.3, pix) - even).r + 7. * (grainAt(p, .34, pix) - even).g + 5. * (grainAt(p + 3.1, .09, pix) - even).b - .25;
    mat2 toPx = mat2(asSeen(ringRound * ringAcross / wide, 1.), asSeen(ringOut / ringSlope, 1.));
    sum += (i == 0 ? 1. - part : part) * vec4(throng(at, toPx, lum * exp(torn), pix * uPoint, .085 * pow(pix / fine, -1.32), rounds), exp(torn));
  }
  return sum;
}
// Hands on the star, and gives the glow. by: what else is done to both
float starry(float lum, vec3 by) {
  float t = sqrt(max(along * along - own + SPHERE * SPHERE, 0.)) - along, pix = t * pixel / SPHERE;
  vec3 p = uEye + d * t;
  vec2 at = bearingOf(p);
  float near = smoothstep(.0009, .0004, pix * perStar()), glow = mix(.78, .62, near) * lum / (lum + .15), flat_ = length(p.xy);
  mat2 toPx = mat2(pixels(vec3(-p.y, p.x, 0.), t), pixels(vec3(-p.z * p.xy / flat_, flat_), t));
  // by the core the clouds are near enough to fall apart: what was glow is stars
  glow *= mix(1., .4, uClose) * mix(1., HAZE_LEFT, drawn);
  vec4 stars = drawn < 1. ? vec4(throng(at, toPx, lum, pix * uPoint, .085, 0), 1.) : vec4(0.);
${hasRings ? '  if (drawn > 0.) stars = mix(stars, ringed(lum), drawn);' : ''}
  // by the edge of the hole the whole sky is pressed into a few pixels, and would be combed
  float pressed = drawn > 0. ? smoothstep(PRESSED.y, PRESSED.x, ringSlope) : 1.;
  stars.rgb *= pressed;
  glow *= pressed;
  dusty = glow * mix(.55, stars.a, drawn) * brightness(by);
  handOn(stars.rgb / max(lum, 1e-4) * mix(.88, 1.4, near) * (1. + 1.3 * uClose + FALLS_APART * drawn) * by);
  return glow * mix(.45 + .55 * stars.a, stars.a, drawn);
}
// as the maps have it, less light than this is none
const float DARK = .012;
// one of the two sheets of star clouds
vec3 cloudsAt(int n, vec2 at) {
  float t = meet(n, 1., 2, at), here = smoothstep(PASSING.x, PASSING.y, t);
  if (here <= 0.) return vec3(0.);
  float near = smoothstep(NEARING.x, NEARING.y, t);
  float pix = seenFrom(t, length(uEye + d * t)), light = lightAt(at, mix(pix, max(pix, COARSE), near)).g;
  if (light < DARK) return vec3(0.);
  float share = textureLod(tShining, mapUv(at, HALF_ROUND), 0.).z;
  Fine f = fineAt(uEye + d * t, ABOUT[n], t * soft, near);
  return vec3(1., .825, .595) * mix(vec3(1.), vec3(1.1, .82, .55), uAmid) * 24. * light * light * light * (n == FAR_CLOUDS ? share : 1. - share) * here * (1. - uAmid) *
         exp(3. * f.on.g - .05 + 3.6 * f.in_.g + 2.2 * f.in_.b);
}
/** The star clouds, and the bulge behind them as it is seen from far. */
vec3 shining(vec2 at) {
  vec3 haze = hazeAt(at), before = T, old = vec3(0.);
  T *= haze;
  vec3 near = cloudsAt(NEAR_CLOUDS, at), far = cloudsAt(FAR_CLOUDS, at);
  vec2 atOld = at;
  float t = meet(OLD, 1., 1, atOld);
  if (uClose < 1. && t > 0.) {
    float smoothed = bulgeAlong(uEye, d, 0.), more = lightAt(atOld, seenFrom(t, OLD_AT)).r;
    if (smoothed > 1e-4) old = vec3(1., .81, .56) * 8. * more * more * more * smoothed * (1. - uClose);
  }
  far = (far + old) * haze;
  near *= haze;
  float lum = dot(near + far, vec3(.3, .5, .2));
  if (lum < 1e-5) return vec3(0.);
  // Before the first screen the rift hides the brightest of it. From among the dust it would burn out.
  return before * (near + far) * starry(lum, before * (near + far) / (1. + uAmong * .45 * lum) * uSky) / (1. + uAmong * .45 * lum);
}
`;
