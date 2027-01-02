/**
 * The dust before the core, where the lens comes in among it: torn clouds, and the threads they hang together by. How
 * dense it is goes by powers of e, as in the haze of the maps: that gives a cloud a black heart, a rim that reddens the
 * stars behind it little by little, and threads that run out into nothing, all with one and the same grain.
 */
export const CLOUDS = /* glsl */ `
// Sheets of it stand across the way to the core, so far on this side of that. The nearer ones go past first, and before
// there are only stars left all are behind the lens. How wide the block of grain is on each, in units, and by how much it
// is turned about the way there: no two sheets are torn along the same line.
const int SHEETS = 7;
const float SHEET[7] = float[7](-2.25, -1.95, -1.68, -1.45, -.95, -.55, -.27), BLOCK[7] = float[7](2.6, 2.2, 1.9, 1.5, 1.2, .8, .46), TURNED[7] = float[7](-.14, .9, 2.08, -1.9, 2.83, 1.07, .03);
// the largest clouds on a block are such a share of it, and the grain of the middling and the small ones is so much finer
const float LARGEST = .25, MIDDLING = .19, SMALL = .031;
// and those count for so much less, or they would be crumbs and not the rims and threads of the large ones
const float OF_MIDDLING = .55, OF_SMALL = .4;
// How dense it is in the plane of the galaxy, and how much the grain makes of that: both as powers of e. Over so much
// height it is e times less. The lens looks down on it from above: there it ends soon, and below it goes on for longer.
const float DENSE = .3, UNEVEN = 21., HIGH = .06, BELOW = .25;
// Its upper side goes up and down by so much of its largest clouds, or that would be a straight line, and all of its
// grain is shoved aside by so much of the next larger one: that draws clouds out into threads.
const float RISES = 1.3, SHOVED_BY = .16;
// more than this is black as well
const float MOST_DUST = 9.;
// Where there is less than the first of these there is no cloud for the finer grain to tear, and with the second all of it
// does: single small clouds before the stars would be dirt on the lens.
const vec2 TEARS = vec2(-3.6, -.9);
// It gives way to the lens, on a sheet that is so far off, begun and done: right before the lens a cloud has nothing that
// is fine any more and would be a brown smear. It does so on the way ahead alone, so many units about it, and what stands
// beside goes past as it is. Then it is so much thinner there and so many times as torn: its threads are what goes last.
const vec2 GIVES_WAY = vec2(1.25, .5);
const float FINE_BY = 1.5;
const float WAY_WIDE = .67, THINNER = 14., TORN_UP = 1.;
// and no longer black: the last of it only reddens the stars, here more and there less. Black crumbs before the light
// would be dirt on the lens.
const vec2 VEIL = vec2(.42, -1.7);
// The way ahead is no round hole: it is torn as well, and so much wider than high, or the bank of dust under the core
// would be gone while the lens still looks down on it.
const float WAY_UNEVEN = 4.4;
const vec3 WAY_FLAT = vec3(1., 1., 1.6);
// how much of red, green and blue it takes: the light that comes through is red
const vec3 TAKES_THERE = vec3(.80, 1.06, 1.42);
// How much dust there is at p, on a sheet with such a block, turned by so much. way: how far off it is; aside: how far
// beside the core one looks, as a share of that; pix: how wide a pixel is there.
float dustAt(vec3 p, float block, float turned, float way, float aside, float pix) {
  float c = cos(turned), s = sin(turned);
  vec3 q = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
  vec4 large = grainAt(q, block, pix) - even;
  float up = p.z - RISES * LARGEST * block * large.z;
  // a block that is smaller has finer grain, and may come nearer
  float near = way / min(block / FINE_BY, 1.), there = smoothstep(GIVES_WAY.x, GIVES_WAY.y, near), off = aside * near / WAY_WIDE;
  float gone = there * smoothstep(1., 0., off + WAY_UNEVEN * large.y);
  float uneven = UNEVEN * (1. + TORN_UP * gone);
  float dense = DENSE - abs(up) / HIGH * (up > 0. ? 1. : BELOW) - THINNER * gone + uneven * large.w;
  float tears = smoothstep(TEARS.x, TEARS.y, dense);
  if (tears <= 0.) return 0.;
  q += SHOVED_BY * LARGEST * block * large.yzw;
  vec4 middling = grainAt(q, MIDDLING * block, pix) - even;
  q += SHOVED_BY * LARGEST * MIDDLING * block * middling.yzw;
  float fine = OF_MIDDLING * middling.w + OF_SMALL * (grainAt(q, SMALL * block, pix) - even).w;
  float all = dense + uneven * tears * fine;
  return min(exp(mix(all, VEIL.x * all + VEIL.y, there * smoothstep(1.2, .5, off))), MOST_DUST);
}
`;
