import type * as THREE from 'three';
import type { FilmCounts, FilmFacts } from '../facts';
import { isInstanced, isMesh, unpackParts, type Rig } from '../kit';
import { MACHINES, type MachineId } from '../machines';
import type { ArchiveRig } from '../machines/archive';
import type { FilmMaterials } from '../materials/createMaterials';
import { drawLettering } from '../materials/lettering';
import { addedKit } from './addedKit';
import type { Crew } from './crew';
import { FilmGone, SLICE_MS, type Pace } from './pace';
import type { ProgramQueue } from './programQueue';
import { compileMeshes } from './programs';
import type { Stage } from './stage';
import type { Held, Temporary } from './temporary';

// Turns what a worker sent into a machine that can be shown: it is stood up,
// what only it needs is compiled, and every piece is drawn once out of sight, a
// few to a frame. A machine may bring surfaces of its own: while one waits for
// its programs, those behind it are stood up and set compiling too, and all are
// still handed over in the order of the film.

/** What a slice may hand to the GPU, which copies it on the thread that also draws the page. */
const SLICE = { high: { bytes: 7.5e5, pieces: 6 }, low: { bytes: 3e5, pieces: 3 } };

/** A machine as it is handed over: the archive can do more than the others. */
export type Arrival = { id: Exclude<MachineId, 'archive'>; rig: Rig } | { id: 'archive'; rig: ArchiveRig };

export interface DressingEvents {
  onMachine(arrival: Arrival): void;
  /** this one could not be made; the film goes on without it */
  onSkip(id: MachineId, error: unknown): void;
}

export interface DressingTools {
  renderer: THREE.WebGLRenderer;
  stage: Stage;
  pace: Pace;
  queue: ProgramQueue;
  crew: Crew;
  materials: FilmMaterials;
  temporary: Temporary;
  facts: FilmFacts;
  counts: FilmCounts;
  high: boolean;
}

/** A machine that stands out of sight. */
interface Standing {
  arrival: Arrival;
  /** meshes that were not drawn yet */
  pieces: THREE.Mesh[];
  /** frees it, until the film owns it */
  held: Held;
  isCompiled: boolean;
  /** why it could not be compiled */
  failure?: unknown;
}
type Outcome = Standing | { error: unknown };

export class Dressing {
  private readonly arrived = new Set<MachineId>();
  private readonly outcomes = new Map<MachineId, Outcome>();
  private wake: (() => void) | null = null;

  constructor(private readonly tools: DressingTools) {}

  /** Resolves when every machine is handed over or given up on. */
  async run(machines: readonly MachineId[], { onMachine, onSkip }: DressingEvents): Promise<void> {
    const { crew, pace } = this.tools;
    for (const id of machines) {
      const arrive = () => {
        this.arrived.add(id);
        this.ring();
      };
      // a failure is heard when the machine is stood up
      crew.get(id).then(arrive, arrive);
    }
    for (const id of machines) {
      try {
        const standing = await this.ready(id, machines);
        await this.rehearse(standing);
        await pace.pause();
        standing.held.release();
        onMachine(standing.arrival);
        await pace.pause();
      } catch (error) {
        if (error instanceof FilmGone || !pace.wanted()) throw new FilmGone();
        onSkip(id, error);
      }
    }
  }

  private ring(): void {
    this.wake?.();
    this.wake = null;
  }

