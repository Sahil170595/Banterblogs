import type { Vec3 } from '../../kit';

// The craft's measures and the pad's. The nose points at +Z. The craft is
// modelled about its own middle; the pad is the machine's own frame.

/** Height of the deck, and the radius of the pad. */
export const FLOOR = -1.05;
export const PAD_RADIUS = 3.3;
/** How far out the rotors blow grit over it: short of the dashes that run round the rim. */
export const DUST_REACH = 2.9;

/** From an arm's hinge to its rotor's axis, the inside of a duct, and the blades of a rotor. */
export const REACH = 1.5;
export const DUCT = 0.76;
export const BLADES = 5;

/** Where the four legs hang from the airframe. */
export const LEGS: readonly Vec3[] = [
  [-1, 1],
  [1, 1],
  [-1, -1],
  [1, -1],
].map(([x, z]) => [x * 0.63, -0.12, z * 0.82] as const);

/** The service tower beside the pad: where it stands, and the height and length of its boom. */
export const TOWER = { x: 3.55, z: -2.45 };
export const BOOM = { y: 1.32, length: 3.75 };
export const SIDES = [-1, 1] as const;
