import * as THREE from 'three';
import { vi } from 'vitest';
import type { FilmFrame } from '../../types';
import { Machine } from '../../kit';
import type { PlateBodies } from '../../machines/archive';
import { standInMaterials } from '../../materials/standIns';
import type { HoleFrame } from '../hole/hole';
import { DEFAULTS, type HoleParams } from '../hole/quality';
import { createLinks } from '../links';
import { Loop, type LoopOptions } from '../loop';
import { Resolution } from '../resolution';
import { FILM_END } from '../timeline';

// The loop on stand-ins that draw nothing and note what they were asked for.

export const FRAME = 1000 / 60;

/** The film has one sky for all its pictures, and changes that again as soon as one is drawn: what is noted here are copies. */
interface Drawn extends Omit<HoleFrame, 'sky'> {
  sky: Pick<HoleFrame['sky'], 'sky' | 'words' | 'frame'>;
  /** where the camera stood in the world, and how */
  lens: THREE.Matrix4;
  params: HoleParams;
}

export function run(over: Partial<LoopOptions> = {}) {
  const drawn: Drawn[] = [];
  const shown: FilmFrame[] = [];
  let step: ((now: number) => void) | null = null;
  let limit = FILM_END;
  const params: HoleParams = { ...DEFAULTS };
  const hole = {
    params,
    trace: ({ matrixWorld }: THREE.Camera, { sky: { sky, words, frame }, ...rest }: HoleFrame) =>
      void drawn.push({ ...rest, sky: { sky, words, frame: frame.clone() }, lens: matrixWorld.clone(), params: { ...params } }),
    finish: () => {},
    resize: vi.fn(),
  };
  const target = new THREE.WebGLRenderTarget(1, 1);
  const stage = {
    hall: new THREE.Group(),
    machines: new THREE.Group(),
    links: createLinks(),
    main: target,
    atRest: new THREE.WebGLRenderTarget(1, 1),
    lights: { set: () => {} },
    show: () => {},
    draw: () => {},
    settle: vi.fn(),
    resize: vi.fn(),
  };
  const renderer = {
    shadowMap: { needsUpdate: false },
    info: { reset: () => {} },
    setAnimationLoop: (next: typeof step) => void (step = next),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
  };
  const release = vi.fn();
  const onError = vi.fn();
  const pace = { isHeld: false, isAwaited: false, interrupted: false, waitingNow: () => release };
  const high = over.high ?? true;
  // the loop asks no more of these four than what is here
  const parts = { renderer, hole, stage, pace } as unknown as Pick<LoopOptions, 'renderer' | 'hole' | 'stage' | 'pace'>;
  const loop = new Loop({
    ...parts,
    resolution: new Resolution({ tier: high ? 'high' : 'low', density: 1 }),
    high,
    still: false,
    startsLit: true,
    limit: () => limit,
    onFrame: (frame) => void shown.push(frame),
    onError,
    ...over,
  });
  loop.resize(1440, 900);
  loop.start();
  let now = 5000;
  return {
    loop,
    drawn,
    shown,
    pace,
    stage,
    hole,
    renderer,
    release,
    onError,
    setLimit: (u: number) => void (limit = u),
    frames: (count: number, ms = FRAME) => {
      const before = shown.length;
      for (let i = 0; i < count; i++) step?.((now += ms));
      return shown.length - before;
    },
    u: () => shown[shown.length - 1]?.u,
  };
}
/** a machine with nothing to see */
export const dummy = (id: string) => new Machine(id, {}, standInMaterials()).finish({ bounds: 5.2, update: () => {} });
export const NO_PLATES: PlateBodies = {
  count: 0,
  solids: [],
  corners: [],
  gap: [0, 0],
  places: [],
  person: { plate: -1, body: new THREE.Box3(), path: [], shareOn: () => 0 },
  matrixAt: (_, out) => out.identity(),
  heightOf: () => 0,
};
