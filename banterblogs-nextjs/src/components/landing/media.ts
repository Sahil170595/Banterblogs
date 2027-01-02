import type { ActId } from './acts';
import manifest from './media.manifest.json';

// The rendered stills and clips of each act. The manifest is written by the
// render, never by hand. Server components only: a client component takes
// what it needs as props, and types from here.

export type Orientation = 'portrait' | 'landscape';
export type StillFormat = 'avif' | 'webp';

export interface StillFile {
  src: string;
  width: number;
  height: number;
  bytes: number;
}

export type Still = Record<StillFormat, StillFile[]>;

export interface ClipSource {
  src: string;
  type: string;
  width: number;
  height: number;
  bytes: number;
}

export interface Clip {
  /** of its largest files, and the same as of the still */
  width: number;
  height: number;
  fps: number;
  frames: number;
  /** best first; the player may promote one the device decodes in hardware */
  sources: ClipSource[];
}

/** a clip per orientation that has one; its first frame is the still's own frame */
export type ActClips = Partial<Record<Orientation, Clip>>;

interface ActMedia {
  /** where in the film its stills were taken, in u */
  rest: number;
  stills: Record<Orientation, Still>;
  clip: ActClips | null;
}

const ACT_MEDIA = manifest.acts as Record<ActId, ActMedia>;

export const stillsOf = (act: ActId): Record<Orientation, Still> => ACT_MEDIA[act].stills;
export const clipsOf = (act: ActId): ActClips | null => ACT_MEDIA[act].clip;
