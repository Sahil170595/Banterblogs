import { STAR } from './apart';

// What a look into the galaxy finds along a pixel, in four whole numbers: its light, the star in that (apart.ts), how much
// comes through to each of seven places on the way, and how much of the light has a grain. As three outputs the driver
// compiled that long program twice, the second time at its first draw, and nothing else could be drawn for seconds.

export const PACK = /* glsl */ `
uint bytes(vec4 v) {
  uvec4 b = uvec4(clamp(v, 0., 1.) * 255. + .5);
  return b.x | b.y << 8 | b.z << 16 | b.w << 24;
}
${STAR}
// light as three numbers with one power of two
uint oneOf(vec3 light) {
  light = clamp(light, 0., 6e4);
  float power = max(floor(log2(max(light.r, max(light.g, light.b)) + 1e-9)) + 1., -15.);
  uvec3 m = uvec3(min(light * exp2(9. - power) + .5, 511.));
  return m.r | m.g << 9 | m.b << 18 | uint(power + 15.) << 27;
}
uvec4 packed_(vec3 light, vec3 star, vec4 near, vec4 far) {
  return uvec4(oneOf(light), isSound(star) ? bytes(starIn(star, loneAt)) : 0u, bytes(near), bytes(far));
}
`;

/** How much comes through, of one of the two last numbers. */
export const UNPACK_SHARES = /* glsl */ `
vec4 shares(uint v) { return vec4(uvec4(v, v >> 8, v >> 16, v >> 24) & 255u) / 255.; }
`;
