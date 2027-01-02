import type { ActId } from '../../acts';
import type { MachineId } from '../machines';
import { LINE_UP } from './lineUp';
import { FILM_END, TIMELINE, type TimedAct } from './timeline';

// The film never shows an act whose machine is not in yet: it waits on the last
// good frame, and glides on when the machine arrives. The same goes for the
// first dive into the core of the galaxy, before the driver has the programs
// that draw that, and so for all that comes after it.

/** Is what this act shows in, or given up on? */
export type IsReady = (act: TimedAct) => boolean;

/** The opening has no machine of its own, but these stand in its picture. */
const IN_OPENING = TIMELINE.filter(({ scene, at }) => scene.machine && at(scene.machine.seen[0]) <= 0).map(({ id }) => id);

/** What is ready once these are in, or given up on. */
export function readyWith(settled: ReadonlySet<ActId | MachineId>): IsReady {
  return ({ id, scene }) => {
    if (id === 'open') return IN_OPENING.every((machine) => settled.has(machine));
    // no machine stands there: it is in when its sky can be drawn
    if (id === 'chimera') return settled.has(id);
    if (id === 'gateway') return LINE_UP.every((machine) => settled.has(machine));
    if (id === 'this-site') return settled.has('archive');
    return !scene.machine || settled.has(id);
  };
}

/** The furthest u up to which every act can be shown. */
export function readyThrough(isReady: IsReady): number {
  const waited = TIMELINE.find((act) => !isReady(act));
  return waited ? waited.from : FILM_END;
}

/** Where the camera waits for the next act: in the middle of the last ready one's caption, with its words up. */
export function waitsAt(isReady: IsReady): number {
  const waited = TIMELINE.findIndex((act) => !isReady(act));
  if (waited < 0) return FILM_END;
  if (waited === 0) return 0;
  const { caption, to } = TIMELINE[waited - 1];
  const [shown, gone] = caption;
  // the first act's words are up from the very start, and so is its picture
  return shown <= 0 ? 0 : (shown + Math.min(gone, to)) / 2;
}
