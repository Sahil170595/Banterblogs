import type { FilmTier } from '../types';

// Adaptive resolution. A ladder of two fractions of the best: how finely the
// light between the stars is worked out, and the pixels of the whole picture.
// That light is soft, and the stars and the machines before it stay sharp, so it
// goes first: that remakes one texture and hardly shows. The pixels remake every
// target, and what is gone shows, so they wait for a moment of rest or for real
// need. The canvas keeps all of them, and the last pass draws over the whole of
// it: a new size of the canvas holds the page until the GPU has drawn all that it
// was sent, which took an Intel laptop 90 to 240 ms. No step is taken unless it is
// expected to pay: each one teaches how much of a frame here grows with the area
// of the glow. Where a step up took too much time it is tried again, each time
// after twice as long, so the picture goes back and forth ever less.

const { abs, max, min, sqrt } = Math;

type Rung = readonly [glow: number, pixels: number];

export const LADDERS: Record<FilmTier, readonly Rung[]> = {
  high: [
    [1, 1],
    [0.8, 1],
    [0.65, 1],
    [0.52, 1],
    [0.56, 0.85],
    [0.56, 0.75],
  ],
  low: [
    [1, 1],
    [0.84, 1],
    [0.7, 1],
    [0.58, 1],
    [0.6, 0.9],
    [0.6, 0.8],
    [0.6, 0.7],
  ],
};
/**
 * ms a frame may take while the picture moves, and at rest, and what it may be expected to take for the picture at rest to
 * be sharpened. That has to be well over a frame of a screen of 60 a second: such a screen never says how much less a fast
 * GPU would need, and a step up is expected to take up to two fifths more.
 */
const BUDGETS: Record<FilmTier, { move: number; rest: number; rise: number }> = {
  high: { move: 17.6, rest: 17.6, rise: 24 },
  low: { move: 23.5, rest: 27, rise: 27 },
};

/** The rung to hold while scrolling, unless frames are very late: anything further down shows. */
const GLIDE = 3;
/** How many times over its budget a frame is late, very late, and far too late. */
const LATE = 1.07;
const VERY_LATE = 1.25;
const FAR_LATE = 1.5;
/** How late a moving picture must be to lose pixels: it shows, and saves about a sixth of a frame. */
const TOO_LATE = 1.7;
/** A step must be expected to bring a frame down to this share of what it takes. */
const PAYS = 0.95;
/** frames to judge a rung by */
const WARMUP = 12;
/** ms at rest before the picture is sharpened again */
const RESTED = 700;
/** ms after a step during which frame times say nothing */
const STEP_SETTLES = 150;
/**
 * If a picture at rest is late within so many ms of being sharpened, there was no time for that; later it is something else.
 * And after so many it may be tried once more there, for it may have been another program that took the time. If not, after
 * twice as many.
 */
const PROVEN = 10_000;
const TRIES_AGAIN = 60_000;
/**
 * A screen of 48 or 50 a second has each frame wait for it, and that is no fault of the GPU. It shows in the frames
 * themselves: all of the last ones are as long as the shortest, but for this share. The GPU's own time never fits the
 * screen's so well: some of its frames wait one turn and some two. Slower than so many ms it is taken for the GPU, even
 * where it is a screen of 30 a second: the two look the same. One frame that is this much shorter tells of another screen.
 */
const ALL_ALIKE = 1.02;
/** ms: Safari tells the time in whole ones, so there two frames that are alike may be so far apart. */
const ROUNDED = 1;
const SLOWEST_SCREEN = 1000 / 47;
const QUICKER = 0.95;
/** ms to a frame on the screen the budgets were made for: a slower one gets as much more */
const USUAL_SCREEN = 1000 / 60;
/** A frame this long (ms) was held up by something else. */
const HELD_UP = 200;
/**
 * Unless it is the third in a row: then it is the GPU that is slow. Two can be one stall and what it left behind, and a fast
 * GPU taken down for those might stay down, because a screen of 60 a second does not show how much time it has left.
 */
const SLOW_FROM = 3;
/** How fast the running mean follows, once it has its frames. */
const FOLLOWS = 0.09;

/** The share of a frame that grows with the area of the glow: as it is all through the film, and the limits of what a step can teach. */
const SHARE = { most: 0.75, usual: 0.4, least: 0.1 };
/** How far along the film what a step taught holds, in u. */
const LESSON_HOLDS = 0.5;

/** Pixels of a canvas on a small GPU, and the most to a CSS pixel; a canvas of fewer than SMALL may use as many. */
const MOST_PIXELS = 1.4e6;
const MOST_DENSITY = 1.5;
const SMALL_CANVAS = 5e5;
/** A picture is never drawn with fewer than this to a CSS pixel. */
const LEAST_DENSITY = 0.6;

