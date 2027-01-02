// What the passes share.

/** One triangle over the whole target. */
export const FULL_SCREEN = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * .5 + .5;
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

/** What the clouds, the dust and the stars of the sky are scattered by: three whole numbers for three others, as good as random (Jarzynski and Olano 2020). */
export const PCG = /* glsl */ `
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}
`;

export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
#define PI 3.14159265359
#define TAU 6.28318530718
// the camera, of which only the turn is used
uniform mat4 uCamToWorld;
// of the projection matrix: 00, 11, 20, 21
uniform vec4 uProj;
// radians across one pixel of the picture
uniform float uPix;
vec3 viewRay(vec2 ndc) { return normalize(mat3(uCamToWorld) * vec3((ndc + uProj.zw) / uProj.xy, -1.)); }
`;

/**
 * A value that is no number, or has no end, is worth one lost sample. Averaged in, it would take everything around it
 * along: one such pixel of a machine becomes a disc under the blur of the lens.
 */
export const SOUND = /* glsl */ `
bool isSound(vec3 c) { return dot(abs(c), vec3(1.)) < 1e6; }
`;
