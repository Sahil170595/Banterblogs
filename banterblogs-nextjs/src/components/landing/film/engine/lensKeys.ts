import { MathUtils } from 'three';
import type { ByShape } from '../acts/scene';
import type { Key } from '../kit';

// Where the lens is in the galaxy and how it looks into it, as data: the keys of its way, and how the galaxy stands in
// each picture. lensFlight.ts reads them. u is the position in the film.

/** Distance to the core, and how far the lens is to the left of the line to it and over the plane, as shares of that. */
export type Place = readonly [away: number, left: number, over: number];

/** Up to the hole, back from it for the line-up, and into it. */
export const INWARD: readonly Key<Place>[] = [
  [0, [8, 0, 0]],
  [1.4, [7.9, 0.0127, 0]],
  [3.7, [7.95, -0.0075, 0.0013]],
  [6.65, [8.05, 0.01, 0]],
  [8.7, [7.95, 0, 0.0025]],
  [8.82, [7.7, -0.0013, 0.012]],
  [8.9, [7, -0.004, 0.026]],
  [9, [5.4, -0.012, 0.056]],
  [9.1, [3.4, -0.022, 0.1]],
  [9.2, [1.8, -0.03, 0.15]],
  [9.3, [0.6, -0.03, 0.15]],
  [9.4, [0.19, -0.02, 0.13]],
  [9.6, [0.0142, 0, 0.18]],
  // all but there before the words begin to show: they never cross its rim
  [9.8, [0.0037, 0, 0.18]],
  [9.98, [0.0035, 0, 0.18]],
  // back out: between 9.98 and 10.66 FALLS has the distance, and only left and over count here. Softly at both ends: the
  // words are gone before the disc is smaller than they are
  [10.06, [0.0042, 0, 0.18]],
  [10.13, [0.00595, 0, 0.18]],
  [10.36, [0.0187, 0, 0.18]],
  [10.48, [0.0345, 0, 0.19]],
  [10.62, [0.0425, 0, 0.19]],
  [11.34, [0.0425, 0, 0.19]],
  [11.52, [0.0245, 0, 0.18]],
  [11.7, [0.0113, 0, 0.2]],
  [11.85, [0.0046, 0, 0.2]],
  [11.96, [0.0021, 0, 0.2]],
  [12.02, [0.00137, 0, 0.2]],
  // the last of its rim leaves the corners of the widest picture: there the tunnel gets light (tunnel.from in acts/thisSite.ts)
  [12.06, [0.00088, 0, 0.2]],
  // at one and a half radii of the hole its shadow is half of the sky
  [12.09, [0.0006, 0, 0.2]],
];
/** over the last part of the first dive, as a share of its scroll, the lens comes to a stand */
const STANDS = 0.35;
/**
 * Down to the hole the lens goes by what is seen and not by the way: it zooms meanwhile, and another camera takes over,
 * and by the way alone the hole would stall and leap. From the first of these to the second it grows in the picture as
 * the third says, for the share of the scroll that is gone. It starts and ends as large as INWARD has it.
 */
export const FALLS: readonly (readonly [from: number, to: number, grows: (gone: number) => number])[] = [
  // evenly, and over the last share of the way to a stand: there are words to read
  [9.3, 9.8, (gone) => (gone < 1 - STANDS ? gone : gone - (gone - 1 + STANDS) ** 2 / (2 * STANDS)) / (1 - STANDS / 2)],
  // back out in one sweep: softly off, and slower and slower to a stand
  [9.98, 10.66, (gone) => MathUtils.smoothstep(1 - (1 - gone) ** 1.5, 0, 1)],
  // ever faster, and through
  [11.3, 12, (gone) => 0.3 * gone + 0.7 * gone ** 1.8],
];
/** On the other side the galaxy is the band of the first screen again, seen from the same place. */
export const OUTSIDE: readonly Key<Place>[] = [
  [12.09, [7.7, 0, 0]],
  [13.6, [8, 0, 0]],
];
/** From here on it is through: until then the sky has gone black, and only the seams of the tunnel glow. */
export const THROUGH = 12.09;
/** The sky there gets light between these. It fills the far end of the tunnel from the first moment on, faint, and then bright. */
export const DAWNS = [12.09, 12.4] as const;
/**
 * Half the angle of the window onto it. Its rim is never seen: it is behind the walls of the tunnel at first, and behind
 * the lens before they have opened. While the window is narrow, more of the sky is in it.
 */
export const WINDOW: readonly Key<number>[] = [
  [12.09, 0.5],
  [12.4, 0.62],
  [12.6, 1.5],
  [12.8, 2.6],
  // under a half turn: the band stays drawn apart to the size it has over the archive
  [13.05, 3.1],
];
/**
 * Nearer than this the lens is in the middle, and all of the sky is far. The old one is gone before, most of it behind the
 * lens; the new one is there from then on, at first outshone by the core. The glow of that goes, and its stars stay about
 * the hole, ever fewer: at the end, around Chimera's words, there are some left.
 */
