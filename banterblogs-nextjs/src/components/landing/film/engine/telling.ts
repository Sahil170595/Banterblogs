import { CORE_ID, type NodeId, type SystemId } from '@/lib/ecosystem';
import { gateway } from '../acts';
import { CALL_STEPS, type CallStep } from '../acts/gateway';
import { ease, lerp, span, track, type Key } from '../kit';
import { timedAct } from './timeline';

// How far the roll call's sentence has been told: which call is being drawn, how
// long its line is, and who stands back meanwhile. All of it from u alone, so it
// is untold when the reader scrolls back.

const act = timedAct('gateway');
const { steps, out, aside } = gateway.lineUp.calls;
const [STEPS_BACK, STOOD_BACK, RETURNS, RETURNED] = aside.at.map(act.at);

/** Whom each step is about. The others stand back. */
const TELLS: Readonly<Record<CallStep, NodeId>> = {
  console: 'jarvis-console',
  phone: 'chimeradroid',
  channels: 'echo',
  answer: 'banterpacks',
  core: CORE_ID,
};
const TOLD_OF: ReadonlySet<NodeId> = new Set(Object.values(TELLS));
/** The share of a step that its last line starts after its first. */
const SPREAD = 0.4;

/** How many steps of the sentence have begun at u, from none to all five. */
export const toldAt = (u: number): number => CALL_STEPS.filter((step) => u >= act.at(steps[step][0])).length;

/**
 * How far a step has got, 0 to 1. Lines of one step that start a little after each other share its time: `index` of
 * `count`.
 */
export function stepAt(step: CallStep, u: number, index = 0, count = 1): number {
  const [from, to] = steps[step].map(act.at);
  const late = count > 1 ? (SPREAD * index) / (count - 1) : 0;
  const length = count > 1 ? 1 - SPREAD : 1;
  return span(u, lerp(from, to, late), lerp(from, to, late + length), ease.sine);
}

/** How strong all the lines are: they go together, as the lens sets off. */
export const linesAt = (u: number): number => 1 - span(u, act.at(out[0]), act.at(out[1]));

/** How far those who are not told of stand back, 0 to 1. */
export const asideAt = (u: number): number => span(u, STEPS_BACK, STOOD_BACK) * (1 - span(u, RETURNS, RETURNED));

/** A number that a scene gives for a machine, or keys for it, as a function of u. */
export function overAct(value: number | readonly Key<number>[]): (u: number) => number {
  return typeof value === 'number' ? () => value : track(value.map(([k, at]) => [act.at(k), at]));
}
const lifts = new Map(Object.entries(gateway.lineUp.lift).map(([id, lift]) => [id, overAct(lift)]));

/** The light that falls on a machine at u, and how much of its name is there. */
export function lightAt(id: SystemId, u: number): number {
  const lift = lifts.get(id)?.(u) ?? 1;
  return TOLD_OF.has(id) ? lift : lift * lerp(1, aside.light, asideAt(u));
}
export const nameAt = (id: SystemId, u: number): number => (TOLD_OF.has(id) ? 1 : lerp(1, aside.name, asideAt(u)));
