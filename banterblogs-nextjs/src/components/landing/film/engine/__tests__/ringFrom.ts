import { shadowFrom, standsAt } from '../galaxy/sagittarius';

/** The angle at which a star right behind the hole is drawn out into a ring, from so far off: never more than a right one here. */
export function ringFrom(far: number): number {
  let [low, high] = [shadowFrom(far) * 1.0001, Math.PI / 2];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (standsAt(middle, far) < 0) low = middle;
    else high = middle;
  }
  return low;
}
