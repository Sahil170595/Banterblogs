import * as THREE from 'three';
import { wholeLike } from '../firstDraw';
import type { Uniforms } from './passes';

// The single stars of the galaxy that the machines reflect (traced.ts). Each has a place of its own in the disk, the
// bulge or the thin halo, and turns with the arms. How many of them shine where is read from the same map as the arms,
// so they gather where it is lit.

const COUNT = { high: 260_000, low: 60_000 };
/** the seed of their places, which are the same every time */
const SEED = 20260;

const VERTEX = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
#define TAU 6.28318530718
in vec3 position;
in vec4 s;
uniform vec3 cameraPosition;
uniform mat4 viewMatrix, projectionMatrix;
uniform sampler2D tArms, tGas;
uniform vec3 uN, uX, uZ;
// uPx: pixels of the picture for a length of one, one away
uniform float uTime, uHalf, uPx;
out vec3 c;
out float sharp;
// a star is as wide as this share of a pixel
const float SHARE = .85;
void main() {
  vec4 h = fract(s * vec4(7919., 6521., 9341., 5167.));
  float r = -2.15 * log(max(s.x * s.y, 1e-6)), th = s.z * TAU, z, old = 0., young = 0., keep;
  vec3 p;
  if (h.x < .16) {
    // the bulge: a ball, a little flat
    r = .16 * pow(max(s.w, 1e-4), -.62);
    float up = h.y * 2. - 1.;
    p = vec3(sqrt(1. - up * up) * vec2(cos(th), sin(th)), up * .7) * r;
    old = 1.;
    keep = step(r, 3.2);
  } else {
    p = vec3(cos(th), sin(th), 0.) * r;
    vec4 m = textureLod(tArms, p.xy / (2. * uHalf) + .5, 1.);
    // against what a disk without arms would have there
    float even = exp(-r / 2.5);
    old = m.r / (even * 1.6 + 1e-4);
    young = m.g * 3.2;
    keep = step(h.w, min(.05 + .55 * old + young, 1.)) * step(r, uHalf);
    float layer = mix(.17 + .03 * r, .03, min(young * 1.6, .9));
    if (h.x > .95) layer = 1.1;
    p.z = layer * .5 * log(max(s.w, 1e-4) / max(1. - s.w, 1e-4)) * .8 + m.a * .1;
  }
  float ca = cos(uTime * .008), sa = sin(uTime * .008);
  vec3 X = uX * ca + uZ * sa, Y = uZ * ca - uX * sa, q = X * p.x + Y * p.y + uN * p.z;
  vec4 v = viewMatrix * vec4(q, 1.);
  gl_Position = projectionMatrix * v;
  float d = max(-v.z, .05);
  if (keep < .5 || -v.z < .15) {
    gl_Position = vec4(2., 2., 2., 1.);
    gl_PointSize = 0.;
    return;
  }
  // few are bright: the more a star shines, the rarer it is
  float rare = fract(h.y * 61.7 + h.z), L = min(.0015 / (pow(rare, 1.6) + .0006), 2.6);
  L *= .6 + 1.8 * min(young, 1.4);
  float near = uPx / d;
  // from close by there is more to see of each, but not as much more as there would be
  L *= pow(near / 43., .75) * smoothstep(.15, .8, d);
  vec3 cool = vec3(1., .32, .06), warm = vec3(1., .64, .32), hot = vec3(1., .84, .64);
  c = mix(mix(cool, warm, smoothstep(.15, .7, h.z)), hot, smoothstep(.75, 1., h.z) * min(.25 + young, 1.)) * L;
  // dust between
  float T = textureLod(tGas, clamp(gl_Position.xy / gl_Position.w * .5 + .5, vec2(0.), vec2(1.)), 0.).a;
  float under = step(p.z * sign(dot(cameraPosition, uN)), .02);
  c *= mix(1., T * T, under);
  float sz = mix(.62, 1.15, smoothstep(.05, 1.4, L)) * SHARE;
  sharp = 1. / (2. * sz * sz);
  c /= max(1., sz * sz);
  gl_PointSize = clamp(sz * 7., 3., 11.);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
in vec3 c;
in float sharp;
out vec4 o;
void main() {
  vec2 p = (gl_PointCoord - .5) * clamp(sqrt(.5 / sharp) * 7., 3., 11.);
  o = vec4(c * exp(-dot(p, p) * sharp), 0.);
}`;

/** Evenly random places, the same every time (mulberry32). */
function scatter(count: number): Float32Array {
  const places = new Float32Array(count * 4);
  let state = SEED;
  for (let i = 0; i < places.length; i++) {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    places[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return places;
}

export class StarField {
  readonly scene = new THREE.Scene();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.RawShaderMaterial;

  constructor(high: boolean, uniforms: Uniforms) {
    const count = high ? COUNT.high : COUNT.low;
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('s', new THREE.BufferAttribute(scatter(count), 4));
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    const points = new THREE.Points(this.geometry, this.material);
    points.frustumCulled = false;
    this.scene.add(points);
  }

  /** A few stars for the first draw, which the caller disposes of. */
  sample(): THREE.Points<THREE.BufferGeometry> {
    const few = new THREE.Points(wholeLike(this.geometry), this.material);
    few.frustumCulled = false;
    return few;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
