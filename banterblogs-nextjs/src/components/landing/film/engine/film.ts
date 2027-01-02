import * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import type { ActId } from '../../acts';
import type { MachineId } from '../machines';
import type { FilmBox, FilmLay, FilmPoint, FilmTier } from '../types';
import type { EngineFilm, EngineOptions, FilmDebug, FilmStats } from './api';
import { shareCores } from './cores';
import { gpuIdle, gpuName, isIntegrated } from './gpu';
import { Hole } from './hole/hole';
import { keepLedger } from './ledger';
import { Life } from './life';
import { LINE_UP } from './lineUp';
import { Loader, type LoaderTools } from './loader';
import { LOOK } from './look';
import { Loop } from './loop';
import { layOverStill } from './overStill';
import { Pace } from './pace';
import { ProgramQueue } from './programQueue';
import { readyThrough, readyWith, waitsAt } from './readiness';
import { Resolution } from './resolution';
import { Stage } from './stage';
import { TIMELINE } from './timeline';

// The film from its start to its end: the hole is compiled and drawn, and then
// the machines come in one by one while it runs. It can be ended at any moment,
// by its owner, by the browser taking the graphics context, or by a failure.

/** ms between two looks at a GPU that is still starting */
const BOOT_POLL = 3;
/** ms after the last machine and the last program are in before the frame times mean anything */
const SETTLES = 400;
/** seconds of ambient time in a picture that is drawn to be looked at by itself */
const PROBE_TIME = 12;

const isSystem = (id: ActId): id is SystemId => (LINE_UP as readonly ActId[]).includes(id);

/** Everything that is modelled, in the order in which the film shows it. */
const MACHINE_ORDER: readonly MachineId[] = [
  ...TIMELINE.filter(({ scene }) => scene.machine)
    .map(({ id }) => id)
    .filter(isSystem),
  'this-site',
  'archive',
];

/** Notes how long after the start each step of the loading was done. */
class Marks {
  readonly made: Record<string, number> = {};
  private readonly began = performance.now();
  readonly mark = (step: string): void => {
    this.made[step] = Math.round(performance.now() - this.began);
  };
}

/** What the film consists of once the GPU has answered. */
interface Works {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  gpu: string;
  tier: FilmTier;
  renderer: THREE.WebGLRenderer;
  hole: Hole;
  stage: Stage;
  pace: Pace;
  queue: ProgramQueue;
  resolution: Resolution;
}

const LOST = 'the browser took the graphics context';
/** Everything asked of a lost context comes to nothing, much of it without an error. */
function checkContext(gl: WebGL2RenderingContext): void {
  if (gl.isContextLost()) throw new Error(LOST);
}

/** Asks for the graphics context and waits until it answers. The owner has woken the GPU (wake.ts). */
async function openContext(canvas: HTMLCanvasElement, life: Life): Promise<WebGL2RenderingContext> {
  // this code itself has only just been evaluated
  await life.breathe();
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: false,
    stencil: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('no WebGL 2 context for the film');
  const ledger = keepLedger(gl);
  life.hold(() => ledger.close());
  await gpuIdle(gl, { poll: BOOT_POLL, wanted: life.goesOn });
  life.check();
  checkContext(gl);
  return gl;
}

/** Makes what the film draws with. The page gets a turn between two long steps. */
async function boot(options: EngineOptions, gl: WebGL2RenderingContext, life: Life): Promise<Works> {
  const { canvas, dpr } = options;
  const gpu = gpuName(gl);
  const tier = options.tier ?? (isIntegrated(gpu) ? 'low' : 'high');
  const high = tier === 'high';
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  life.hold(() => {
    renderer.renderLists.dispose();
    renderer.resetState();
    renderer.dispose();
  });
  await life.breathe();
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  const hole = new Hole(renderer, tier);
  life.hold(() => hole.dispose());
  await life.breathe();
  Object.assign(hole.params, LOOK);
  const stage = new Stage(renderer, high);
  life.hold(() => stage.dispose());
  await life.breathe();
  const pace = new Pace(gl, renderer, life.signal);
  const queue = new ProgramQueue(gl, shareCores().programs, pace);
  const resolution = new Resolution({ tier, density: dpr });
  return { canvas, gl, gpu, tier, renderer, hole, stage, pace, queue, resolution };
}

