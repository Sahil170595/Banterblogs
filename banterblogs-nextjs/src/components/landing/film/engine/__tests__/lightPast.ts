// Light past a black hole, step by step: u'' + u = 3/2 u², where u is the radius of the hole over the distance from its
// middle. Slow and exact, to hold the quick formulas of sagittarius.ts and lensing.ts against.

const { PI, abs, asin, cos, hypot, atan2, sin, sqrt } = Math;

const STEP = 2e-3;
/** light that has gone round this often, in radians, falls in */
const ROUNDS = 40;
/** as good as endlessly far, in radii of the hole */
const FAR_OFF = 1e6;
/** each halving gains one more binary place */
const HALVINGS = 30;

const pull = (u: number): number => 1.5 * u * u - u;

/**
 * Follows light back from an eye that stands still `far` radii off, seen at this angle from the way to the hole. Gives
 * how far round the hole it has gone when it is `until` radii off on its way out, or null if it comes from the hole or
 * passes farther off than that. isBefore: when it is so far off on its way in, which it may also be before it falls in.
 */
function follow(seen: number, far: number, until: number, isBefore = false): number | null {
  const end = 1 / until;
  let [u, v] = [1 / far, ((cos(seen) / sin(seen)) * sqrt(1 - 1 / far)) / far];
  for (let turned = 0; turned < ROUNDS; turned += STEP) {
    const h = STEP / 2;
    const [a, p] = [v, pull(u)];
    const [b, q] = [v + h * p, pull(u + h * a)];
    const [c, r] = [v + h * q, pull(u + h * b)];
    const [d, s] = [v + STEP * r, pull(u + STEP * c)];
    const next = u + (STEP / 6) * (a + 2 * b + 2 * c + d);
    if (isBefore && next >= end) return turned + (STEP * (end - u)) / (next - u);
    if (next >= 1) return null;
    // it never came so near
    if (v < 0 && u < end) return null;
    // on so short a way it is a parabola
    if (v < 0 && next <= end) return turned + (2 * (end - u)) / (v - sqrt(v * v + 2 * p * (end - u)));
    v += (STEP / 6) * (p + 2 * q + 2 * r + s);
    u = next;
  }
  return null;
}

/** At what angle the star stands whose light is seen at this one; null: there is only the hole. */
export function sourceOf(seen: number, far: number): number | null {
  const round = follow(seen, far, Infinity);
  return round === null ? null : PI - round;
}

function halve(low: number, high: number, isLow: (at: number) => boolean): number {
  let [from, to] = [low, high];
  for (let i = 0; i < HALVINGS; i++) {
    const at = (from + to) / 2;
    if (isLow(at)) from = at;
    else to = at;
  }
  return (from + to) / 2;
}

/** Half the angle the hole is seen under. */
export const shadowOf = (far: number): number => halve(1e-6, PI - 1e-6, (seen) => sourceOf(seen, far) === null);

/** At what angle a star is seen that stands at this one. Less than 0: its image on the other side of the hole. */
export const imageOf = (stands: number, far: number): number =>
  halve(1e-6, PI - 1e-6, (seen) => (sourceOf(seen, far) ?? -Infinity) < stands);

/** How much more of the sky a small patch covers whose image is seen at this angle than it would without the hole. */
export function brightnessAt(seen: number, far: number): number {
  const h = 1e-4;
  const [near, at, beyond] = [seen - h, seen, seen + h].map((angle) => sourceOf(angle, far) ?? NaN);
  return (sin(seen) * 2 * h) / (abs(sin(at)) * abs(beyond - near));
}

/** How far light is bent that comes from far, passes at `b` and goes on to far. */
export function bendOf(b: number): number {
  const seen = asin((b * sqrt(1 - 1 / FAR_OFF)) / FAR_OFF);
  return seen - (sourceOf(seen, FAR_OFF) ?? -Infinity);
}

/** A star that is `off` radii from the hole and is seen at this angle: where it really stands, and how far from the eye. */
export function starAt(seen: number, far: number, off: number): { stands: number; along: number; away: number } | null {
  const round = follow(seen, far, off);
  if (round === null) return null;
  const [along, aside] = [far - off * cos(round), off * sin(round)];
  return { stands: atan2(aside, along), along, away: hypot(along, aside) };
}

/**
 * How far round the hole a grain is, from the way to the eye, that is `off` radii from the hole and is seen at this
 * angle: behind the hole or beside it, or before it. More than half a turn: by light that went round the other side.
 */
export const roundAt = (seen: number, far: number, off: number, isBefore: boolean): number | null => follow(seen, far, off, isBefore);
