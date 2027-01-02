import { GRADE, type GradeName } from '../acts/scene';
import { track, type Key } from '../kit';
import type { HoleParams } from './hole/quality';
import { TIMELINE } from './timeline';

// The film's normal look, and how the acts change it as they go by.

/** What the picture looks like all through the film. */
export const LOOK = {
  bloom: 0.14,
  streak: 0.09,
  grain: 0.032,
  vignette: 0.4,
} satisfies Partial<HoleParams>;

/** An act that says nothing about a line of the grade holds it at its normal value from here to here (k). */
const HOLDS = [0.3, 0.7] as const;

function gradeTrack(name: GradeName): (u: number) => number {
  const keys = TIMELINE.flatMap(({ scene, at }): Key<number>[] => {
    const own = scene.grade?.[name];
    return own ? own.map(([k, value]) => [at(k), value]) : HOLDS.map((k) => [at(k), GRADE[name]]);
  });
  return track(keys);
}

const names = Object.keys(GRADE) as GradeName[];
const tracks = new Map(names.map((name) => [name, gradeTrack(name)]));

/** One line of the grade at u, joined from every act's keys. */
export function gradeAt(name: GradeName, u: number): number {
  const value = tracks.get(name);
  if (!value) throw new Error(`no line "${name}" in the grade`);
  return value(u);
}
