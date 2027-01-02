import { describe, expect, it } from 'vitest';
import { ACTS } from '../../../acts';
import { gateway } from '../../acts';
import { CALL_STEPS } from '../../acts/gateway';
import { LINE_UP } from '../lineUp';
import { asideAt, lightAt, linesAt, nameAt, stepAt, toldAt } from '../telling';
import { timedAct } from '../timeline';

// The roll call's sentence, told by the scroll alone.

const act = timedAct('gateway');
const { steps, out, aside } = gateway.lineUp.calls;
const caption = ACTS.find(({ id }) => id === 'gateway')?.caption ?? [0, 0];
const TOLD_OF = ['jarvis-console', 'chimeradroid', 'echo', 'banterpacks'];

describe('the steps of the sentence', () => {
  it('come one after the other, all of them while its words are up', () => {
    const starts = CALL_STEPS.map((step) => act.at(steps[step][0]));
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    for (const step of CALL_STEPS) expect(steps[step][1], step).toBeGreaterThan(steps[step][0]);
    expect(starts[0]).toBeGreaterThan(caption[0]);
    expect(act.at(steps.core[1])).toBeLessThan(caption[1]);
  });

  it('are counted as they begin, the same way back', () => {
    expect(toldAt(act.at(0))).toBe(0);
    CALL_STEPS.forEach((step, i) => expect(toldAt(act.at(steps[step][0]) + 1e-6), step).toBe(i + 1));
    CALL_STEPS.forEach((step, i) => expect(toldAt(act.at(steps[step][0]) - 1e-6), step).toBe(i));
  });

  it('leave time to read it all, before the lines go and the orbit turns', () => {
    /** screens of scroll */
    const HOLD = 0.12;
    expect(act.at(out[0]) - act.at(steps.core[1])).toBeGreaterThan(HOLD);
    expect(gateway.lineUp.leave[0]).toBeGreaterThanOrEqual(out[0]);
    expect(linesAt(act.at(out[0]))).toBe(1);
    expect(linesAt(act.at(out[1]))).toBe(0);
  });

  it('start the five channels a little after each other and end them together with the step', () => {
    const [from, to] = steps.channels.map(act.at);
    const half = [0, 1, 2, 3, 4].map((i) => stepAt('channels', (from + to) / 2, i, 5));
    expect(half).toEqual([...half].sort((a, b) => b - a));
    expect(new Set(half).size).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(stepAt('channels', from, i, 5)).toBe(0);
      expect(stepAt('channels', to, i, 5)).toBe(1);
    }
  });
});

describe('the machines it does not tell of', () => {
  it('stand back while it is told, light and name, and are all there again to be read', () => {
    const [, back, returns, returned] = aside.at.map(act.at);
    expect(asideAt((back + returns) / 2)).toBe(1);
    for (const id of LINE_UP) {
      const isTold = TOLD_OF.includes(id);
      expect(nameAt(id, back), id).toBe(isTold ? 1 : aside.name);
      expect(nameAt(id, returned), id).toBe(1);
      if (!isTold) expect(lightAt(id, back) / lightAt(id, returned), id).toBeCloseTo(aside.light, 9);
    }
  });
});