class RunningFilm implements EngineFilm {
  readonly debug: FilmDebug;
  private readonly loop: Loop;
  /** machines that are in, or given up on, and Chimera's act once its sky can be drawn */
  private readonly settled = new Set<ActId | MachineId>();
  private readonly isReady = readyWith(this.settled);
  /** the owner has the film, so it may be told things */
  private isHanded = false;
  /** the hole is drawn */
  private isLive = false;
  /** the width the page's media queries go by, once the page has said it */
  private queried?: number;

  constructor(
    private readonly options: EngineOptions,
    private readonly life: Life,
    private readonly works: Works,
    private readonly loader: Loader,
    private readonly marks: Marks,
  ) {
    const { gl, renderer, hole, stage, pace, resolution, tier } = works;
    this.loop = new Loop({
      renderer,
      hole,
      stage,
      pace,
      resolution,
      high: tier === 'high',
      still: options.still ?? false,
      startsLit: options.startsLit ?? false,
      time: options.time,
      limit: () => waitsAt(this.isReady),
      onFrame: (frame) => {
        if (this.isHanded) options.onFrame(frame);
      },
      onError: (error) => this.fail('a frame could not be drawn', error),
    });
    life.hold(() => this.loop.stop());
    this.debug = {
      renderer,
      camera: this.loop.picture.camera,
      probe: (u, time = PROBE_TIME, velocity = 0, skyTime = time, round) => {
        this.loop.probe(u, time, velocity, skyTime, round);
        return this.stats.render;
      },
      flush: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)),
      solid: () => stage.main,
    };
  }

  /* ---- starting */

  private get tools(): LoaderTools {
    const { renderer, stage, pace, queue, tier } = this.works;
    return { renderer, stage, pace, queue, high: tier === 'high' };
  }

  /** Resolves when the hole is on the canvas. The rest is loaded from then on. */
  async start(): Promise<void> {
    const { life, loader, loop, tools, marks } = this;
    const { canvas, gl, hole, stage, pace, queue } = this.works;
    const { isEnough } = shareCores();
    if (isEnough) loader.begin(tools.high);
    loop.resize(canvas.clientWidth, canvas.clientHeight);
    const compiled = hole.warm(queue);
    // it takes the driver longer than any other that is waited for, so it goes there next
    const away = hole.warmAway(queue);
    const machines = loader.prepare(tools);
    const reflected = stage.warmReflections(queue);
    const core = hole.warmCore(queue, pace.settlePrograms);
    // no machine comes in before all of this is there, and the lens does not leave before one has (readiness.ts)
    const programs = Promise.all([machines, away, reflected]).then(([held]) => held);
    // load() is given them and hears of a failure; until then it is not an unhandled one
    for (const work of [programs, core]) work.catch(() => {});
    // a context that is lost meanwhile is the reason why nothing is compiled any more
    await compiled.finally(() => checkContext(gl));
    life.check();
    pace.askPrograms();
    life.check();
    marks.mark('compiled');
    // where there are too few cores for both, the hole goes first: everything waits for it
    if (!isEnough) loader.begin(tools.high);
    this.isLive = true;
    loop.start();
    await pace.pause();
    marks.mark('hole');
    this.isHanded = true;
    void this.load(programs, core);
  }

  private async load(programs: ReturnType<Loader['prepare']>, core: Promise<void>): Promise<void> {
    const { life, loader, loop, tools, marks } = this;
    try {
      // the owner has the film after this
      await life.breathe();
      this.tellReady();
      const dives = core.then(() => {
        marks.mark('core');
        this.settled.add('chimera');
        this.tellReady();
      });
      const machines = loader.run(tools, programs, {
        mark: marks.mark,
        onMaterials: (materials) => {
          loop.picture.materials = materials;
        },
        onMachine: (arrival) => {
          this.settled.add(arrival.id);
          loop.addMachine(arrival);
          this.tellReady();
        },
        onSkip: (id, error) => {
          // one that cannot be made costs its own act its subject, not the reader the rest of the film
          console.error(`[landing film] going on without ${id}`, error);
          this.settled.add(id);
          this.tellReady();
        },
      });
      await Promise.all([machines, dives]);
      marks.mark('all');
      this.works.resolution.startJudging(performance.now() + SETTLES);
    } catch (error) {
      // a lost context has its own event, and an ended film has nobody to tell
      if (life.goesOn() && !this.works.gl.isContextLost()) this.fail('the film could not be loaded', error);
    }
  }

  /** Stops for good. Before the owner has the film this ends it; after that the owner does. */
  fail(message: string, error?: unknown): void {
    if (!this.life.goesOn()) return;
    if (!this.isHanded) {
      this.life.end(error ?? new Error(message));
      return;
    }
    console.error(`[landing film] ${message}`, ...(error === undefined ? [] : [error]));
    this.isLive = false;
    this.loop.stop();
    this.options.onContextLost();
  }

  /* ---- how far it is ready */

  readyThrough(): number {
    return this.isLive ? readyThrough(this.isReady) : 0;
  }

  private tellReady(): void {
    this.options.onReady({ through: this.readyThrough() });
  }

  /* ---- what the page asks for */

  setTarget(u: number): void {
    this.loop.setTarget(u);
  }
  jump(u: number): void {
    this.loop.jump(u);
  }
  setPaused(isPaused: boolean): void {
    this.loop.setPaused(isPaused);
  }
  setPointer(x: number, y: number): void {
    this.loop.pointer.x = x;
    this.loop.pointer.y = y;
  }
  pointAt(point: FilmPoint | null): void {
    this.loop.plates.point = point;
  }
  flyAt(plate: number | null): void {
    this.loop.plates.flyAt(plate);
  }
  light(id: SystemId | null): void {
    this.loop.light(id);
  }
  overStill(u: number, still: FilmBox): FilmLay | null {
    const { clientWidth: width, clientHeight: height } = this.works.canvas;
    return layOverStill(u, { width, height, queried: this.queried }, still);
  }
  resize(width: number, height: number, density?: number, queried?: number): void {
    this.queried = queried;
    if (this.life.goesOn()) this.loop.resize(width, height, density, queried);
  }
  pause(): void {
    this.loop.stop();
  }
  resume(): void {
    if (this.isLive && this.life.goesOn()) this.loop.start();
  }
  dispose(): void {
    this.life.end();
  }

  get stats(): FilmStats {
    const { gpu, tier, renderer, hole, resolution } = this.works;
    const { frames, stood, drawnAt } = this.loop;
    const { memory, programs, render } = renderer.info;
    return {
      gpu,
      tier,
      marks: { ...this.marks.made },
      frames,
      stood,
      u: drawnAt,
      dpr: resolution.density,
      glow: hole.params.glow,
      programs: programs?.length ?? 0,
      memory: { geometries: memory.geometries, textures: memory.textures },
      render: { calls: render.calls, triangles: render.triangles },
    };
  }
}

