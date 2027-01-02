// How often a film at rest is drawn. Nothing in it moves then but the
// stars and what drifts by itself, and that looks alike at sixty frames a second and at
// two hundred and forty. The fast screen's other frames only heat the GPU.

/**
 * Least ms between two frames at rest: 60 a second on a screen of 240 or 120, 72 on one of 144. Every frame of a slower
 * screen comes later than this, so there none is left out.
 */
const GAP = 13;
/**
 * ms a picture is at rest before frames are left out. The resolution rises again by then, which it does on the evidence
 * of frames that come as fast as they can (resolution.ts).
 */
const SETTLES = 2000;

export class Repose {
  /** Frames were left out before this one, so the time it took to come says nothing about the GPU. */
  hasSkipped = false;
  private since: number | null = null;

  /** Whether the frame at `now` is left out. `last`: when the one before was drawn. */
  skips(now: number, last: number, isAtRest: boolean): boolean {
    this.since = isAtRest ? (this.since ?? now) : null;
    const skips = this.since !== null && now - this.since > SETTLES && now - last < GAP;
    this.hasSkipped ||= skips;
    return skips;
  }
}
