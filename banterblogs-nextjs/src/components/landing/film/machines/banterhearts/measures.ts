import { FURNACE_HALF_HEIGHT } from '../../layouts';

// The furnace's measures: what more than one of its parts, or both its model
// and its rig, need to know. The core stands along Y, and a person is 0.155
// tall.

const { PI, cos, sign, sin } = Math;

export const SIDES = [-1, 1] as const;
export const PERSON = 0.155;

/** Half the height of the core between its two heads. */
export const CORE_TOP = FURNACE_HALF_HEIGHT;

/** The guide frame: distance from the axis to its columns, and height of its rings. */
export const RAIL = 2.94;
export const FRAME_TOP = 3.56;

/** Bearings about the core. The wide gaps face front and back, so that no column crosses the pins. */
export const COLUMNS = [38, 142, -142, -38].map((degrees) => degrees * (PI / 180));
export const DOGS = [14, 64, 90, 116, 166, -116, -90, -64].map((degrees) => degrees * (PI / 180));

/** The polished ram beside each column: distance from the axis, and across from the column's middle, on ramSide(). */
export const RAMS = { r: RAIL - 0.2, z: 0.21 };
/** Which side of a column its ram is on: always the one away from the front and the back. */
export const ramSide = (bearing: number): number => sign(sin(bearing) * cos(bearing));
