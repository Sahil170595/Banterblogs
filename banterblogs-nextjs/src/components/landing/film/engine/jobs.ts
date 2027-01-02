import type { TypedArray } from 'three';
import type { FilmCounts } from '../facts';
import type { Detail } from '../kit/detail';
import type { NoiseMaps } from '../kit/noise';
import type { PackedPart } from '../kit/packed';
import type { PageMap, PanelMap } from '../kit/panels';
import type { MachineId } from '../machines';

// What the page and its workers say to each other.

/** The surface maps are jobs of their own: in one piece they held up every machine. */
export interface SurfaceMapOutputs {
  noise: NoiseMaps;
  hull: PanelMap;
  dark: PanelMap;
  page: PageMap;
}
export type SurfaceMapId = keyof SurfaceMapOutputs;

export interface MachineOutput {
  parts: PackedPart[];
  /** the kit's data, occlusion included, of the meshes a rig makes itself, in the order they stand in it */
  added: TypedArray[];
}

/** What each job hands back, by the job's id. */
export type JobOutputs = SurfaceMapOutputs & Record<MachineId, MachineOutput>;
export type JobId = keyof JobOutputs;

export interface Job {
  id: JobId;
  /** of the machines, and with it the size of the maps */
  detail: Detail;
  /** what some machines are as large as */
  counts: FilmCounts;
}

export interface JobFailure {
  id: JobId;
  /** message and stack: an Error does not survive the way in every browser */
  error: string;
}
export type JobResult =
  | { [Id in SurfaceMapId]: { id: Id; output: SurfaceMapOutputs[Id] } }[SurfaceMapId]
  | { id: MachineId; output: MachineOutput }
  | JobFailure;

/** An answer, and the memory in it that is handed over instead of being copied. */
export interface JobAnswer {
  result: JobResult;
  transfer: ArrayBuffer[];
}
