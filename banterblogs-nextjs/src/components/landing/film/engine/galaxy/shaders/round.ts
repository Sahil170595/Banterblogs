/**
 * The time of one star or one grain. On the page it is the film's. In a phone's loop each goes back to where the loop
 * began at a moment of its own, spread over all of it, dimmed as it does: so the loop has no seam, and at any time all but
 * a few are on their way. The same for the brightest, which are not drawn from here, is in ../orbits.ts.
 */
export const OWN_TIME = /* glsl */ `
uniform float uTime;
// how much of the loop is over, as a share, and how many seconds it lasts
uniform vec2 uRound;
// how long one takes to go out, and to come back, as a share of the loop
const float DIMS_IN = .02;
// own: evenly random, 0 to 1. there: how much of its light it has
float timeOf(float own, out float there) {
  float at = mix(DIMS_IN, 1. - DIMS_IN, own);
  there = min(abs(uRound.x - at) / DIMS_IN, 1.);
  return uRound.x > at ? uTime - uRound.y : uTime;
}
`;
