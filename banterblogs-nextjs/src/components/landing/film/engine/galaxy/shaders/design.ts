// The design of the first screen: where, seen from there, the star clouds lie, the rift and its arms, and the glowing
// gas. Angles are in degrees from the core along the plane (bearing) and out of it (height). maps.ts works it out, and
// space.ts says how far off each of these things is.

export const DESIGN = /* glsl */ `
float bell(float x) { return exp(-x * x); }
// degrees from one bearing to another, the short way round
float turn_(float l) { return l - 360. * floor(l / 360. + .5); }
// star clouds: bearing, height, width (degrees) and light
#define CLOUDS_N 17
const vec4 CLOUDS[CLOUDS_N] = vec4[CLOUDS_N](vec4(10.5, -2.7, 2.6, 1.3), vec4(18.2, -2.4, 3.4, 1.0),
  vec4(28.5, -2.6, 3.9, 1.1), vec4(-11.5, 2.7, 3.2, .9), vec4(-19.5, 2.5, 4.4, 1.15), vec4(-32., 1.2, 4.6, 1.),
  vec4(-56., -2.6, 7., 1.5), vec4(-74., 2.2, 6., 1.1), vec4(-103., 2.8, 7., 1.2), vec4(-122., -2.9, 8., 1.7),
  vec4(-141., 2., 6., .9), vec4(56., 2.4, 6.5, 1.2), vec4(78., -3., 8., 1.7), vec4(103., 2.4, 7., 1.1),
  vec4(143., -2.8, 8., 1.4), vec4(163., 2.6, 7.5, 1.6), vec4(-174., -2.6, 7., 1.4));
// where the gas glows: bearing, height and size, degrees
#define NEBULAE_N 14
const vec3 NEBULAE[NEBULAE_N] = vec3[NEBULAE_N](vec3(5.6, .7, .60), vec3(7.1, 1.1, .26), vec3(12.4, 1.5, .42),
  vec3(-7.6, -1.5, .50), vec3(-9.0, -.6, .30), vec3(-15.4, -.6, .40), vec3(.9, -1.5, .26),
  vec3(29., -1.2, .6), vec3(-28., .6, .7), vec3(-66., -.7, 1.0), vec3(71., 1.2, 1.1), vec3(112., -.6, .9),
  vec3(-117., .9, 1.1), vec3(158., -1., 1.1));
/** far from the core, from this bearing to that, the band is the nearer disk: thicker, in larger clouds */
float nearer(float l) { return smoothstep(30., 58., abs(l)); }

// Where the middle of the rift lies at this bearing (degrees), and how wide it is torn. To the left of the core it
// climbs out of the plane and splits the band in two; to the right it is a chain of clouds.
float riftMid(float l) {
  return .35 + 1.3 * smoothstep(6., 34., l) * smoothstep(170., 60., l) - .9 * smoothstep(-8., -30., l) * smoothstep(-170., -60., l) +
         .7 * sin(l / DEG * 6. + .6) + .5 * nearer(l) * sin(l / DEG * 11. + 2.);
}
float riftWide(float l) {
  return 1.30 + 1.05 * smoothstep(2., 26., l) * smoothstep(80., 40., l) + .45 * sin(l / DEG * 11. + 2.) + .55 * nearer(l);
}
float limb(vec2 p, vec2 a, vec2 b, float wa, float wb) {
  vec2 e = b - a, v = p - a;
  float t = clamp(dot(v, e) / dot(e, e), 0., 1.), w = mix(wa, wb, t);
  return bell(length(v - e * t) / w) * (1. - .4 * t);
}
// the torn lane along the plane
float lane(vec2 p, float lift, float spread) {
  float y = (p.y - riftMid(p.x) - lift) / (riftWide(p.x) * spread);
  return .92 * bell(y) + .30 * exp(-abs(y) * .62);
}
// The arms it throws out of the plane: some by hand about the core, and beyond that one or two to every few degrees.
float arms(vec2 p) {
  float s = 0.;
  if (abs(p.x) < 48.) {
    s = max(s, limb(p, vec2(5., .8), vec2(15., 6.4), .95, .35));
    s = max(s, .95 * limb(p, vec2(-1., .4), vec2(3.2, 4.7), .9, .42));
    s = max(s, .9 * limb(p, vec2(-7., .2), vec2(-13.5, 3.8), .7, .3));
    s = max(s, .85 * limb(p, vec2(9., .5), vec2(5., -3.6), 1., .42));
    s = max(s, .9 * limb(p, vec2(18., 1.4), vec2(29., -2.2), 1., .5));
    s = max(s, limb(p, vec2(7., .9), vec2(27., 4.6), .8, 1.3));
    s = max(s, .9 * limb(p, vec2(-9., -.4), vec2(-24., 1.9), .8, .9));
  }
  if (abs(p.x) > 26.)
    for (int i = -1; i <= 1; i++) {
      float n = mod(floor(p.x / 12.) + float(i) + 60., 30.);
      vec3 h = random3(uvec3(n, 7, 3)), g = random3(uvec3(n, 11, 5));
      vec2 a = vec2((floor(p.x / 12.) + float(i) + h.x) * 12., 0.);
      a.y = riftMid(turn_(a.x));
      vec2 to = vec2((h.y - .5) * 17., (g.x > .5 ? 1. : -1.) * (3. + 4.5 * h.z));
      s = max(s, .92 * limb(p, a, a + to, 1.5 + .7 * g.y, 1.));
    }
  return s;
}
`;
