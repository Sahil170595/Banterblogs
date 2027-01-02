import type { SystemId } from '@/lib/ecosystem';

// The landing's twelve acts, measured in u: one screen of scroll, or more where
// the film goes slower (pace.ts). The page and the film both read this list, so
// it is pure data: names and copy are in actCopy.ts, which only the server loads.

export type ActId = 'open' | 'chimera' | 'gateway' | SystemId;
/** where the caption stands over the picture; 'core' is centred in the hole's shadow */
export type CaptionSide = 'left' | 'right' | 'core' | 'wide';

export interface Act {
  id: ActId;
  /** where the act starts and ends, in u, as every number here */
  from: number;
  to: number;
  /** the caption stands fully shown from the first to the second */
  caption: readonly [number, number];
  captionSide: CaptionSide;
  /** where a jump to this act lands: its composed frame */
  rest: number;
  /** the repository this act is about */
  system?: SystemId;
}

export const FILM_LENGTH = 13.6;

/** a caption fades over this many screens before and after it stands */
export const CAPTION_FADE = 0.1;
/** it rises into place, and leaves upward, by this many screens */
export const CAPTION_RISE = 0.05;
/** one still dissolves into the next this far either side of their boundary */
export const STILL_DISSOLVE = 0.12;

export const ACTS: readonly Act[] = [
  { id: 'open', from: 0, to: 0.9, caption: [0, 0.36], captionSide: 'left', rest: 0 },
  { id: 'banterpacks', from: 0.9, to: 2.1, caption: [1.02, 1.56], captionSide: 'left', rest: 1.4, system: 'banterpacks' },
  { id: 'banterhearts', from: 2.1, to: 3.1, caption: [2.31, 2.86], captionSide: 'right', rest: 2.6, system: 'banterhearts' },
  { id: 'chimera-multi-agent', from: 3.1, to: 4.1, caption: [3.46, 3.9], captionSide: 'left', rest: 3.72, system: 'chimera-multi-agent' },
  { id: 'jarvis-console', from: 4.1, to: 5.15, caption: [4.42, 4.96], captionSide: 'left', rest: 4.7, system: 'jarvis-console' },
  { id: 'chimeraforge', from: 5.15, to: 6.2, caption: [5.4, 5.93], captionSide: 'left', rest: 5.52, system: 'chimeraforge' },
  { id: 'echo', from: 6.2, to: 7.05, caption: [6.37, 6.84], captionSide: 'right', rest: 6.65, system: 'echo' },
  { id: 'chimeradroid', from: 7.05, to: 7.95, caption: [7.27, 7.64], captionSide: 'left', rest: 7.56, system: 'chimeradroid' },
  { id: 'project-wyvern', from: 7.95, to: 8.95, caption: [8.22, 8.68], captionSide: 'left', rest: 8.52, system: 'project-wyvern' },
  { id: 'chimera', from: 8.95, to: 10.1, caption: [9.8, 9.98], captionSide: 'core', rest: 9.8 },
  { id: 'gateway', from: 10.1, to: 11.7, caption: [10.73, 11.2], captionSide: 'wide', rest: 11.1 },
  { id: 'this-site', from: 11.7, to: FILM_LENGTH, caption: [13.18, FILM_LENGTH], captionSide: 'wide', rest: FILM_LENGTH, system: 'this-site' },
];

const ACT_INDEX = new Map(ACTS.map((act) => [act.id, act]));

export function actById(id: ActId): Act {
  const act = ACT_INDEX.get(id);
  if (!act) throw new Error(`[landing] unknown act: ${String(id)}`);
  return act;
}
