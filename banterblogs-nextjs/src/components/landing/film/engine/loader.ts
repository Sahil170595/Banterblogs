import type * as THREE from 'three';
import { countsOf, type FilmCounts, type FilmFacts } from '../facts';
import type { MachineId } from '../machines';
import { createMaterials, type FilmMaterials } from '../materials/createMaterials';
import { Crew } from './crew';
import { Dressing, type DressingEvents } from './dressing';
import type { SurfaceMapId } from './jobs';
import { FilmGone, type Pace } from './pace';
import type { ProgramQueue } from './programQueue';
import { compilePrograms } from './programs';
import type { Stage } from './stage';
import { Temporary, type Held } from './temporary';

// Streams the machines in, in the order of the film, while the hole is already
// on screen. Workers model them and work out their occlusion; the page only
// dresses them (dressing.ts). Every program that draws one is compiled before
// the first arrives, so nothing of theirs is compiled, made or uploaded while
// someone scrolls through a finished act. Only the sky about the core is still
// with the driver then (warmCore in galaxy/galaxy.ts).

/** Everyone needs this one, and it is the same on every tier, so it is made before the tier is known. */
const FIRST_JOB: SurfaceMapId = 'noise';
const PANELS = ['hull', 'dark', 'page'] as const satisfies readonly SurfaceMapId[];
/** The archive takes a worker longest, so it is begun early, in this place; it is still dressed last. */
const ARCHIVE_BEGINS_AT = 5;

export interface LoaderEvents extends DressingEvents {
  onMaterials(materials: FilmMaterials): void;
  /** a step of the loading is done */
  mark(step: string): void;
}

export interface LoaderTools {
  renderer: THREE.WebGLRenderer;
  stage: Stage;
  pace: Pace;
  queue: ProgramQueue;
  high: boolean;
}

/** The order in which the machines are modelled, from the order in which the film shows them. */
export function modellingOrder(machines: readonly MachineId[]): MachineId[] {
  const order: MachineId[] = machines.filter((id) => id !== 'archive');
  order.splice(ARCHIVE_BEGINS_AT, 0, 'archive');
  return order;
}

export class Loader {
  private readonly counts: FilmCounts;
  private readonly crew: Crew;
  private readonly temporary = new Temporary();
  private materials: FilmMaterials | null = null;

  /** machines: in the order in which the film shows them */
  constructor(
    private readonly machines: readonly MachineId[],
    private readonly facts: FilmFacts,
  ) {
    this.counts = countsOf(facts);
    this.crew = new Crew(this.counts);
    this.crew.begin([FIRST_JOB]);
  }

  /** The tier is known: the rest of the work is handed out. */
  begin(high: boolean): void {
    this.crew.finish([...PANELS, ...modellingOrder(this.machines)], high ? 1 : 0.5);
  }

  /** Compiles the machines' programs, beside the hole's own. */
  prepare({ stage, queue, high }: LoaderTools): Promise<Held> {
    const { counts, temporary } = this;
    const programs = compilePrograms({ stage, lite: !high, counts, temporary, queue });
    // run() is given it and hears of a failure; until then it is not an unhandled one
    programs.catch(() => {});
    return programs;
  }

  /** Resolves when every machine is in or given up on. The hole must be compiled, and its loop must run. */
  async run(tools: LoaderTools, programs: Promise<Held>, events: LoaderEvents): Promise<void> {
    const { stage, pace } = tools;
    const { crew, temporary, facts, counts } = this;
    const standIns = await whileWanted(pace, programs);
    await pace.settlePrograms();
    events.mark('programs');
    await stage.takeReflections(pace, temporary);
    events.mark('reflections');
    const materials = await this.makeMaterials(tools);
    events.onMaterials(materials);
    await uploadSurfaces(tools, materials);
    await new Dressing({ ...tools, crew, materials, temporary, facts, counts }).run(this.machines, {
      onSkip: events.onSkip,
      onMachine: (arrival) => {
        events.mark(arrival.id);
        events.onMachine(arrival);
      },
    });
    standIns.free();
    crew.dispose();
  }

  dispose(): void {
    this.crew.dispose();
    this.temporary.dispose();
    this.materials?.dispose();
  }

  private async makeMaterials({ stage, pace, high }: LoaderTools): Promise<FilmMaterials> {
    const { crew } = this;
    const maps = Promise.all([crew.get('noise'), crew.get('hull'), crew.get('dark'), crew.get('page')]);
    const [noise, hull, dark, page] = await whileWanted(pace, maps);
    this.materials = createMaterials({
      maps: { noise, hull, dark, page },
      lite: !high,
      environment: stage.environment,
    });
    return this.materials;
  }
}

async function whileWanted<T>(pace: Pace, work: Promise<T>): Promise<T> {
  const done = await work;
  if (!pace.wanted()) throw new FilmGone();
  return done;
}

/** One map a frame: they are large. */
async function uploadSurfaces({ renderer, pace }: LoaderTools, materials: FilmMaterials): Promise<void> {
  await pace.pause();
  const { kNoise, kSlope } = materials.shared;
  const set = materials.createSet();
  const panels = PANELS.flatMap((key) => {
    const { kRelief, kWin } = set.surface(key).dials;
    return [kRelief?.value, kWin?.value];
  });
  for (const texture of [kNoise.value, kSlope.value, ...panels]) {
    if (!texture) continue;
    renderer.initTexture(texture);
    await pace.pause();
  }
}
