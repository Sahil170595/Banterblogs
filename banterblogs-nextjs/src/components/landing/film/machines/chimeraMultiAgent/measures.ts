import type { Vec2, Vec3 } from '../../kit';

// The wheel's measures: what more than one of its parts, or both its model and
// its rig, need to know. In a module's own frame x runs along the ring, y points
// outward and z towards the camera; its arm swings about x at the hinge. A
// person is 0.155 tall.

const { PI, cos, tan } = Math;

export const SIDES = [-1, 1] as const;
export const PERSON = 0.155;

/** One module for each agent. */
export const MODULES = 6;
/** Distance from the axis to the middle of a module, and to its hinge on the hub. */
export const WHEEL = 2.9;
export const HINGE = 1.45;
/** Radius of a module's hull, and half its length. */
export const HULL = 0.42;
export const HULL_HALF = 0.5;

/** Mouths of the two thrusters on a module's -x end (x, y, z): it flies towards +x. */
export const THRUSTERS: readonly Vec3[] = [-1, 1].map((s): Vec3 => [-0.6, -0.04, s * 0.4]);

/** The docking tunnel runs along x to its corner, then turns 30 degrees and ends on the plane between two modules. */
const LAST_LEG = 0.2;
export const TUNNEL_CORNER = WHEEL * tan(PI / 6) - LAST_LEG * (cos(PI / 6) + tan(PI / 6) / 2);
export const JOINT: Vec2 = [TUNNEL_CORNER + LAST_LEG * cos(PI / 6), -LAST_LEG / 2];
/** How far a tunnel comes out of its hull. */
export const TUNNEL_REACH = 0.95;
/** Radius of the flange at its end, and the hooks that close over each joint. */
export const FLANGE = 0.3;
export const HOOKS = 6;

/** The ram that swings an arm out: its foot on the hub (x, y, z), its head on the arm (y from the hinge, z). */
export const ARM_RAM = { hub: [0, 1.2, -0.62], arm: [0.55, -0.14] } as const;

/** The running lights: x of those along a hull, and of those along a tunnel once it is out. */
export const HULL_LIGHTS = [-0.24, 0, 0.24];
export const TUNNEL_LIGHTS = [0.62, 0.78, 0.94, 1.1, 1.26];
