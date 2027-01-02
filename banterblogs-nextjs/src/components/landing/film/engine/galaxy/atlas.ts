import * as THREE from 'three';
import type { ProgramQueue } from '../programQueue';
import { Pass, uniform, type PassRenderer } from '../hole/passes';
import { DEPTHS_FRAGMENT, GRAIN_FRAGMENT, STARDUST_FRAGMENT, designFragment } from './shaders/maps';
import { PLACES_FRAGMENT, PLACES_WIDE } from './shaders/stars';

// What the galaxy is read from, worked out once while the film loads: what every direction has to show, how far off
// each part of that is, the fine structure that goes on where the maps end, and the places of the stars.

const { PI, ceil, floor } = Math;

export interface AtlasSize {
  /** the map about the core, as fine as the first screen, and the one all round */
  core: readonly [number, number];
  round: readonly [number, number];
  octaves: number;
  grain: number;
  /** stars that stand alone from the first screen on, and those of the swarm in the bulge and the star clouds */
  sparse: number;
  swarm: number;
}

/** half the width and height of each map, radians (FRAME in shaders/space.ts) */
const HALF_CORE = [0.69813, 0.34907] as const;
const HALF_ROUND = [PI, 0.32725] as const;
const DEPTHS = { width: 1536, height: 160 };
/** width and height of the pattern of the unresolved stars, which repeats */
const STARDUST = 2048;
/** more than any loop in the shaders goes round */
const MOST = 64;
/** A tile is small enough that no driver takes the work for a hang. */
const TILE = 512;

type Texture = THREE.Texture | null;
/** One of the maps of the sky: where it is read from, and what draws it. */
interface SkyMap {
  holder: THREE.IUniform<Texture>;
  passes: readonly Pass[];
  isRound: boolean;
  /** of the dust: its folds, not how deep it is */
  folds: boolean;
}
const sampler = () => uniform<Texture>(null);
const MIPS = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } as const;
const REPEATS = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping } as const;
const FLAT = { depthBuffer: false } as const;
/** the two outputs of the depths */
const PAIR = { ...FLAT, count: 2, type: THREE.HalfFloatType } as const;

/** The driver's list of what was drawn goes to it now, so that no one piece of work is long. */
type Flush = () => void;

