import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Atlas } from '../galaxy/atlas';
import { designFragment, type SkyPart } from '../galaxy/shaders/maps';
import { SIZES } from '../galaxy/sizes';
import type { Pass, PassRenderer } from '../hole/passes';
import type { ProgramQueue } from '../programQueue';
import { Glsl } from './runGlsl';

// The first picture of the film waits for the maps of the sky, and the driver takes seconds over what draws them.

const isPart = (pass: Pass, part: SkyPart) => pass.material.fragmentShader === designFragment(part);
/** longer than any chain of promises here */
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

/** A driver that compiles each program when it is told to, and notes what is drawn into what. */
function createDriver(isSlow: (pass: Pass) => boolean) {
  const drawn: { pass: Pass; target: THREE.WebGLRenderTarget; hasMips: boolean }[] = [];
  const waiting: (() => void)[] = [];
  const drawer = {
    draw: (pass: Pass, target: THREE.WebGLRenderTarget) => void drawn.push({ pass, target, hasMips: target.texture.generateMipmaps }),
    drawSlice: () => {},
    compile: (pass: Pass) => (isSlow(pass) ? new Promise<void>((resolve) => void waiting.push(resolve)) : Promise.resolve()),
    run: (work: () => void) => work(),
  } as unknown as PassRenderer;
  const queue = { send: (work: () => unknown) => work(), draw: async (work: () => unknown) => work() } as unknown as ProgramQueue;
  return { drawn, drawer, queue, compileRest: () => waiting.forEach((done) => done()) };
}

describe('the maps of the sky', () => {
  it('are each made as soon as their own programs are there, not when all are', async () => {
    const atlas = new Atlas(SIZES.low.atlas);
    const { drawer, queue, compileRest } = createDriver((pass) => isPart(pass, 'light'));
    const all = atlas.warm(queue, drawer, () => {});
    await settled();
    const { tDustCore, tDustRound, tFoldCore, tFoldRound, tGrain, tLightCore, tPlaces } = atlas.uniforms;
    for (const early of [tDustCore, tDustRound, tFoldCore, tFoldRound, tGrain]) expect(early.value).not.toBeNull();
    // the stars stand where the light is
    for (const late of [tLightCore, tPlaces]) expect(late.value).toBeNull();
    compileRest();
    await all;
    for (const { value } of [tLightCore, tPlaces]) expect(value).not.toBeNull();
  });

  it('are made once, and whole: gas is added to the light in every tile, and only then is a map made smaller', async () => {
    const atlas = new Atlas(SIZES.low.atlas);
    const { drawn, drawer, queue } = createDriver(() => false);
    await atlas.warm(queue, drawer, () => {});
    const made = drawn.length;
    atlas.make(drawer, () => {});
    expect(drawn).toHaveLength(made);
    for (const { value } of [atlas.uniforms.tLightCore, atlas.uniforms.tLightRound]) {
      const tiles = drawn.filter(({ target }) => target.texture === value);
      expect(tiles.map(({ pass }) => isPart(pass, 'gas'))).toEqual(tiles.map((_, i) => i % 2 === 1));
      expect(tiles.map(({ hasMips }) => hasMips)).toEqual(tiles.map((_, i) => i === tiles.length - 1));
      const { blending, blendSrc, blendDst } = tiles[1].pass.material;
      expect([blending, blendSrc, blendDst]).toEqual([THREE.CustomBlending, THREE.OneFactor, THREE.OneFactor]);
    }
  });

  it('hold light and gas in one: each leaves the channels of the other at nothing', () => {
    const found = 'vec3 lightAt(vec3 d) { return vec3(1., 2., .5); } float gasAt(vec3 d) { return .7; }';
    const shown = (part: SkyPart) => new Glsl(`${designFragment(part)}\n${found}`).call('shownAt', [1, 0, 0], 0) as readonly number[];
    const [light, gas] = [shown('light'), shown('gas')];
    expect(light[3]).toBe(0);
    expect(Math.min(...light.slice(0, 3))).toBeGreaterThan(0);
    expect(gas.slice(0, 3)).toEqual([0, 0, 0]);
    expect(gas[3]).toBeCloseTo(0.7, 5);
  });
});
