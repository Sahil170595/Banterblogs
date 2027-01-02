import { CORE_ID, type NodeId } from '@/lib/ecosystem';

// The roll call's story over an upright still. A phone has no film to ask where
// a machine is, so the places of the names are kept here: the film's own, for
// the picture that the still is of. film/__tests__/rollCallStill.test.ts works
// them out again, and fails when the machines have moved on.

/** What the still is a picture of, in CSS px (WINDOWS.portrait in scripts/film/windows.mjs). */
export const STILL_WINDOW = { width: 390, height: 788 } as const;

/** How a name stands to its place: to the right of it, over or under it at the margin of the page, or round it. */
export type NameSide = 'beside' | 'over' | 'under' | 'round';

export interface StillName {
  id: NodeId;
  /** across and down the still, 0 to 1: where the line to the name leaves the machine in the film */
  x: number;
  y: number;
  side: NameSide;
}

/** The core and those who take part in the story. The others are small there, and have their names in the list under the words. */
export const STILL_NAMES: readonly StillName[] = [
  { id: 'jarvis-console', x: 0.258, y: 0.118, side: 'beside' },
  { id: 'chimeradroid', x: 0.115, y: 0.296, side: 'over' },
  { id: 'echo', x: 0.158, y: 0.535, side: 'under' },
  { id: 'banterpacks', x: 0.7, y: 0.514, side: 'beside' },
  { id: CORE_ID, x: 0.5, y: 0.24, side: 'round' },
];

/** The words begin under all of it: so far down, in widths of the still. */
export const STORY_ENDS = 1.28;

export const isNamedInStill = (id: NodeId): boolean => STILL_NAMES.some((name) => name.id === id);
