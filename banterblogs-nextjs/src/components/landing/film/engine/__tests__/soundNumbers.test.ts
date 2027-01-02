import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { metalFragmentShader } from '../../materials/metalShader';
import { shadowFrom } from '../galaxy/sagittarius';
import { SWARM_VERTEX } from '../galaxy/shaders/swarm';
import { ARMS_FRAGMENT } from '../hole/shaders/arms';
import { Glsl, type Cell, type Value } from './runGlsl';

// GLSL leaves open what a power or a root of less than nothing is, and the direction of no way at all. Most drivers
// give what was meant. One that gives no number could black out a whole machine, so no shader may ask for it.

const number = (value: Value | undefined): number => (typeof value === 'number' ? value : NaN);
/** twice round, in radians */
const ROUND = Array.from({ length: 145 }, (_, i) => ((i - 72) * Math.PI) / 36);

describe('the arms of the galaxy that the machines reflect', () => {
  // what GLSL has under these names, and runGlsl.ts does not
  const MATHS = 'const float PI = 3.14159265359, TAU = 6.28318530718; float mod(float a, float b) { return a - b * floor(a / b); }';

  it('have lanes of dust that are numbers on both sides of their middle, and alike there', () => {
    const arms = new Glsl(`${MATHS}${ARMS_FRAGMENT}`);
    const dust = ROUND.map((two) => number(arms.call('laneAt', two, 2 * two, 5)));
    for (const light of dust) expect(light).toBeGreaterThanOrEqual(0);
    // without the lanes of the minor arms, which begin farther out
    const [before, behind] = [0.3, -0.3].map((off) => number(arms.call('laneAt', off - 0.95, 0, 1)));
    expect(before).toBeCloseTo(behind, 5);
    expect(before).toBeLessThan(number(arms.call('laneAt', -0.95, 0, 1)));
  });

  it('have crests that are numbers for a cosine that comes out a little under -1, as it may', () => {
    const arms = new Glsl(`${MATHS}float rough(float a) { return 1.0005 * cos(a); }${ARMS_FRAGMENT.replaceAll(' cos(', ' rough(')}`);
    for (const a of ROUND) expect(number(arms.call('crestAt', a, 2.6))).toBeGreaterThanOrEqual(0);
    expect(arms.call('crestAt', Math.PI, 2.6)).toBe(0);
  });
});

describe('the light on metal', () => {
  const metal = metalFragmentShader(THREE.ShaderLib.physical.fragmentShader);
  /** What is left of it there, by the line of the shader that puts a machine in the way of its own light. */
  const litAt = (at: readonly number[], rig: readonly number[], hole: readonly number[]) => {
    const line = metal.split('\n').find((text) => text.includes('kHole.w'));
    const shader = new Glsl(`uniform vec4 kRig, kHole; float litAt(vec3 vKW) { float l = 1.; ${line} return l; }`, { kRig: rig, kHole: hole });
    return number(shader.call('litAt', at));
  };

  it('is as it was where a machine is not told where the hole is, and in the middle of the world', () => {
    expect(litAt([1, 2, 3], [0, 0, 0, 9], [0, 0, 0, 0])).toBe(1);
  });

  it('is on the side towards the hole where it is told', () => {
    const [near, far] = [-5, 5].map((z) => litAt([0, 0, z], [0, 0, 0, 9], [0, 0, -40, 1]));
    expect(near).toBe(1);
    expect(far).toBe(0);
  });

  it('is a number beside the edge of a part, where the share of light that gets there comes out a little under 0', () => {
    const [theirs] = /float computeSpecularOcclusion[^}]*}/.exec(THREE.ShaderChunk.lights_physical_pars_fragment) ?? [];
    const [call] = /computeSpecularOcclusion\( nv[^;]*?material\.roughness \)/.exec(metal) ?? [];
    const shader = new Glsl(`float saturate(float x) { return clamp(x, 0., 1.); } ${theirs}
      float mirrored(float nv, float a, float rough) { return ${call?.replace('material.roughness', 'rough')}; }`);
    expect(shader.call('mirrored', 0, -0.02, 0.4)).toBe(0);
    expect(number(shader.call('mirrored', 0.5, 0.9, 0.4))).toBeGreaterThan(0.8);
  });
});

describe('the hot gas about the hole', () => {
  it('has a place and a light for a grain that stands right between the hole and the lens', () => {
    const swarm = new Glsl(SWARM_VERTEX);
    const grains = [6, 30, 400].flatMap((far) => [1.75, 3, 5].flatMap((off) => [0, 1e-5, 2e-4].map((round) => [round, off, far])));
    for (const [round, off, far] of grains) {
      const [seen, gain]: Cell[] = [{}, {}];
      swarm.call('leavesAt', round, off, far, seen, gain);
      // in the middle of the black disc, which is at least so many times as wide
      expect(number(seen.value), `${round} round, ${off} off, from ${far}`).toBeLessThan(shadowFrom(far) / 100);
      expect(number(gain.value), `${round} round, ${off} off, from ${far}`).toBeGreaterThanOrEqual(0);
    }
  });
});