  /** Resolves when another machine has arrived or is compiled. */
  private async news(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.wake = resolve;
    });
    if (!this.tools.pace.wanted()) throw new FilmGone();
  }

  /** Resolves when this machine is compiled. Meanwhile whatever arrives is stood up. */
  private async ready(id: MachineId, machines: readonly MachineId[]): Promise<Standing> {
    for (;;) {
      const outcome = this.outcomes.get(id);
      if (outcome && 'error' in outcome) throw outcome.error;
      if (outcome?.failure !== undefined) throw outcome.failure;
      if (outcome?.isCompiled) return outcome;
      const next = machines.find((other) => this.arrived.has(other) && !this.outcomes.has(other));
      if (next) this.outcomes.set(next, await this.attempt(next));
      else await this.news();
    }
  }

  private async attempt(id: MachineId): Promise<Outcome> {
    try {
      return await this.standUp(id);
    } catch (error) {
      if (error instanceof FilmGone) throw error;
      return { error };
    }
  }

  private async standUp(id: MachineId): Promise<Standing> {
    const { renderer, stage, pace, queue, crew, materials, temporary, facts, counts, high } = this.tools;
    const output = await crew.get(id);
    const letters = id === 'archive' ? await drawLettering(facts.reports, high ? 1 : 0.5, pace.pause) : null;
    await pace.pause();
    if (letters) {
      renderer.initTexture(letters);
      await pace.pause();
    }
    const parts = unpackParts(output.parts);
    const extras = { counts, letters };
    const arrival: Arrival =
      id === 'archive'
        ? { id, rig: MACHINES.archive.rig(parts, materials.createSet(), extras) }
        : { id, rig: MACHINES[id].rig(parts, materials.createSet(), extras) };
    const { rig } = arrival;
    const pieces: THREE.Mesh<THREE.BufferGeometry>[] = [];
    rig.root.traverse((object) => {
      if (isMesh(object)) pieces.push(object);
    });
    const held = temporary.hold(() => {
      for (const piece of pieces) {
        piece.geometry.dispose();
        if (isInstanced(piece)) piece.dispose();
      }
    });
    addedKit(rig.root, parts).forEach((kit, i) => kit.set(output.added[i]));
    if (rig.rest !== undefined) rig.update(rig.rest, 0);
    await pace.pause();
    const standing: Standing = { arrival, pieces, held, isCompiled: false };
    void compileMeshes(pieces, stage, queue)
      .then(
        () => void (standing.isCompiled = true),
        (error: unknown) => void (standing.failure = error),
      )
      .then(() => this.ring());
    await pace.pause();
    return standing;
  }

  private async rehearse({ arrival, pieces }: Standing): Promise<void> {
    const { stage, pace, high } = this.tools;
    const most = high ? SLICE.high : SLICE.low;
    const weigh = weigher();
    await pace.settlePrograms();
    await pace.pause();
    let began = performance.now();
    let sent = 0;
    while (pieces.length) {
      const { slice, bytes } = this.nextSlice(pieces, most, weigh);
      stage.rehearse(arrival.rig, slice, arrival.id === 'archive');
      sent += bytes;
      if (performance.now() - began <= SLICE_MS && sent < most.bytes) continue;
      await pace.pause();
      began = performance.now();
      sent = 0;
    }
  }

  /** The driver finishes a program at its first draw, so one new one is enough for a slice. */
  private nextSlice(
    pieces: THREE.Mesh[],
    most: { bytes: number; pieces: number },
    weigh: (mesh: THREE.Mesh) => number,
  ) {
    const { stage } = this.tools;
    const slice: THREE.Mesh[] = [];
    let bytes = 0;
    const take = () => {
      const piece = pieces.pop();
      if (!piece) return;
      slice.push(piece);
      bytes += weigh(piece);
    };
    const first = pieces[pieces.length - 1];
    take();
    if (stage.isNew(first)) {
      stage.drawFirst(first);
      bytes += most.bytes;
    }
    while (pieces.length && bytes < most.bytes && slice.length < most.pieces) {
      if (stage.isNew(pieces[pieces.length - 1])) break;
      take();
    }
    return { slice, bytes };
  }
}

/** Bytes a mesh brings to the GPU. A geometry counts once. */
function weigher(): (mesh: THREE.Mesh) => number {
  const seen = new Set<THREE.BufferGeometry>();
  return ({ geometry }) => {
    if (seen.has(geometry)) return 0;
    seen.add(geometry);
    const arrays = [geometry.index, ...Object.values(geometry.attributes)].flatMap(
      (attribute) => attribute?.array ?? [],
    );
    return arrays.reduce((sum, { byteLength }) => sum + byteLength, 0);
  };
}
