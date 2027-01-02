import { describe, expect, it } from 'vitest';
import { ACTS, CAPTION_FADE, FILM_LENGTH, actById } from '../acts';
import { FILM_SCREENS, screensAt, uAtScreens } from '../pace';
import { actStyle } from '../landingStylesheet';

// How much scroll each stretch of the film takes.

const between = (from: number, to: number) => screensAt(to) - screensAt(from);

/** Where much goes by among the machines: by what each of these shows, it takes so many screens to one of the film. */
const FAST = [
  { what: 'the run through the five gates', from: 5.53, to: 5.93, atLeast: 1.75 },
  { what: "past the edge of Echo's dish", from: 6.94, to: 7.17, atLeast: 2.5 },
  { what: 'the handset comes apart', from: 7.27, to: 7.64, atLeast: 1.3 },
  { what: 'out through the parts of the handset, and half way round the pad', from: 7.74, to: 8.12, atLeast: 1.75 },
];

describe('the pace of the film', () => {
  it('is one screen of scroll to one of the film while the lens stands before a machine', () => {
    expect(screensAt(0)).toBe(0);
    const ends = [0, ...FAST.flatMap(({ from, to }) => [from, to]), 8.9];
    for (let i = 0; i < ends.length; i += 2) expect(between(ends[i], ends[i + 1]), `${ends[i]} to ${ends[i + 1]}`).toBeCloseTo(ends[i + 1] - ends[i], 9);
    expect(between(actById('this-site').caption[0], FILM_LENGTH)).toBeCloseTo(FILM_LENGTH - actById('this-site').caption[0], 9);
  });

  // 1 wherever a caption fades used to hold all through the acts of the machines, and there whole dishes, gates and decks
  // went by in a third of a second. Slower there, it still may not keep anyone waiting for words.
  it('takes its time where the lens goes fast, and never leaves the page without words for a whole screen between two machines', () => {
    for (const { what, from, to, atLeast } of FAST) expect(between(from, to) / (to - from), what).toBeGreaterThan(atLeast);
    const machines = ACTS.slice(0, ACTS.indexOf(actById('chimera')));
    for (const [i, { id, caption }] of machines.slice(1).entries()) expect(between(machines[i].caption[1], caption[0]), id).toBeLessThan(1);
  });

  it('goes by the first rings of reports at a third of the speed of the last ones', () => {
    expect(between(12.07, 12.24) / 0.17).toBeCloseTo(3, 9);
    expect(between(12.5, 12.7) / 0.2).toBeCloseTo(1, 9);
  });

  it('gives the dive to the core more than a screen and a half, and the way back about a whole one', () => {
    const { caption } = actById('chimera');
    expect(between(9, caption[0])).toBeGreaterThan(1.5);
    expect(between(caption[1], actById('gateway').caption[0])).toBeGreaterThan(1.05);
  });

  // Chimeraforge's stand longer: they say what the five gates are for, and stay until the lens is through the last
  it("holds Chimera's words at least as long as those of any machine but Chimeraforge, whose gates go by while they are read", () => {
    const held = ({ caption: [shown, gone] }: (typeof ACTS)[number]) => between(shown, gone);
    const machines = ACTS.filter(({ system, id }) => system && id !== 'this-site' && id !== 'chimeraforge');
    expect(held(actById('chimera'))).toBeGreaterThanOrEqual(Math.max(...machines.map(held)));
  });

  it('fades every caption over the same length of scroll, evenly: the stylesheet draws it as a straight line', () => {
    for (const { id, caption } of ACTS) {
      for (const from of [caption[0] - CAPTION_FADE, caption[1]]) {
        if (from < 0 || from >= FILM_LENGTH) continue;
        for (const share of [0.25, 0.5, 1]) expect(between(from, from + share * CAPTION_FADE), `${id} from ${from}`).toBeCloseTo(share * CAPTION_FADE, 6);
      }
    }
  });

  it('always goes on, and is undone by its inverse', () => {
    let last = -1;
    for (let u = 0; u <= FILM_LENGTH; u += 0.0137) {
      const at = screensAt(u);
      expect(at).toBeGreaterThan(last);
      expect(uAtScreens(at)).toBeCloseTo(u, 9);
      last = at;
    }
    expect(screensAt(FILM_LENGTH)).toBeCloseTo(FILM_SCREENS, 9);
    expect(FILM_SCREENS, 'nobody should have to scroll for longer').toBeLessThan(18);
    expect(uAtScreens(FILM_SCREENS + 1)).toBe(FILM_LENGTH);
    expect(uAtScreens(-1)).toBe(0);
  });

  it('lays the page out by it: the sections are as long as the scroll of their acts', () => {
    const numbers = ACTS.map((act) => actStyle(act) as Record<string, number>);
    numbers.forEach((style, i) => {
      expect(style['--from'], ACTS[i].id).toBeCloseTo(screensAt(ACTS[i].from), 4);
      expect(style['--in'], ACTS[i].id).toBeCloseTo(screensAt(ACTS[i].caption[0]), 4);
      expect(style['--rest'], ACTS[i].id).toBeCloseTo(screensAt(ACTS[i].rest), 4);
      if (i > 0) expect(style['--from']).toBe(numbers[i - 1]['--to']);
    });
  });
});
