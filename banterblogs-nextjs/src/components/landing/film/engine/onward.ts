import { onAndOn, type Round } from './galaxy/orbits';

// What only ever goes one way: light along a line, sparks, dust. In a phone's
// loop the clock of the machines may swing back, and these would run back with
// it. So they go by the clock of the stars (Round), and a little faster or slower
// than on the page, or a loop would end with one of them half way.

const { round } = Math;

/** A Round as the shaders get it: seconds, the share of the loop that is over, and the seconds it lasts. */
export type Clock = readonly [now: number, over: number, seconds: number];
export const clockOf = (time: number, { time: now, over, seconds }: Round = onAndOn(time)): Clock => [now, over, seconds];

/** How many of them have come by until then, if one comes every so many seconds. Of a loop it is a whole number. */
export function comeBy(every: number, [now, over, seconds]: Clock): number {
  return (now - over * seconds) / every + over * round(seconds / every);
}

/** The same in a shader, for so many a second. */
export const COME_BY = /* glsl */ `
uniform vec3 kClock;
float comeBy( float aSecond ) { return ( kClock.x - kClock.y * kClock.z ) * aSecond + kClock.y * floor( kClock.z * aSecond + 0.5 ); }
`;
