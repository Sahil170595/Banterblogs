import type { Vec3 } from '../../kit';

// The gateway's measures: what more than one of its parts, or both its model
// and its rig, need to know. The axis of the barrel is Z, with the hole towards
// -Z, and a person is 0.1 tall.

export const SIDES = [-1, 1] as const;
export const PERSON = 0.1;

/** Radius of the opening, height of the roadway, far end of the barrel. */
export const BORE = 1.62;
export const DECK = -1.22;
export const MOUTH = -4.7;

/** The ring gear, the four pinions that turn it, and their bearings round it (radians). */
export const GEAR = { teeth: 96, radius: 2.45 };
const PINION_TEETH = 12;
export const PINION = { teeth: PINION_TEETH, radius: (GEAR.radius * PINION_TEETH) / GEAR.teeth };
export const PINION_BEARINGS = [0.62, Math.PI - 0.62, Math.PI + 0.62, -0.62];

/** Distance from the axis to a pylon, and the top of the mast on it. */
export const PYLON_X = 3.34;
export const mastTop = (side: number): Vec3 => [side * 3.62, 5.05, 0];

/** The drawbridge: its hinge, its length, and how far it is raised at rest (radians). */
export const HINGE: Vec3 = [0, DECK - 0.05, 1.42];
export const BRIDGE_LENGTH = 2.72;
export const BRIDGE_RAISED = 0.66;
/** Where along it the stays from the masts take hold. */
export const STAYS = [1.3, 1.95, 2.6];
/** The two rams under it, x to either side: feet (y, z) on the ring, heads (y, z) in the bridge's own frame. */
export const BRIDGE_RAMS = { x: 0.52, foot: [-2.14, 1.3], head: [-0.16, 1.05] } as const;

/** Distance from the axis to the pins the iris blades swing on. */
export const BLADE_PIN = 1.92;
