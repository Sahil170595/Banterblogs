import { COMMON } from './common';

// The machines reflect a spiral galaxy, seen from its outside: a ray from each pixel goes from the haze above its plane
// down through stars, gas and dust, each at its own height. Nothing else of it is ever seen (../traced.ts).

/** Colour in linear light, with what still shines through in alpha. */
export const TRACE_FRAGMENT = /* glsl */ `
${COMMON}
precision highp sampler3D;
in vec2 vUv;
out vec4 o;
// where the camera is, and the axis of the galaxy with two axes in its plane
uniform vec3 uCam, uN, uX, uZ;
uniform float uHalf, uGain, uTime;
uniform int uSteps;
uniform sampler2D tArms;
uniform sampler3D tSpace;

// what dust takes out of light: blue first, so that what comes through is ember
const vec3 REDDENS = vec3(.62, 1.25, 2.1);
const float TOP = 1.7;

vec4 armsAt(vec2 p, vec2 gx, vec2 gy) { return textureGrad(tArms, p / (2. * uHalf) + .5, gx, gy); }
float bulge(vec3 x) {
  float m = dot(x.xy, x.xy) + x.z * x.z * 2.1;
  return pow(1. + m / .85, -2.8);
}
// and the wide soft light about it
float halo(vec3 x) { return .05 * pow(1. + (dot(x.xy, x.xy) + x.z * x.z * 2.6) / 2.4, -2.1); }

void main() {
  vec3 d = viewRay(vUv * 2. - 1.);
  // into the frame of the galaxy, z up; its arms turn slowly
  float an = uTime * .008, ca = cos(an), sa = sin(an);
  vec3 X = uX * ca + uZ * sa, Y = uZ * ca - uX * sa;
  vec3 ro = vec3(dot(uCam, X), dot(uCam, Y), dot(uCam, uN)), rd = vec3(dot(d, X), dot(d, Y), dot(d, uN));
  vec3 col = vec3(0.), T = vec3(1.);
  float dz = abs(rd.z) < .02 ? (rd.z < 0. ? -.02 : .02) : rd.z, side = dz < 0. ? 1. : -1.;
  float t0 = -ro.z / dz, foot = max(t0, .5) * uPix;
  // a pixel on the plane
  vec2 fwd = normalize(rd.xy + 1e-6), across = vec2(-fwd.y, fwd.x), gx = across * foot / (2. * uHalf),
       gy = fwd * foot / abs(dz) / (2. * uHalf);
  float fine = smoothstep(.06, .012, foot);
  // The same heights for every ray, close together where the dust is: there are no steps to see, however it is looked at.
  float K = 3.4, half_ = TOP / sinh(K), was = side * TOP;
  for (int i = 0; i < 96; i++) {
    if (i >= uSteps) break;
    float s = 1. - 2. * (float(i) + .5) / float(uSteps), s1 = 1. - 2. * float(i + 1) / float(uSteps);
    float z = side * half_ * sinh(K * s), next = side * half_ * sinh(K * s1), dt = abs(next - was) / abs(dz);
    was = next;
    float t = (z - ro.z) / dz;
    if (t < .02) continue;
    vec3 x = ro + rd * t;
    float r = length(x.xy);
    if (r > uHalf * 1.05) continue;
    vec4 n = textureLod(tSpace, x * vec3(.42, .42, .85), 0.), k = textureLod(tSpace, x * vec3(1.7, 1.7, 2.6) + .3, 0.);
    // from height to height the arms are read a little to one side, or they would stand up like the grain of wood
    vec4 m = armsAt(x.xy + (n.rg - .5) * .22 + (k.rg - .55) * .10, gx, gy);
    float thick = .15 + .028 * r;
    // stars: the old ones in a thick layer, the young close to the plane, the bulge a ball of its own
    float sech = 1. / cosh(z / thick), starl = m.r * sech * sech / (2. * thick);
    float hy = .040 + .005 * r, zy = z - m.a * .10, youngl = m.g * exp(-zy * zy / (hy * hy)) / (hy * 1.77) * (.35 + 1.5 * n.b * k.r);
    // dust stands in heaps and curls: it is cut out of the layer by noise in space
    float hd = .030 + .011 * r + .06 * n.r * n.r, zd = (z - m.a * .16) / hd, layer = exp(-zd * zd);
    float cut = clamp(1. + (n.g - .62) * 2.6 + (k.g - .6) * 1.5 * fine + (k.b - .5) * 1.1, 0., 3.);
    float dust = m.b * (1. + .9 * smoothstep(3.4, 1., r)) * layer / (hd * 1.77) * cut * cut * 1.55;
    float core = bulge(x), haze = .006 * pow(1. + r * r / 7. + z * z / .55, -1.6);
    vec3 E = vec3(1., .62, .29) * core * 7. + vec3(1., .33, .075) * halo(x) * 7. + mix(vec3(1., .50, .18), vec3(1., .25, .042), smoothstep(.8, 5.5, r)) * starl * 2.1 +
             vec3(1., .56, .24) * youngl * 1.15 + vec3(1., .13, .012) * youngl * n.r * n.r * 6.5 + vec3(1., .26, .05) * haze;
    // the dust is lit from the bulge, and shades itself on the far side
    if (dust > .001) {
      vec2 in_ = -x.xy / max(r, .05);
      float before = armsAt(x.xy + in_ * .16, gx * 2., gy * 2.).b, lit = exp(-.9 * before) * (.35 + .65 * exp(-zd * .8 * side));
      E += dust * lit * (vec3(1., .27, .05) * 1.2 * exp(-r * .55) + vec3(1., .3, .07) * (.06 * m.g + .12 * m.r));
    }
    vec3 a = REDDENS * dust * dt, tr = exp(-a);
    col += T * E * mix(vec3(dt), (1. - tr) / max(REDDENS * dust, vec3(1e-4)), step(.002, dust));
    T *= tr;
  }
  o = vec4(col * uGain, dot(T, vec3(.35, .45, .2)));
}
`;

