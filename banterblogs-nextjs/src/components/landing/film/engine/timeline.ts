import { ACTS, FILM_LENGTH, type Act, type ActId } from '../../acts';
import { SCENES } from '../acts';
import type { ActScene } from '../acts/scene';

// When each act runs, which the page knows too, together with what is in it.

export const FILM_END = FILM_LENGTH;

export interface TimedAct extends Pick<Act, 'id' | 'from' | 'to' | 'caption'> {
  index: number;
  scene: ActScene;
  /** in u */
  length: number;
  /** the position in the film at a share k of this act */
  at: (k: number) => number;
}

export const TIMELINE: readonly TimedAct[] = ACTS.map(({ id, from, to, caption }, index) => {
  const scene = SCENES[index];
  if (scene?.id !== id) throw new Error(`act ${index} is "${id}" on the page and "${scene?.id}" in the film`);
  return { id, from, to, caption, index, scene, length: to - from, at: (k) => from + k * (to - from) };
});

const byId = new Map(TIMELINE.map((act) => [act.id, act]));
export function timedAct(id: ActId): TimedAct {
  const act = byId.get(id);
  if (!act) throw new Error(`no act "${id}" in the film`);
  return act;
}

/** The act that is on at u. */
export const actAt = (u: number): TimedAct => TIMELINE.findLast(({ from }) => u >= from) ?? TIMELINE[0];
