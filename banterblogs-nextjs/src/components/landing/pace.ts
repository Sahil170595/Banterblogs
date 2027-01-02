import { FILM_LENGTH } from './acts';

// The film's position u counts one screen for every screen of scroll for most of
// the film. Where a lot goes by it takes more: through the five gates, past
// Echo's dish to Chimeradroid, while that comes apart, on to Project Wyvern, in
// both dives, as a whole flight into the core of the galaxy goes by in half a
// unit of u, on the way back from the first, and past the first plates of the
// hall. It takes most where the lens stands at the hole, for the words there.
// Everything in the film counts in u; only what turns scroll into u and back,
// what lays the page out, and the two dives, which are even for the eye, come
// here. Pure math.

/**
 * How many screens of scroll one unit of u takes at each u, straight from one to the next; two at the same u are a step,
 * where the lens stands, or there is nothing to see. It is 1 wherever a caption fades: the stylesheet fades it by the scroll.
 */
const PACE: readonly (readonly [u: number, screens: number])[] = [
  [0, 1],
  // through the five gates, one after the other, each long enough to read its name
  [5.53, 1],
  [5.58, 2],
  [5.87, 2],
  [5.93, 1],
  // past the edge of Echo's dish, and the handset comes out from behind it
  [6.94, 1],
  [6.97, 2.8],
  [7.13, 2.8],
  [7.17, 1],
  // it comes apart while its words are read
  [7.27, 1],
  [7.33, 1.4],
  [7.58, 1.4],
  [7.64, 1],
  // out through the parts of the handset, and half way round the pad
  [7.74, 1],
  [7.79, 2],
  [8.06, 2],
  [8.12, 1],
  // the last machine is out of sight: into the core, slowly enough to follow single stars
  [8.9, 1],
  [9.06, 2.8],
  [9.68, 2.8],
  // there: Chimera's words come, and stand for as long as those of a machine
  [9.7, 1],
  [9.8, 1],
  [9.8, 3.6],
  [9.98, 3.6],
  [9.98, 1],
  // back out, while nine machines come in
  [10.08, 1],
  [10.18, 2],
  [10.5, 2],
  [10.62, 1],
  // through the hole
  [11.3, 1],
  [11.45, 1.4],
  [11.93, 1.4],
  // The first three rings of reports, slowly enough to read a title, and then faster from ring to ring. They are seen in
  // the black disc before its rim is past the lens, so it gets slower while it goes through.
  [12.05, 3],
  [12.24, 3],
  [12.5, 1],
  [FILM_LENGTH, 1],
];

/** One stretch: where it starts, in u and in screens, its pace there, and by how much that changes to a unit of u. */
interface Stretch {
  u: number;
  screens: number;
  pace: number;
  gains: number;
}

const STRETCHES: readonly Stretch[] = (() => {
  const stretches: Stretch[] = [];
  let screens = 0;
  for (let i = 0; i + 1 < PACE.length; i++) {
    const [[u, pace], [to, next]] = [PACE[i], PACE[i + 1]];
    if (to === u) continue;
    stretches.push({ u, screens, pace, gains: (next - pace) / (to - u) });
    screens += ((pace + next) / 2) * (to - u);
  }
  return stretches;
})();

const lastFrom = (key: 'u' | 'screens', at: number): Stretch => STRETCHES.findLast((stretch) => stretch[key] <= at) ?? STRETCHES[0];

/** How many screens the page has been scrolled at u. */
export function screensAt(u: number): number {
  const { u: from, screens, pace, gains } = lastFrom('u', u);
  const on = u - from;
  return screens + on * (pace + (gains * on) / 2);
}

/** The scroll of the whole film, in screens. */
export const FILM_SCREENS = screensAt(FILM_LENGTH);

/** u for a page scrolled so many screens: held at both ends. */
export function uAtScreens(screens: number): number {
  if (!(screens > 0)) return 0;
  if (screens >= FILM_SCREENS) return FILM_LENGTH;
  const stretch = lastFrom('screens', screens);
  const on = screens - stretch.screens;
  // the root of on = x (pace + gains x / 2), in the form that also holds where the pace does not change
  return stretch.u + (2 * on) / (stretch.pace + Math.sqrt(stretch.pace ** 2 + 2 * stretch.gains * on));
}