/** In u a second. In a hard fling nobody can see the glow, so it is as coarse as it ever gets, and no frame is late. */
const FLING = { over: 6, until: 3 };

/** The pixels to a CSS pixel that this canvas gets at best. */
export function bestDensity(device: number, high: boolean, width: number, height: number): number {
  const area = width * height;
  return min(device, high || area < SMALL_CANVAS ? MOST_DENSITY : min(1, sqrt(MOST_PIXELS / area)));
}

export interface ResolutionOptions {
  tier: FilmTier;
  /** pixels to a CSS pixel; given, nothing adapts */
  density?: number;
}

export interface FrameReport {
  /** since the frame before */
  ms: number;
  /** the time now, in ms */
  now: number;
  u: number;
  isMoving: boolean;
}

/** Where in the film a rung took too long, and until when it is not to be tried there. */
interface TooFine {
  u: number;
  until: number;
  /** ms from when it took too long until then */
  wait: number;
}

/** What was so before the last step, to see what the step brought. */
interface Trial {
  mean: number;
  rung: number;
  u: number;
}

export class Resolution {
  /** the film moves too fast to be looked at */
  isFlung = false;
  /** pixels of the picture to a CSS pixel */
  density: number;
  private rung = 0;
  private best = 1;
  private cap = Infinity;
  private readonly ladder: readonly Rung[];
  private mean = 0;
  private samples = 0;
  /** how many frames in a row, up to the last one, took longer than HELD_UP */
  private heldUp = 0;
  /** no judging before this time, nor sharpening before that */
  private judgesFrom = Infinity;
  private sharpensFrom = 0;
  private trial: Trial | null = null;
  private lesson = { u: -Infinity, share: 0 };
  /** by rung: one try often fails on two of them, one after the other */
  private tooFine: (TooFine | undefined)[] = [];
  /** when the last step was taken, if that was one up */
  private roseAt = -Infinity;
  /** ms from one frame to the next that are the screen's doing, where that is slower than the usual one */
  private turn = 0;
  /** the shortest and the longest frame since the last WARMUP began, and how many there were */
  private seen = { least: Infinity, most: 0, count: 0 };

  constructor(private readonly options: ResolutionOptions) {
    this.ladder = LADDERS[options.tier];
    this.density = options.density ?? 1;
  }

  /** Pixels to a CSS pixel of the canvas. Those of the picture are fewer on the lower rungs. */
  get canvasDensity(): number {
    return this.options.density ?? this.densityOf(0);
  }

  /** The solid world is drawn finer than the picture only while the picture has all its pixels. */
  get isFull(): boolean {
    return this.ladder[this.rung][1] === 1;
  }

  /** How finely the glow is worked out on this rung. */
  get glow(): number {
    return this.ladder[this.rung][0];
  }

  /** Frame times mean something from now on: before, machines were being unpacked. */
  startJudging(from: number): void {
    this.judgesFrom = from;
  }

  /** The canvas has another size, and what was learnt says nothing about it; `best` is what bestDensity() makes of it, and `cap` what its owner allows. */
  fit(best: number, cap = Infinity): void {
    this.tooFine = [];
    // the rungs share out what is allowed, or a step down could bring more pixels
    this.best = min(best, cap);
    this.cap = cap;
    if (this.options.density === undefined) this.density = this.densityOf(this.rung);
  }

  /** Looks at one frame and may take a step. True if the density changed, which remakes every target. */
  judge({ ms, now, u, isMoving }: FrameReport): boolean {
    if (this.options.density !== undefined || now < this.judgesFrom) return false;
    this.heldUp = ms > HELD_UP ? this.heldUp + 1 : 0;
    if (this.heldUp > 0 && this.heldUp < SLOW_FROM) return false;
    this.watchScreen(ms);
    this.mean += (min(ms, (this.mean || ms) * 2) - this.mean) * max(FOLLOWS, 1 / ++this.samples);
    if (isMoving) this.sharpensFrom = now + RESTED;
    if (this.samples < WARMUP) return false;
    this.learn(u);
    const { ladder, rung, mean } = this;
    const { rise, ...budget } = BUDGETS[this.options.tier];
    const slower = max(1, this.turn / USUAL_SCREEN);
    const allowed = max(isMoving ? budget.move : budget.rest, this.turn && budget.move * slower);
    const late = mean / allowed;
    const share = this.shareAt(u);
    const coarser = ladder[rung + 1];
    if (late > LATE && coarser) {
      if (!isMoving && now - this.roseAt < PROVEN) this.tookTooLong(rung, u, now);
      if (isMoving && rung >= GLIDE && late < VERY_LATE) return false;
      const samePixels = coarser[1] === ladder[rung][1];
      if (samePixels && this.cost(rung + 1, share) < PAYS) {
        const two = late > FAR_LATE && ladder[rung + 2]?.[1] === coarser[1];
        return this.step(two ? rung + 2 : rung + 1, now, u);
      }
      const fewerPixels = ladder.findIndex(([, pixels], i) => i > rung && pixels < ladder[rung][1]);
      if (fewerPixels > 0 && (!isMoving || late > TOO_LATE)) return this.step(fewerPixels, now, u);
      return false;
    }
    // a rung that has held for so long is not too fine any more, whatever it was before
    if (now - this.roseAt > PROVEN && this.roseAt > -Infinity) this.tooFine.length = min(this.tooFine.length, rung);
    const mayRise = rung > 0 && !this.isTooFine(rung - 1, u, now) && (now > this.sharpensFrom || rung > GLIDE);
    if (mayRise && mean * this.cost(rung - 1, share) < (isMoving ? allowed : rise * slower)) return this.step(rung - 1, now, u);
    return false;
  }

