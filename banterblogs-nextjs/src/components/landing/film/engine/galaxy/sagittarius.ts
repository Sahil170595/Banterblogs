// Sagittarius A*, the black hole in the middle of the galaxy, as light passes it. Lengths are in its own radii, and the
// eye stands still. How far light is bent is worked out from general relativity, and kept here as fits to those
// integrals: good to a fiftieth of a degree.

const { PI, abs, asin, cos, exp, log, max, min, sin, sqrt } = Math;

/** Light aimed closer to the middle than this falls in: what is seen of the hole is a black disc of this size. */
export const EDGE = sqrt(27) / 2;
/** This near, light can go round the hole for ever. Nearer still, whatever lies ahead is black. */
export const ROUND = 1.5;
/** Close by the edge light goes round and round: the bend grows as -(1 + RIM (1 - x)) ln(1 - x) there, with x = EDGE / b. */
export const RIM = 5 / 18;
/** To that comes x (F0 + F1 x + F2 x² + F3 x³). The first is known: light that passes far off is bent by 2 / b. */
export const BEND_FIT = [2 / EDGE - 1 - RIM, 0.08805554, -0.02818516, 0.04761797] as const;
/**
 * Of the angle that light turns through about the hole, what lies between the eye and the nearest point is the sum of
 * 1 / c + s (W0 + W1 (s + c) + W2 s c) over all angles from 0 to the one it is seen at: s is x times the sine of the
 * angle, c the root of 1 - s².
 */
export const WAY_FIT = [0.759204, -0.374822, 0.160597] as const;
/** The three places that sum is taken at, and what each counts. */
export const GAUSS = { at: [0.5 - sqrt(0.15), 0.5, 0.5 + sqrt(0.15)], count: [5 / 18, 8 / 18, 5 / 18] } as const;
/** Radii of the hole to one unit of the galaxy. In truth it is a million times smaller: nobody could fly up to it in one scroll. */
export const RADII = 2500;

/** By how much light is bent, in radians, that comes from far, passes at `b` and goes on to far. */
export function bendAt(b: number): number {
  const x = EDGE / b;
  return x * BEND_FIT.reduceRight((sum, c) => sum * x + c, 0) - (1 + RIM * (1 - x)) * log(1 - x);
}

/** Light that runs at an angle with this sine to the way to the hole, `far` radii off it: how near the hole it would pass, were it not bent. */
const passesAt = (sine: number, far: number): number => (far * sine) / sqrt(1 - 1 / far);

/** Of the angle that light turns through about the hole, what lies between this far off, where it is seen, and the nearest point. */
function onTheWay(seen: number, b: number): number {
  const [w0, w1, w2] = WAY_FIT;
  return (
    seen *
    GAUSS.at.reduce((sum, at, i) => {
      const s = min(EDGE / b, 1) * sin(seen * at);
      const c = sqrt(1 - s * s);
      return sum + GAUSS.count[i] * (1 / c + s * (w0 + w1 * (s + c) + w2 * s * c));
    }, 0)
  );
}

/** Light seen at this angle from the way to the hole: at what angle its star stands. Less than 0: on the other side. */
export function standsAt(seen: number, far: number): number {
  const b = passesAt(sin(seen), far);
  return onTheWay(seen, b) - bendAt(b);
}

/** Light no nearer to the edge than this share of it counts as passing: at the edge itself it would go round for ever. */
const PASSES = 1.000001;
/** Steps to find how light goes from a star to the lens, and how far apart two ways are that tell which one is next. */
const FINDS = { steps: 6, by: 0.004, steepest: 14, least: 0.2 } as const;
/** no star is ever so much brighter for the hole: right behind it there would be no end to that */
const BRIGHTENS = 16;

export interface Image {
  /** the angle at which the lens sees the star, from the way to the hole */
  seen: number;
  /** and at which that light leaves the star, from the way out of the hole */
  leaves: number;
  /** how much brighter it is than without the hole */
  gain: number;
}

/**
 * A star that is near the hole itself, or goes round it: there its own distance counts, and no rule of thumb will do.
 * It is `off` radii from the hole, and `stands` is the angle there from what is right behind the hole: 0 behind it, a
 * half turn before it. Less than 0: its second image, by the light that goes round the other side.
 *
 * Light between the two is told by the angle it makes with the way out of the hole where it is as far off as the nearer
 * of them: from 0, straight from one to the other, up to where it would fall in. How far round the hole it goes then
 * grows all along. t: of that range all but e^-t is used up, over which it grows nearly evenly.
 */
export function seenNear(stands: number, off: number, far: number): Image {
  const [near, farther] = [min(off, far), max(off, far)];
  const most = PI - asin(min(EDGE / passesAt(1, near), 1));
  const beside = (b: number) => asin(min(b / passesAt(1, farther), 1));
  const wayBy = (t: number) => {
    const angle = most * (1 - exp(-t));
    const isPast = angle > PI / 2;
    const b = max(passesAt(sin(angle), near), isPast ? EDGE * PASSES : 0);
    const way = onTheWay(beside(b), b);
    return { angle, b, round: isPast ? way + onTheWay(PI - angle, b) - bendAt(b) : PI - onTheWay(angle, b) + way };
  };
  let t = max((0.6 * (PI - stands)) / most, 0.02);
  for (let i = 0; i < FINDS.steps; i++) {
    const { round } = wayBy(t);
    const slope = min((wayBy(t + FINDS.by).round - round) / FINDS.by, -FINDS.least);
    t = min(max(t - (round - stands) / slope, 0.3 * t), FINDS.steepest);
  }
  const [way, next] = [wayBy(t), wayBy(t + FINDS.by)];
  const slope = max(abs((next.round - way.round) / max(next.angle - way.angle, 1e-9)), 0.05);
  const isBefore = off < far;
  const seen = isBefore ? beside(way.b) : PI - way.angle;
  const leaves = isBefore ? way.angle : PI - beside(way.b);
  // of the light it sends into a small angle, how much arrives, against what would without the hole
  const spread = isBefore ? passesAt(1, off) / (passesAt(1, far) * max(cos(seen), 0.05)) : 1 / max(cos(beside(way.b)), 0.05);
  const away2 = far ** 2 + off ** 2 + 2 * far * off * cos(stands);
  const gain = min((sin(seen) * spread * away2) / (off ** 2 * max(abs(sin(stands)), 1e-3) * slope), BRIGHTENS);
  return { seen, leaves, gain };
}

/** Half the angle that the black disc is seen under from `far` radii off. */
export function shadowFrom(far: number): number {
  const half = asin(min((EDGE * sqrt(max(1 - 1 / far, 0))) / far, 1));
  return far < ROUND ? PI - half : half;
}

/** The other way round: from how many radii off the black disc is seen under this half angle. */
export const farFor = (shadow: number): number => (3 * cos((PI / 2 + shadow) / 3)) / sin(shadow);
