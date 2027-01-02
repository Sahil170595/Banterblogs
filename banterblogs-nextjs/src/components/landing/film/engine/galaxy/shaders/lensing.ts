import { BEND_FIT, EDGE, RIM, ROUND, GAUSS, WAY_FIT } from '../sagittarius';

const real = (value: number): string => value.toFixed(8);
const three = (values: readonly number[]): string => `vec3(${values.map(real).join(', ')})`;
const [F0, F1, F2, F3] = BEND_FIT.map(real);
const [W0, W1, W2] = WAY_FIT.map(real);

/** How far the sky is drawn apart about the middle of the window, once that is all open. */
export const WIDEST = 1.4;

/**
 * How the sky is seen past Sagittarius A*. Every ray is bent as gravity bends it, and stars stay points on the screen:
 * their places are moved, their light is made stronger or weaker, but they are never drawn out. The formulas are those
 * of sagittarius.ts.
 */
export const LENSING = /* glsl */ `
// the way from the lens to the hole, and how far off it is in its own radii; 0: too far to matter
uniform vec4 uHole;
// the way out of it, and half the angle of the window onto the sky there. Over a half turn: no window, the sky is all round
uniform vec4 uWindow;
const float EDGE = ${real(EDGE)};
// where the sum of onTheWay() is taken, what each place counts, and its fit
const vec3 GAUSS_AT = ${three(GAUSS.at)}, GAUSS_COUNT = ${three(GAUSS.count)}, WAY = ${three(WAY_FIT)};
float bentBy(float b) {
  float x = min(EDGE / b, .999995), rest = 1. - x;
  return x * (${F0} + x * (${F1} + x * (${F2} + x * ${F3}))) - (1. + ${real(RIM)} * rest) * log(rest);
}
// of the angle light turns through about the hole, what lies between the lens and the nearest point
float onTheWay(float seen, float b) {
  vec3 s = min(EDGE / b, 1.) * sin(seen * ${three(GAUSS.at)}), c = sqrt(1. - s * s);
  return seen * dot(${three(GAUSS.count)}, 1. / c + s * (${W0} + ${W1} * (s + c) + ${W2} * s * c));
}
// Within ${ROUND} radii of the middle whatever lies ahead is black.
float passesAt(float sine, float far) { return far * sine / sqrt(1. - 1. / max(far, ${real(ROUND)})); }
// Light that arrives at this angle from the way to the hole: at what angle its star stands. share: of the bend, what
// counts for a star that is not much farther off than the hole. That is 1 - far * along / off^2, for one that is so far
// off, and so far along the way to the hole
float standsAt(float seen, float far, float share) {
  float b = passesAt(sin(seen), far);
  return onTheWay(seen, b) - share * bentBy(b);
}
// farther than this beside it, in radians, everything is out of the picture
const float ASIDE = 1.3;
// a star right behind the hole would be brighter without end
const float BRIGHTENS = 16.;
// The other way round: at what angle a star is seen that stands at this one. gain: how much brighter. Less than 0:
// its second image, by the light that goes round the other side of the hole
float seenAt(float stands, float far, float share, out float gain) {
  float least = asin(min(EDGE / passesAt(1., far), 1.)) * 1.0004, ring2 = 8. * share / far, seen = max(.5 * (stands + sqrt(stands * stands + ring2)), least * 1.02), slope = 1.;
  gain = 1.;
  if (seen > ASIDE) return seen;
  for (int i = 0; i < 6; i++) {
    float h = .002 * seen, now = standsAt(seen, far, share);
    slope = max((standsAt(seen + h, far, share) - now) / h, .05);
    seen = clamp(seen - (now - stands) / slope, mix(seen, least, .7), 1.2 * ASIDE);
  }
  gain = min(sin(seen) / max(abs(sin(stands)), 1e-4) / slope, BRIGHTENS);
  return seen;
}
// On the way out the sky is seen through a window that opens. How far it is drawn together there: never so far that all
// of it would be in the window, where its stars ran together into a white disc. Once it is open, the sky is drawn apart
// a little, for a band as large as it should be over the archive.
const float HALF_TURN = 3.14159265, TIGHTEST = .75, WIDEST = ${WIDEST.toFixed(3)};
float narrow(float half_) { return mix(TIGHTEST, WIDEST, smoothstep(0., HALF_TURN, half_)); }
// Its rim is no cut: from this share of it outwards the stars go out, or it would look like a disc that hangs there.
const float RIM = .55;
float inside(float seen, float half_) { return 1. - smoothstep(RIM * half_, half_, seen); }
float throughWindow(float seen, float share) { return 2. * atan(tan(.5 * seen), share); }
float inWindow(float stands, float share) { return 2. * atan(share * tan(.5 * stands)); }
`;