export const WITHIN = { goes: [3, 1.65], at: 1.6, comes: [0.95, 0.12], heart: [0.5, 0.012], body: [0.1, 0.0027] } as const;
/**
 * So much of the crowd about the hole is left while the machines stand before it, whose names have to be read. The lens
 * leaves it behind between these. There is no more of it on the way back in: that would be switched on like a light.
 */
export const THINNED = { to: 0.12, goes: [9.98, 10.5] } as const;

/** Where the core is in the picture, from its upper left corner, 0 to 1, and by how many degrees the band falls to the right. */
type Look = readonly [x: number, y: number, falls: number];

/** Chimera's words stand in the black disc. From the second of these to the third it is as wide as they need, on every screen. */
export const HOLDS_THE_WORDS = [9.6, 9.8, 9.98, 10.62] as const;
/** Half of their longest line and the least room beside it, in pixels of the page: text does not shrink with the window. */
export const WORDS_REACH = 142 + 12;
/** the height of a window that has room enough */
export const LINES = 900;
/** In the line-up it is as large as the machines there leave room for: from the second of these to the third. */
export const STANDS_BEHIND_THEM = [9.98, 10.62, 11.3, 11.7] as const;

interface Views {
  /** how wide the black disc is then, as a share of the shorter side of the picture */
  disc: number;
  /** how the galaxy stands while machines are shown: as this look has it at this moment */
  opening: { seen: number; look: Look };
  /**
   * and how far off its core is then, in units: that sets the size of the hole and of the gas about it. The look
   * of a wide picture is the one it was composed with (COMPOSED_FOR in path.ts)
   */
  lineUp: { seen: number; look: Look; away: number };
  /** what the lens does where no machine is seen */
  dives: readonly Key<Look>[];
}
const PHONE: Views = {
  disc: 0.87,
  opening: { seen: 0, look: [0.42, 0.24, 30] },
  lineUp: { seen: 11.1, look: [0.5, 0.24, 14], away: 0.02 },
  dives: [
    [8.8, [0.3, 0.52, -8]],
    [9.2, [0.46, 0.49, -14]],
    [9.4, [0.495, 0.475, -16]],
    [9.6, [0.5, 0.49, -10]],
    [9.8, [0.5, 0.5, -8]],
    [10, [0.5, 0.5, -6]],
    [10.6, [0.5, 0.24, 14]],
    [11.24, [0.5, 0.24, 14]],
    [11.66, [0.5, 0.5, 4]],
    [12, [0.5, 0.5, 0]],
  ],
};
export const VIEWS: ByShape<Views> = {
  landscape: {
    disc: 0.58,
    opening: { seen: 0, look: [0.417, 0.278, 11] },
    lineUp: { seen: 11.1, look: [0.5, 0.37, -4], away: 0.0168 },
    dives: [
      [8.8, [0.3, 0.52, -8]],
      [9.2, [0.46, 0.49, -14]],
      [9.4, [0.495, 0.475, -16]],
      [9.6, [0.5, 0.49, -10]],
      [9.8, [0.5, 0.5, -5]],
      [10, [0.5, 0.5, -3]],
      [10.6, [0.5, 0.37, -4]],
      [11.24, [0.5, 0.37, -4]],
      // the very middle: there the tunnel comes up in it (hall.cut in acts/thisSite.ts)
      [11.66, [0.5, 0.5, -2]],
      [12, [0.5, 0.5, 0]],
    ],
  },
  portrait: PHONE,
  // the machines of its line-up leave the sky between them and the gateway free: the hole hangs there, in their midst
  tablet: { ...PHONE, disc: 0.6, lineUp: { seen: 11.1, look: [0.5, 0.36, 14], away: 0.019 } },
};
/** The lens lets go of the opening's stand, takes up the line-up's, and lets go of that, between these. */
export const LETS_GO = [8.78, 9.16] as const;
/** The camera of the machines goes on turning when the last of them is out of sight. Between these the galaxy stops heeding that. */
export const HEEDS = [8.88, 9.04] as const;
export const TAKES_UP = [10.02, 10.6] as const;
/** Early: held still among the machines that leave, the hole would be swung past the middle of the picture. */
export const LETS_GO_AGAIN = [11.22, 11.5] as const;

/** On the far side, over the archive: how the band stands, as this look has it at that moment. */
export const HALL: ByShape<{ seen: number; look: Look }> = {
  landscape: { seen: 13.6, look: [0.36, 0.2, 9] },
  portrait: { seen: 13.6, look: [0.4, 0.17, 22] },
};
/** Of the shutter: none while only the galaxy is about, whose stars stay points. */
export const SHUTTER: readonly Key<number>[] = [
  [8.88, 1],
  [8.95, 0],
  [10.2, 0],
  [10.34, 1],
  [11.4, 1],
  [11.5, 0],
  [12.22, 0],
  [12.36, 1],
];
