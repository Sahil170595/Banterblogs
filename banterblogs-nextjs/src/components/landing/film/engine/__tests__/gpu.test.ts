import { describe, expect, it } from 'vitest';
import { gpuIdle, isIntegrated } from '../gpu';

// Which size of the film a GPU gets, by the names that browsers give them.

/** A GPU that holds back what it was given until something new comes, and is done so many looks after that. */
function lazyGpu(looks: number) {
  const SCISSOR = 2;
  const state = { target: 'of the film' as unknown, isCut: true };
  const shades: number[] = [];
  /** the targets that were cleared, and whether a part of them was spared */
  const cleared: unknown[] = [];
  let left = looks;
  /** what was made and not given back */
  const held = new Set<unknown>();
  const make = (what: string) => () => {
    held.add(what);
    return what;
  };
  const drop = (what: unknown) => void held.delete(what);
  const known: Record<string, unknown> = {
    SIGNALED: 1,
    SCISSOR_TEST: SCISSOR,
    fenceSync: () => ({}),
    isContextLost: () => false,
    getSyncParameter: () => (left > 0 ? 0 : 1),
    getParameter: () => state.target,
    isEnabled: () => state.isCut,
    enable: (what: number) => void (state.isCut ||= what === SCISSOR),
    disable: (what: number) => void (state.isCut &&= what !== SCISSOR),
    createFramebuffer: make('a pixel'),
    createRenderbuffer: make('its colour'),
    deleteFramebuffer: drop,
    deleteRenderbuffer: drop,
    bindFramebuffer: (_kind: number, target: unknown) => void (state.target = target),
    clearBufferfv: (_what: number, _at: number, [shade]: number[]) => {
      if (shade !== shades.at(-1)) left--;
      shades.push(shade);
      cleared.push(state.isCut ? 'a part' : state.target);
    },
  };
  const nothing = () => undefined;
  const gl = new Proxy(known, { get: (target, name) => target[String(name)] ?? nothing });
  return { gl: gl as unknown as WebGL2RenderingContext, state, cleared, held };
}

describe('waiting for the GPU', () => {
  const options = { poll: 0, wanted: () => true };

  it('gives it something new at every look, and leaves the context as it was', async () => {
    const { gl, state, cleared, held } = lazyGpu(3);
    await gpuIdle(gl, options);
    // nothing is kept: another film may come to this context, or the same one after it was lost
    expect([...held]).toEqual([]);
    expect(cleared).toEqual(['a pixel', 'a pixel', 'a pixel']);
    expect(state).toEqual({ target: 'of the film', isCut: true });
  });

  it('is over at once when it is done', async () => {
    const { gl, cleared } = lazyGpu(0);
    await gpuIdle(gl, options);
    expect(cleared).toEqual([]);
  });
});

describe('a GPU that shares its memory with the rest of the device', () => {
  it.each([
    'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon(TM) RX Vega 10 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Apple GPU',
  ])('is %s', (name) => expect(isIntegrated(name)).toBe(true));

  it.each([
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Laptop GPU (0x000027E0) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, Radeon RX Vega 56 (0x0000687F) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon RX 7800 XT (0x0000747E) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon Pro 5500M OpenGL Engine, OpenGL 4.1)',
  ])('is not %s', (name) => expect(isIntegrated(name)).toBe(false));
});
