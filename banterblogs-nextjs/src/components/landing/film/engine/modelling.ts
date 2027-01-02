import { FAR_CELLS, packAssemblies, setDetail, unpackParts, type Detail } from '../kit';
import { withFarIndex } from '../kit/farIndex';
import { makeNoise } from '../kit/noise';
import { makePageMap, makePanelMap } from '../kit/panels';
import { MACHINES, type MachineId } from '../machines';
import { standInMaterials } from '../materials/standIns';
import { addedKit } from './addedKit';
import type { Job, JobAnswer, JobResult, MachineOutput } from './jobs';
import { bakeOcclusion, type OcclusionOptions } from './occlusion';

// The work of one job, without a page or a GPU: a machine modelled, packed and
// shaded, or one of the surface maps. It runs in modelling.worker.ts.

const OCCLUSION: Record<Detail, OcclusionOptions> = {
  1: { directions: 56, size: 1024, power: 1.15 },
  0.5: { directions: 32, size: 512, power: 1.15 },
};

/** Panels of a hull: the light metal, and the dark one with fewer windows. */
const HULL = { seed: 7, size: 2.4, min: 0.24, windows: 0.34, lit: 0.42 };
const DARK = { seed: 23, size: 2.4, min: 0.19, windows: 0.3, lit: 0.34 };
const PANEL_PIXELS: Record<Detail, number> = { 1: 1536, 0.5: 1024 };
/** The engraving of one plate, in units, and pixels along its longer side. */
const PAGE = { width: 1.44, height: 0.82 };
const PAGE_PIXELS: Record<Detail, number> = { 1: 1024, 0.5: 512 };

/** What the page may take over instead of copying: every buffer that is not shared with something else. */
const buffersOf = (...arrays: ArrayBufferView[]): ArrayBuffer[] =>
  arrays.map(({ buffer }) => buffer).filter((buffer) => buffer instanceof ArrayBuffer);

/**
 * Models a machine, then stands it up exactly as the page will, in the pose its occlusion is meant for. The parts share
 * their arrays with what is sent, so the occlusion lands in them.
 */
function modelMachine(id: MachineId, { detail, counts }: Job): JobAnswer {
  setDetail(detail);
  const packed = packAssemblies(MACHINES[id].build({ detail, counts }));
  const parts = unpackParts(packed);
  const rig = MACHINES[id].rig(parts, standInMaterials(), { counts, letters: null });
  if (rig.rest !== undefined) rig.update(rig.rest, 0);
  bakeOcclusion(rig.root, OCCLUSION[detail]);
  const output: MachineOutput = { parts: packed, added: addedKit(rig.root, parts) };
  // the archive fills the picture whenever it is there
  if (id !== 'archive') {
    const cell = (2 * rig.bounds) / FAR_CELLS;
    for (const part of packed) {
      part.full = part.index.length;
      part.index = withFarIndex(part.position, part.normal, part.index, cell);
    }
  }
  const transfer = packed.flatMap(({ position, normal, uv, kit, index }) =>
    buffersOf(position, normal, uv, kit, index),
  );
  return { result: { id, output }, transfer };
}

export function runJob(job: Job): JobAnswer {
  const { id, detail } = job;
  const answer = (result: JobResult, ...arrays: ArrayBufferView[]): JobAnswer => ({
    result,
    transfer: buffersOf(...arrays),
  });
  switch (id) {
    case 'noise': {
      const output = makeNoise();
      return answer({ id, output }, output.noise, output.slope);
    }
    case 'hull': {
      const output = makePanelMap({ ...HULL, res: PANEL_PIXELS[detail] });
      return answer({ id, output }, output.relief, output.windows);
    }
    case 'dark': {
      const output = makePanelMap({ ...DARK, res: PANEL_PIXELS[detail] });
      return answer({ id, output }, output.relief, output.windows);
    }
    case 'page': {
      const output = makePageMap({ ...PAGE, res: PAGE_PIXELS[detail] });
      return answer({ id, output }, output.relief);
    }
    default:
      return modelMachine(id, job);
  }
}
