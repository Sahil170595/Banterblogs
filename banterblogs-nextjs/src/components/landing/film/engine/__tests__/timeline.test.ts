import { describe, expect, it } from 'vitest';
import { ACTS, FILM_LENGTH, actById } from '../../../acts';
import { modellingOrder } from '../loader';
import type { ActId } from '../../../acts';
import type { MachineId } from '../../machines';
import { readyThrough, readyWith, waitsAt, type IsReady } from '../readiness';
import { FILM_END, TIMELINE, actAt, timedAct } from '../timeline';

describe('the timeline', () => {
  it("runs each act over the page's own stretch of the scroll", () => {
    expect(TIMELINE.map(({ id, from, to }) => [id, from, to])).toEqual(ACTS.map(({ id, from, to }) => [id, from, to]));
    expect(FILM_END).toBe(FILM_LENGTH);
  });

  it('turns a share of an act into a position in the film', () => {
    const { from, to } = actById('echo');
    expect(timedAct('echo').at(0)).toBe(from);
    expect(timedAct('echo').at(0.5)).toBeCloseTo((from + to) / 2, 12);
    expect(timedAct('echo').at(1)).toBeCloseTo(to, 12);
  });

  it('gives a boundary to the act that starts there', () => {
    const [, second] = TIMELINE;
    expect(actAt(second.from).id).toBe(second.id);
    expect(actAt(second.from - 1e-9).id).toBe('open');
    expect(actAt(-1).id).toBe('open');
    expect(actAt(FILM_END + 1).id).toBe('this-site');
  });
});

describe('while machines are still coming in', () => {
  const allBut =
    (...missing: string[]): IsReady =>
    ({ id }) =>
      !missing.includes(id);

  it('can be shown up to the first act whose machine is missing', () => {
    expect(readyThrough(allBut())).toBe(FILM_END);
    expect(readyThrough(allBut('echo'))).toBe(actById('echo').from);
    expect(readyThrough(allBut('echo', 'banterhearts'))).toBe(actById('banterhearts').from);
  });

  it('waits in the last act that is ready, with its words up', () => {
    const { caption, to } = actById('chimeraforge');
    const u = waitsAt(allBut('echo'));
    expect(u).toBeGreaterThan(caption[0]);
    expect(u).toBeLessThan(Math.min(caption[1], to));
  });

  it('waits at the very start for the first machine, where the still is', () => {
    expect(waitsAt(allBut('banterpacks'))).toBe(0);
  });

  it('cannot be shown at all before the gateway is in: it stands in the picture of the opening', () => {
    const settled = new Set<ActId | MachineId>(['banterhearts', 'echo']);
    const isReady = readyWith(settled);
    expect(readyThrough(isReady)).toBe(0);
    expect(waitsAt(isReady)).toBe(0);
    settled.add('banterpacks');
    expect(readyThrough(isReady)).toBe(actById('chimera-multi-agent').from);
  });

  it('can be shown up to the core of the galaxy before the sky there can be drawn, whatever is in', () => {
    const settled = new Set<ActId | MachineId>(ACTS.map(({ id }) => id));
    for (const id of ['banterpacks', 'archive'] as const) settled.add(id);
    const isReady = readyWith(settled);
    expect(readyThrough(isReady)).toBe(FILM_END);
    settled.delete('chimera');
    expect(readyThrough(isReady)).toBe(actById('chimera').from);
    expect(waitsAt(isReady)).toBeGreaterThan(actById('project-wyvern').from);
    expect(waitsAt(isReady)).toBeLessThan(actById('chimera').from);
  });

  it('never waits further on than can be shown', () => {
    for (const { id } of ACTS) expect(waitsAt(allBut(id))).toBeLessThanOrEqual(readyThrough(allBut(id)));
    expect(waitsAt(allBut())).toBe(FILM_END);
  });

  it('models the archive early, because it takes longest, and everything once', () => {
    const machines = [
      'banterpacks',
      'banterhearts',
      'chimera-multi-agent',
      'jarvis-console',
      'chimeraforge',
      'echo',
      'archive',
    ] as const;
    const order = modellingOrder(machines);
    expect(order[5]).toBe('archive');
    expect([...order].sort()).toEqual([...machines].sort());
    expect(order.filter((id) => id !== 'archive')).toEqual(machines.filter((id) => id !== 'archive'));
  });
});
