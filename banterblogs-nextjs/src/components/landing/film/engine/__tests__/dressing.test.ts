import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { MachineId } from '../../machines';
import { MACHINES } from '../../machines';
import { Dressing, type DressingTools } from '../dressing';
import { FilmGone } from '../pace';
import { Temporary } from '../temporary';
import { dummy } from './runLoop';

// The order in which machines are handed over, and what each waits for.

const NOTHING = { parts: [], added: [] };
type Named = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/** A machine of one mesh, whose program is compiled when the test says so. */
function dress(ids: readonly MachineId[], isWanted = () => true) {
  /** what the stage was told to draw, and for the first time, in that order */
  const drawn: string[] = [];
  const unseen = new Set<unknown>();
  const programs = new Map<string, { compiled: () => void; refused: (error: unknown) => void }>();
  for (const id of ids) {
    vi.spyOn(MACHINES[id], 'rig').mockImplementation(() => {
      const rig = dummy(id);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name: id }));
      rig.root.add(mesh);
      return rig as never;
    });
  }
  const tools = {
    renderer: { properties: { get: () => ({}) }, initTexture: () => {} },
    stage: {
      rehearse: (_rig: unknown, slice: readonly unknown[]) => void drawn.push(`${slice.length} rehearsed`),
      isNew: (mesh: unknown) => unseen.has(mesh),
      drawFirst: ({ material }: Named) => {
        for (const mesh of unseen) if ((mesh as Named).material === material) unseen.delete(mesh);
        drawn.push(`first ${material.name}`);
      },
      compile: (mesh: Named) => {
        unseen.add(mesh);
        return new Promise<void>((compiled, refused) => void programs.set(mesh.material.name, { compiled, refused }));
      },
    },
    pace: { pause: () => Promise.resolve(), settlePrograms: () => Promise.resolve(), wanted: isWanted },
    queue: { send: (work: () => Promise<unknown>) => work() },
    crew: { get: () => Promise.resolve(NOTHING) },
    materials: { createSet: () => ({}) },
    temporary: new Temporary(),
    facts: { reports: [], measurements: 0 },
    counts: { reports: 0, measurements: 0 },
    high: true,
  } as unknown as DressingTools;
  const heard: string[] = [];
  const run = new Dressing(tools).run(ids, {
    onMachine: ({ id }) => void heard.push(id),
    onSkip: (id, error) => void heard.push(`${id} skipped: ${String(error)}`),
  });
  const compiling = (id: string) => vi.waitFor(() => expect(programs.has(id)).toBe(true));
  /** long enough for whatever is going to happen */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return { run, heard, drawn, programs, compiling, settle };
}

describe('a machine', () => {
  it('is handed over when it is compiled, and in the order of the film', async () => {
    const { run, heard, programs, compiling, settle } = dress(['echo', 'banterpacks']);
    await compiling('echo');
    // the next one is set compiling meanwhile
    await compiling('banterpacks');
    programs.get('banterpacks')?.compiled();
    await settle();
    expect(heard).toEqual([]);
    programs.get('echo')?.compiled();
    await run;
    expect(heard).toEqual(['echo', 'banterpacks']);
  });

  it('has the first draw with its program before it is shown', async () => {
    const { run, heard, drawn, programs, compiling } = dress(['echo']);
    await compiling('echo');
    programs.get('echo')?.compiled();
    await run;
    expect(drawn).toEqual(['first echo', '1 rehearsed']);
    expect(heard).toEqual(['echo']);
  });

  it('is left out if it cannot be compiled, and the others come', async () => {
    const { run, heard, programs, compiling } = dress(['echo', 'banterpacks']);
    await compiling('banterpacks');
    programs.get('echo')?.refused(new Error('no such program'));
    programs.get('banterpacks')?.compiled();
    await run;
    expect(heard).toEqual(['echo skipped: Error: no such program', 'banterpacks']);
  });

  it('is not skipped but dropped when the film is gone', async () => {
    let isWanted = true;
    const { run, heard, programs, compiling } = dress(['echo'], () => isWanted);
    await compiling('echo');
    isWanted = false;
    programs.get('echo')?.refused(new FilmGone());
    await expect(run).rejects.toBeInstanceOf(FilmGone);
    expect(heard).toEqual([]);
  });
});