/**
 * Turns the ray of a pixel to where its light has come from, and tells how the sky is drawn out there. The light along it
 * (march.ts) and the grain the picture gives that (unfolded.ts) both use it: bent in two ways, they would slide apart
 * while the lens flies, and the grain would flicker.
 */
export const BENT = /* glsl */ `
// the ray
vec3 d;
// how wide a pixel is in the sky, as an angle: gravity draws some of the sky together
float pixel;
// Where gravity draws the sky out, 0 to 1: a little, and there the light is told by its stars alone, for the glow between
// them would be brush strokes; and into an arc.
float arcs = 0., drawn = 0., longer = 1.;
// Where the sky is drawn out about the hole, its stars stand in rings round that: how far round, and how far from the
// hole they are in the sky itself. Drawn where they are, they would be long thin cells, of dashes or of nothing.
vec2 ringAt = vec2(0.);
vec3 ringRound = vec3(0.), ringOut = vec3(0.);
float ringAcross = 1., ringSlope = 1.;
// undoes what gravity does to a step in the sky
mat3 straight = mat3(1.);
// a pixel of the picture is never taken for more than so many pixels of the sky
const float MOST = 60.;
// What is drawn out is read as wide as it is long, and then some: marks as thin as a pixel would be brush strokes.
const float LONGER = 2.4;
// What a step in the sky was before gravity drew it out so: along the way from the axis, and round that.
mat3 undone(vec3 axis, vec3 side, float sine, float cosine, float stands, vec2 stretch) {
  vec3 over = cross(axis, side);
  return outerProduct(side * cosine - axis * sine, side * cos(stands) - axis * sin(stands)) / stretch.x + outerProduct(over, over) / stretch.y;
}
// Turns the ray to where its light has come from.
void turned(vec3 axis, float sine, float cosine, float stands, float slope) {
  if (sine < 1e-6) return;
  vec3 side = (d - axis * cosine) / sine, over = cross(axis, side);
  float s = sin(stands), c = cos(stands), across = s / sine;
  vec2 stretch = max(abs(vec2(slope, across)), 1e-3);
  pixel *= clamp(max(stretch.x, stretch.y), .25, MOST);
  float round_ = min(stretch.x, stretch.y) / max(stretch.x, stretch.y);
  arcs = smoothstep(.5, .16, round_);
  // the second picture of the sky, on the far side of the ring, is told by its stars much sooner
  drawn = smoothstep(.88, .5, round_);
  vec3 ahead = normalize(cross(axis, vec3(0., 0., 1.)));
  ringAt = vec2(atan(dot(side, cross(axis, ahead)), dot(side, ahead)), stands);
  ringRound = over;
  ringOut = side * cosine - axis * sine;
  ringAcross = sine;
  ringSlope = stretch.x;
  longer = 1. + (LONGER / max(round_, .08) - 1.) * smoothstep(.9, .5, round_);
  straight = undone(axis, side, sine, cosine, stands, vec2(slope < 0. ? -stretch.x : stretch.x, across < 0. ? -stretch.y : stretch.y));
  d = axis * c + side * s;
}
// what the hole lets through here
float open_ = 1.;
void bendAtHole() {
  float cosine = dot(d, uHole.xyz), sine = length(cross(d, uHole.xyz));
  if (cosine <= 0.) return;
  float b = passesAt(sine, uHole.w), wide = pixel * uHole.w;
  open_ = smoothstep(EDGE - .6 * wide, EDGE + .6 * wide, b);
  if (open_ <= 0.) return;
  float seen = atan(sine, cosine), h = max(.5 * pixel, 1e-5), stands = standsAt(seen, uHole.w, 1.);
  turned(uHole.xyz, sine, cosine, stands, (standsAt(seen + h, uHole.w, 1.) - stands) / h);
}
`;