/** The galaxy before its sky, which is a faint band of dust. */
export const BACKED_FRAGMENT = /* glsl */ `
${COMMON}
in vec2 vUv;
out vec4 o;
uniform sampler2D tGas, tNoise;
uniform vec3 uBg;
uniform float uBand;
vec3 sky(vec3 d) {
  // a band of stars and dust
  const vec3 G = vec3(.30, .90, -.32), T1 = vec3(.917, -.399, 0.);
  vec3 g = normalize(G), t1 = normalize(T1 - g * dot(T1, g)), t2 = cross(g, t1);
  float lat = dot(d, g), lon = atan(dot(d, t2), dot(d, t1)) / TAU;
  float lod = clamp(log2(length(dFdx(d)) / uPix) + .2, 0., 8.);
  vec4 n = textureLod(tNoise, vec2(lon * 2., lat * .55), lod + 1.),
       m = textureLod(tNoise, vec2(lon * 6., lat * 1.9 + .4), lod + .5),
       q = textureLod(tNoise, vec2(lon * 17., lat * 5.7 + .7), lod);
  float w = lat + .10 * (n.r - .5), core = exp(-w * w * 46.), halo = exp(-w * w * 7.),
        dustv = smoothstep(.36, .72, n.g * .42 + m.g * .38 + q.r * .2) * exp(-w * w * 60.);
  float cloud = (.07 * halo + .85 * core) * (.35 + 1.3 * smoothstep(.2, .85, n.r * .5 + m.r * .35 + q.g * .15)) *
                (1. - .9 * dustv);
  // cold haze with a warm heart: the only brown in the picture is lit metal
  vec3 tint = mix(vec3(.30, .38, .56), vec3(.78, .62, .52), smoothstep(.45, 1., core - .35 * dustv));
  return uBg + uBand * cloud * tint;
}
void main() {
  vec4 gas = texelFetch(tGas, ivec2(gl_FragCoord.xy), 0);
  o = vec4(gas.rgb + gas.a * smoothstep(.02, .3, gas.a) * sky(viewRay(vUv * 2. - 1.)), 1.);
}
`;