/** Adds to what is in the target. */
function adding(pass: Pass): Pass {
  Object.assign(pass.material, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  return pass;
}

export class Atlas {
  readonly uniforms = {
    tLightCore: sampler(),
    tLightRound: sampler(),
    tDustCore: sampler(),
    tDustRound: sampler(),
    tFoldCore: sampler(),
    tFoldRound: sampler(),
    tWalls: sampler(),
    tShining: sampler(),
    tGrain: sampler(),
    tStardust: sampler(),
    tPlaces: sampler(),
    uGrain: uniform(1),
    uSparse: uniform(0),
  };
  private readonly half = uniform(new THREE.Vector2());
  private readonly folds = uniform(false);
  private readonly slice = uniform(0);
  private readonly makers;
  private readonly maps: readonly SkyMap[];
  private readonly made: { dispose(): void }[] = [];

  constructor(private readonly size: AtlasSize) {
    this.uniforms.uGrain.value = size.grain;
    this.uniforms.uSparse.value = size.sparse;
    const common = { uMost: uniform(MOST) };
    const { half: uHalf, folds: uFolds, slice: uSlice } = this;
    const sky = { ...common, uHalf, uFolds, uOctaves: uniform(size.octaves) };
    this.makers = {
      light: new Pass(designFragment('light'), sky),
      gas: adding(new Pass(designFragment('gas'), sky)),
      dust: new Pass(designFragment('dust'), sky),
      depths: new Pass(DEPTHS_FRAGMENT, common),
      grain: new Pass(GRAIN_FRAGMENT, { ...common, uSlice }),
      stardust: new Pass(STARDUST_FRAGMENT, common),
      places: new Pass(PLACES_FRAGMENT, { ...common, ...this.uniforms }),
    };
    const { light, gas, dust } = this.makers;
    const { tLightCore, tLightRound, tDustCore, tDustRound, tFoldCore, tFoldRound } = this.uniforms;
    const map = (holder: THREE.IUniform<Texture>, passes: readonly Pass[], isRound: boolean, folds = false): SkyMap => ({ holder, passes, isRound, folds });
    this.maps = [
      map(tLightCore, [light, gas], false),
      map(tLightRound, [light, gas], true),
      map(tDustCore, [dust], false),
      map(tDustRound, [dust], true),
      map(tFoldCore, [dust], false, true),
      map(tFoldRound, [dust], true, true),
    ];
  }

  get stars(): number {
    return this.size.sparse + this.size.swarm;
  }

  /**
   * Compiles what makes it, without holding the page, and makes it. Each map is made as soon as its own programs are
   * there, while the driver is at the others: the first picture waits for all of them.
   */
  async warm({ send, draw }: ProgramQueue, drawer: PassRenderer, flush: Flush): Promise<void> {
    const { light, gas, dust, grain, stardust, places, depths } = this.makers;
    const any = new THREE.WebGLRenderTarget(1, 1, FLAT);
    const pair = new THREE.WebGLRenderTarget(1, 1, PAIR);
    const compile = (one: Pass) => send(() => drawer.compile(one, any));
    const inTurn = (work: () => void) => draw(() => drawer.run(work));
    // three.js asks a program for its log when it first draws with it, and the answer waits for all that the GPU has been
    // given. So each has that draw while it has nothing, with nothing to draw.
    const ready = async (...passes: Pass[]) => {
      await Promise.all(passes.map(compile));
      await inTurn(() => passes.forEach((one) => drawer.draw(one, one === depths ? pair : any)));
    };
    const makeMaps = async (...passes: Pass[]) => {
      await ready(...passes);
      // one at a time: between two of them the driver is given what it has room for
      for (const map of this.maps) if (map.passes[0] === passes[0]) await inTurn(() => this.makeMap(map, drawer, flush));
    };
    await Promise.all([
      makeMaps(light, gas),
      makeMaps(dust),
      ready(grain, stardust).then(() => inTurn(() => this.makePatterns(drawer, flush))),
      ready(depths),
      ready(places),
    ]);
    for (const target of [any, pair]) target.dispose();
    await inTurn(() => this.makeDeep(drawer));
  }

  /** What of it is not there yet. */
  make(draw: PassRenderer, flush: Flush): void {
    for (const map of this.maps) this.makeMap(map, draw, flush);
    this.makePatterns(draw, flush);
    this.makeDeep(draw);
  }

  private makePatterns(draw: PassRenderer, flush: Flush): void {
    const { makers, uniforms } = this;
    if (uniforms.tStardust.value) return;
    this.drawGrain(draw, flush);
    const format = { type: THREE.HalfFloatType, format: THREE.RedFormat } as const;
    const stardust = this.keep(new THREE.WebGLRenderTarget(STARDUST, STARDUST, { ...FLAT, ...format, ...MIPS, ...REPEATS }));
    draw.draw(makers.stardust, stardust);
    uniforms.tStardust.value = stardust.texture;
  }

  /** How far off all that is, and where its stars stand, for which both have to be known. */
  private makeDeep(draw: PassRenderer): void {
    const { makers, uniforms, size } = this;
    if (uniforms.tPlaces.value) return;
    const { width, height } = DEPTHS;
    const depths = this.keep(new THREE.WebGLRenderTarget(width, height, { ...PAIR, wrapS: THREE.RepeatWrapping }));
    draw.draw(makers.depths, depths);
    [uniforms.tWalls.value, uniforms.tShining.value] = depths.textures;

    const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    const rows = ceil((size.sparse + size.swarm) / PLACES_WIDE);
    const places = this.keep(new THREE.WebGLRenderTarget(PLACES_WIDE, rows, { ...FLAT, ...nearest, type: THREE.FloatType }));
    draw.draw(makers.places, places);
    uniforms.tPlaces.value = places.texture;
    this.dropMakers();
  }

  /** Tile by tile. */
  private makeMap({ holder, passes, isRound, folds }: SkyMap, draw: PassRenderer, flush: Flush): void {
    if (holder.value) return;
    const [width, height] = isRound ? this.size.round : this.size.core;
    const wrapS = isRound ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    const target = this.keep(new THREE.WebGLRenderTarget(width, height, { ...FLAT, ...MIPS, wrapS }));
    const [halfWidth, halfHeight] = isRound ? HALF_ROUND : HALF_CORE;
    this.half.value.set(halfWidth, halfHeight);
    this.folds.value = folds;
    const [across, down] = [ceil(width / TILE), ceil(height / TILE)];
    target.scissorTest = true;
    for (let n = 0; n < across * down; n++) {
      target.scissor.set((n % across) * TILE, floor(n / across) * TILE, TILE, TILE);
      for (const pass of passes) {
        target.texture.generateMipmaps = n === across * down - 1 && pass === passes[passes.length - 1];
        draw.draw(pass, target);
      }
      flush();
    }
    holder.value = target.texture;
  }

  private drawGrain(draw: PassRenderer, flush: Flush): void {
    const { grain } = this.size;
    const block = this.keep(
      new THREE.WebGL3DRenderTarget(grain, grain, grain, {
        ...FLAT,
        ...REPEATS,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      }),
    );
    block.texture.wrapR = THREE.RepeatWrapping;
    for (let z = 0; z < grain; z++) {
      this.slice.value = (z + 0.5) / grain;
      block.texture.generateMipmaps = z === grain - 1;
      draw.drawSlice(this.makers.grain, block, z);
    }
    flush();
    this.uniforms.tGrain.value = block.texture;
  }

  private keep<T extends { dispose(): void }>(thing: T): T {
    this.made.push(thing);
    return thing;
  }

  private dropMakers(): void {
    for (const { material } of Object.values(this.makers)) material.dispose();
  }

  dispose(): void {
    this.dropMakers();
    for (const thing of this.made) thing.dispose();
    this.made.length = 0;
  }
}