async function build(options: EngineOptions, life: Life): Promise<EngineFilm> {
  const marks = new Marks();
  // its workers load their modules while the page is still busy with other things
  const loader = new Loader(MACHINE_ORDER, options.facts);
  life.signal.addEventListener('abort', () => loader.dispose(), { once: true });
  let onLost = () => life.end(new Error(LOST));
  const listener = (event: Event) => {
    // without this the browser never gives the context back
    event.preventDefault();
    onLost();
  };
  const { canvas } = options;
  canvas.addEventListener('webglcontextlost', listener);
  life.hold(() => canvas.removeEventListener('webglcontextlost', listener));
  const gl = await openContext(canvas, life);
  const works = await boot(options, gl, life);
  marks.mark('context');
  const film = new RunningFilm(options, life, works, loader, marks);
  onLost = () => film.fail(LOST);
  // three.js only writes it to the console and goes on, with nothing on the canvas where the program draws
  works.renderer.debug.onShaderError = (context, program, ...shaders) => {
    if (context.isContextLost()) return;
    const said = [context.getProgramInfoLog(program), ...shaders.map((shader) => context.getShaderInfoLog(shader))];
    film.fail(`the driver refused a program: ${said.filter(Boolean).join(' ')}`);
  };
  await film.start();
  return film;
}

/**
 * Resolves with the film when the hole is drawn. Rejects if it cannot be made, or is no longer wanted before that; then
 * nothing of it is left.
 */
export async function startFilm(options: EngineOptions): Promise<EngineFilm> {
  options.signal?.throwIfAborted();
  // plates and screens are lettered on one: without it whole acts would lose their subject, and the stills have it
  if (typeof OffscreenCanvas === 'undefined') throw new Error('no OffscreenCanvas for the film');
  const life = new Life(options.signal);
  try {
    return await Promise.race([build(options, life), life.over]);
  } catch (error) {
    life.end(error);
    throw error;
  }
}
