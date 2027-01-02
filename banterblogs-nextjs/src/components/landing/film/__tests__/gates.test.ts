import { describe, expect, it } from 'vitest';
import { gatePose } from '../machines/chimeraforge';

// The gates that the probe runs. Its loop on a phone goes back and forth over the
// very place where it is in one of them, and a slow scroll stops anywhere.

describe('the lights of a gate', () => {
  const [FROM, TO, STEP] = [-3, 4, 0.002];
  /** how much of it may come or go in one step: the full light takes forty at least */
  const MOST = 0.025;

  it('never come on or go out from one picture to the next', () => {
    let before = gatePose(FROM);
    for (let past = FROM + STEP; past < TO; past += STEP) {
      const now = gatePose(past);
      for (const light of ['near', 'after', 'flash', 'lit'] as const) {
        expect(Math.abs(now[light] - before[light]), `${light} at ${past.toFixed(3)}`).toBeLessThan(MOST);
      }
      before = now;
    }
  });

  it('are all there as the probe goes through, and the ring has not run yet', () => {
    expect(gatePose(0)).toMatchObject({ lit: 1, flash: 0 });
    expect(gatePose(0).after).toBeGreaterThan(0.9);
    expect(gatePose(-1)).toMatchObject({ lit: 0, after: 0 });
  });
});