  /** How finely the glow is worked out at this speed, in u a second. */
  glowAt(speed: number): number {
    if (this.options.density !== undefined) return this.glow;
    this.isFlung = speed > (this.isFlung ? FLING.until : FLING.over);
    return this.isFlung ? min(...this.ladder.map(([glow]) => glow)) : this.glow;
  }

  private densityOf(rung: number): number {
    return min(this.cap, max(LEAST_DENSITY, this.best * this.ladder[rung][1]));
  }

  private glowArea(rung: number): number {
    const [glow, pixels] = this.ladder[rung];
    return (glow * pixels) ** 2;
  }

  /** What a frame on that rung is expected to take, as a share of what it takes now. */
  private cost(rung: number, share: number): number {
    const { ladder } = this;
    const lit = (share * this.glowArea(rung)) / this.glowArea(this.rung);
    return lit + (1 - share) * (ladder[rung][1] / ladder[this.rung][1]) ** 2;
  }

  /** Sharpened as far as that it was late here a moment ago: the picture would go back and forth. */
  private isTooFine(rung: number, u: number, now: number): boolean {
    return this.tooFine.some((one, r) => one && rung <= r && now < one.until && abs(u - one.u) < LESSON_HOLDS);
  }

  private tookTooLong(rung: number, u: number, now: number): void {
    const before = this.tooFine[rung];
    const wait = before && abs(u - before.u) < LESSON_HOLDS ? 2 * before.wait : TRIES_AGAIN;
    this.tooFine[rung] = { u, until: now + wait, wait };
  }

  private shareAt(u: number): number {
    return abs(u - this.lesson.u) < LESSON_HOLDS ? this.lesson.share : SHARE.usual;
  }

  /** Whether the frames come as the screen lets them, and how often that is, if it is a slow one. */
  private watchScreen(ms: number): void {
    if (ms < this.turn * QUICKER) this.turn = 0;
    const { seen } = this;
    seen.least = min(seen.least, ms);
    seen.most = max(seen.most, ms);
    if (++seen.count < WARMUP) return;
    const areAlike = seen.most <= max(seen.least * ALL_ALIKE, seen.least + ROUNDED);
    if (areAlike && seen.least > USUAL_SCREEN * ALL_ALIKE && seen.most < SLOWEST_SCREEN) this.turn = seen.least;
    this.seen = { least: Infinity, most: 0, count: 0 };
  }

  /** At rest and not as fine as it gets, and nothing says that there is no time for more: it needs every frame to find out. */
  isWaiting(u: number, now: number): boolean {
    return this.options.density === undefined && this.rung > 0 && !this.isTooFine(this.rung - 1, u, now);
  }

  /** What the last step brought says how much of a frame the glow takes. */
  private learn(u: number): void {
    const { trial } = this;
    if (!trial) return;
    this.trial = null;
    if (abs(u - trial.u) >= LESSON_HOLDS / 2) return;
    const area = this.glowArea(this.rung) / this.glowArea(trial.rung);
    const share = (this.mean / trial.mean - 1) / (area - 1);
    // sharper, and no frame took longer: it is the screen they wait for, and that says nothing about the glow
    if (this.rung < trial.rung && share < SHARE.least) return;
    this.lesson = { u, share: max(SHARE.least, min(SHARE.most, share)) };
  }

  private step(rung: number, now: number, u: number): boolean {
    this.trial = { mean: this.mean, rung: this.rung, u };
    this.roseAt = rung < this.rung ? now : -Infinity;
    this.rung = rung;
    const density = this.densityOf(rung);
    const isRemade = abs(density - this.density) > 0.01;
    if (isRemade) {
      this.density = density;
      // everything is remade, so the two frame times say nothing about the glow
      this.trial = null;
    }
    this.mean = 0;
    this.samples = 0;
    this.judgesFrom = now + STEP_SETTLES;
    return isRemade;
  }
}
