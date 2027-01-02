import { describe, expect, it } from 'vitest';
import { ACTS, FILM_LENGTH } from '../../acts';
import { SCENES, gateway, thisSite } from '../acts';
import type { ActScene } from '../acts/scene';

// The scenes are data the film joins into one camera path and one light, so
// what can be wrong with them is a key out of its order, or an act that is not
// where the page has it.

const SHAPES = ['landscape', 'portrait'] as const;

/** a scene's k, as a position in the whole film */
const at = (index: number, k: number) => ACTS[index].from + k * (ACTS[index].to - ACTS[index].from);
const rising = (values: readonly number[]) => values.every((value, i) => i === 0 || value > values[i - 1]);

describe('the scenes', () => {
  it('are one for each act, in the order of the page', () => {
    expect(SCENES.map(({ id }) => id)).toEqual(ACTS.map(({ id }) => id));
  });

  it('put a machine on the orbit for every system but this site, whose act is the fall', () => {
    const staged = SCENES.filter(({ machine }) => machine).map(({ id }) => id);
    expect(staged).toEqual(ACTS.flatMap(({ system }) => (system && system !== 'this-site' ? [system] : [])));
  });

  it.each(SHAPES)('join into one camera path that never runs backwards: %s', (shape) => {
    const keys = SCENES.flatMap((scene, i) => scene.camera[shape].map(({ k }) => at(i, k)));
    expect(rising(keys)).toBe(true);
    expect(keys[0]).toBe(0);
  });

  it.each([...SHAPES, 'tablet'] as const)('keep the lens on the archive in order: %s', (shape) => {
    expect(rising(thisSite.hall.camera[shape].map(({ k }) => k))).toBe(true);
  });

  it('keep each grade in order', () => {
    const graded: [string, readonly (readonly [number, number])[]][] = SCENES.flatMap(({ id, grade }: ActScene) =>
      Object.entries(grade ?? {}).map(([name, keys]): [string, typeof keys] => [`${id} ${name}`, keys]),
    );
    for (const [name, keys] of graded) expect(rising(keys.map(([k]) => k)), name).toBe(true);
  });

  it('have each machine on stage for the whole of its act’s caption', () => {
    SCENES.forEach(({ id, machine }, i) => {
      if (!machine) return;
      const [shown, gone] = ACTS[i].caption;
      expect(at(i, machine.seen[0]), id).toBeLessThan(shown);
      expect(at(i, machine.seen[1]), id).toBeGreaterThan(gone);
    });
  });

  it('name all nine systems in the line-up, each with a place and a label for either shape', () => {
    const systems = ACTS.flatMap(({ system }) => system ?? []).sort();
    for (const shape of SHAPES) {
      expect(Object.keys(gateway.lineUp.stand[shape]).sort()).toEqual(systems);
      expect(Object.keys(gateway.labels.place[shape]).sort()).toEqual(systems);
    }
  });

  it('end where the page ends', () => {
    expect(at(SCENES.length - 1, 1)).toBeCloseTo(FILM_LENGTH);
  });
});
