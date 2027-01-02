import type * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import type { PageWindow } from '../../rollCallRoom';
import { Spring, span } from '../kit';
import type { FilmFrame } from '../types';
import type { Arrival } from './dressing';
import type { Round } from './galaxy/orbits';
import type { Hole } from './hole/hole';
import type { Pace } from './pace';
import { Picture, type Moment } from './picture';
import { Plates } from './plates';
import { Repose } from './repose';
import { bestDensity, type Resolution } from './resolution';
import type { Stage } from './stage';
import { FILM_END, type TimedAct } from './timeline';

// The film's own time: where the page wants it, where it is, and which frames
// have to be drawn at all.

const { abs, floor, max, min } = Math;

/** seconds the picture takes to catch up with the scroll */
const SMOOTH = 0.34;
/** Ambient time starts here. */
const TIME_ZERO = 8;
/** seconds: one frame where none came before, and the longest that one may count for */
const ONE_FRAME = 1 / 60;
const LONGEST_FRAME = 0.1;
/** A picture that does not move at all is finished after so many frames. */
const REFINED = 24;
/** in u: closer than this the picture is where it was; and closer than this what is left of a glide is not seen */
const SAME_PLACE = 1e-5;
const ALL_BUT_THERE = 1e-3;
/** u a second; slower than this the picture counts as standing */
const STANDS_BELOW = 0.12;
/** u a second above which the picture counts as moving, when frame times are judged */
const MOVES = 0.03;
/** seconds the lights of a machine take to come up, once it is in */
const LIGHTS_RISE = 0.9;
/** seconds after which they are up for certain */
const LONG_LIT = 9;
/** The picture that is on the page before the film shows the machines of the first act, up to here. */
const SHOWN_BY_STILL = 0.12;

export interface LoopOptions {
  renderer: THREE.WebGLRenderer;
  hole: Hole;
  stage: Stage;
  pace: Pace;
  resolution: Resolution;
  high: boolean;
  still: boolean;
  /** the page already shows what the film begins with, its machines lit */
  startsLit: boolean;
  /** seconds at which ambient time stands */
  time?: number;
  /** the furthest the camera may go before more of the film is in (readiness.ts) */
  limit: () => number;
  onFrame: (frame: FilmFrame) => void;
  /** A frame could not be drawn. The loop has stopped: every frame after it would fail as well. */
  onError: (error: unknown) => void;
}

/** A new size of the canvas, in CSS pixels, and the most pixels to one of them. */
interface Size extends PageWindow {
  most?: number;
}

export class Loop {
  readonly picture: Picture;
  readonly pointer = { x: 0, y: 0 };
  /** what the reader does to the archive */
  readonly plates = new Plates();
  /** the position last drawn */
  drawnAt = -1;
  frames = 0;
  /** for how many frames the picture has been standing */
  stood = 0;

  private isRunning = false;
  /** seconds of ambient time that have gone by */
  private clock = 0;
  /** when the frame before was drawn, in ms; 0 where there was none */
  private last = 0;
  private goal = 0;
  /** goes to the goal at once, instead of gliding there */
  private leaps = true;
  private isPaused = false;
  /** what is drawn is out of date, wherever the camera is */
  private isDirty = true;
  /** the next frame also draws what it does not need */
  private rehearses = false;
  private readonly spring = new Spring(0, SMOOTH);
  private readonly repose = new Repose();
  /** where the pointer was in the frame before */
  private readonly pointed = { x: 0, y: 0 };
  /** when each machine came in, by the film's clock */
  private readonly arrivals = new Map<string, number>();
  private width = 1;
  private height = 1;
  private queried?: number;
  /** asked for since the last frame */
  private asked: Size | null = null;

  constructor(private readonly options: LoopOptions) {
    const { hole, stage, renderer, high, still, time } = options;
    // stills and clips are what is shown where nobody can pick a plate
    this.plates.isOffered = !still;
    const frozen = time !== undefined;
    this.picture = new Picture({
      hole,
      stage,
      high,
      still,
      frozen,
      shadowMap: renderer.shadowMap,
      risen: ({ id }: TimedAct) => {
        const since = this.arrivals.get(id);
        if (since === undefined) return 0;
        return still || frozen ? 1 : span(this.clock, since, since + LIGHTS_RISE);
      },
    });
  }

  /* ---- what the page asks for */

  setTarget(u: number): void {
    this.goal = max(0, min(FILM_END, u));
  }
  jump(u: number): void {
    this.setTarget(u);
    this.leaps = true;
  }
  setPaused(isPaused: boolean): void {
    this.isPaused = isPaused;
    this.isDirty = true;
  }
  light(id: SystemId | null): void {
    this.picture.spotlight.point(id);
    this.isDirty = true;
  }

  /**
   * Takes effect in the next frame. A canvas is emptied by its new size, and the browser reports sizes after the frame is
   * drawn, so taking it at once would put a black frame on the screen for every step of a dragged window.
   */
  resize(width: number, height: number, most?: number, queried?: number): void {
    this.asked = { width: max(1, width), height: max(1, height), most, queried };
    // nothing is on the canvas yet, and the hole is compiled at the size it has
    if (this.frames === 0) this.takeSize();
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.last = 0;
    this.options.renderer.setAnimationLoop(this.step);
  }
  stop(): void {
    this.isRunning = false;
    this.options.renderer.setAnimationLoop(null);
  }

  /* ---- what comes in */

  addMachine({ id, rig }: Arrival): void {
    if (id === 'archive') {
      this.picture.addArchive(rig);
      this.plates.take(rig.plates, rig.root.matrixWorld);
      this.rehearses = true;
    } else {
      this.picture.addMachine(id, rig);
      // the still on the page shows it lit; and while time stands its lights would never come up
      const isShownLit = this.options.startsLit && (this.goal < SHOWN_BY_STILL || this.isPaused);
      this.arrivals.set(id, isShownLit ? this.clock - LONG_LIT : this.clock);
    }
    this.isDirty = true;
  }

  /* ---- one frame */

  /** Draws this moment now, outside the loop. */
  probe(u: number, time: number, velocity: number, skyTime: number, round?: Round): void {
    this.takeSize();
    this.draw({ u, time, skyTime, round, velocity, stood: 0, rehearses: false });
  }

  private draw(moment: Omit<Moment, 'pointer' | 'plates' | 'isFlung'>): void {
    const { renderer, resolution } = this.options;
    const { pointer, plates } = this;
    renderer.info.reset();
    plates.pose(moment.u, moment.time);
    this.picture.draw({ ...moment, pointer, plates, isFlung: resolution.isFlung });
  }

  private readonly step = (now: number): void => {
    const { pace, onError, resolution } = this.options;
    const mayRest = this.isAtRest && !resolution.isWaiting(this.spring.value, now);
    if (pace.isHeld || this.repose.skips(now, this.last, mayRest)) return;
    const release = pace.waitingNow();
    try {
      this.advance(now);
    } catch (error) {
      this.stop();
      onError(error);
    } finally {
      release();
    }
  };

  /** Nothing moves but what drifts by itself, and nobody has asked for anything since the last frame. */
  private get isAtRest(): boolean {
    const { spring, pointer, pointed, plates, picture, options } = this;
    const { pace, limit } = options;
    const isThere = abs(min(this.goal, limit()) - spring.value) < ALL_BUT_THERE && abs(spring.velocity) < MOVES;
    const isAsked = this.isDirty || this.rehearses || this.asked !== null || pace.isAwaited;
    const isTouched = pointer.x !== pointed.x || pointer.y !== pointed.y || plates.isRestless || picture.spotlight.isRestless;
    return isThere && !isAsked && !isTouched && this.stood > REFINED;
  }

  private advance(now: number): void {
    const { pace, time, still } = this.options;
    this.takeSize();
    if (pace.interrupted) this.last = 0;
    pace.interrupted = false;
    const dt = this.last ? min(LONGEST_FRAME, (now - this.last) / 1000) : ONE_FRAME;
    if (this.last && !this.repose.hasSkipped) this.judge(now - this.last, now);
    this.repose.hasSkipped = false;
    this.last = now;
    Object.assign(this.pointed, this.pointer);
    if (!this.isPaused) this.clock += dt;
    this.follow(dt);
    this.plates.step(dt);
    this.picture.spotlight.step(dt);
    this.isDirty ||= this.plates.flight.isUnderway;
    const u = max(0, min(FILM_END, this.spring.value));
    const velocity = still ? 0 : this.spring.velocity;
    const { params } = this.options.hole;
    const glow = this.options.resolution.glowAt(abs(velocity));
    // one that stands still is drawn once more then, or it would stay as coarse as it was on the way
    const isOutOfDate = glow !== params.glow;
    params.glow = glow;
    if (!this.isDue(u, velocity) && !isOutOfDate) return;
    this.draw({
      u,
      time: time ?? TIME_ZERO + this.clock,
      velocity,
      stood: this.stood,
      rehearses: this.rehearses,
    });
    this.rehearses = false;
    this.isDirty = false;
    this.drawnAt = u;
    this.frames++;
    const plate = this.plates.look(this.picture.hallCamera);
    this.options.onFrame({ u, plate, ...this.picture.rollCallAt(u) });
  }

  private follow(dt: number): void {
    const { spring, goal } = this;
    const to = min(goal, this.options.limit());
    if (!this.leaps && !this.options.still) {
      spring.follow(to, dt);
      return;
    }
    spring.value = to;
    spring.velocity = 0;
    if (to === goal) this.leaps = false;
  }

  /** Counts how long the picture has been standing. False once it is as good as it gets and nothing in it moves. */
  private isDue(u: number, velocity: number): boolean {
    const { still, time } = this.options;
    const isElsewhere = abs(u - this.drawnAt) > SAME_PLACE;
    // one that moves as slowly as this counts as one that stands, but it has to be drawn
    const isInPlace = !isElsewhere || (!still && abs(velocity) < STANDS_BELOW);
    const stands = !this.isDirty && !this.rehearses && isInPlace;
    this.stood = stands ? this.stood + 1 : 0;
    const drifts = time === undefined && !this.isPaused;
    const isTouched = this.plates.isRestless || this.picture.spotlight.isRestless;
    return !(this.isPaused || still) || !stands || this.stood <= REFINED || isElsewhere || drifts || isTouched;
  }

  /* ---- resolution */

  private judge(ms: number, now: number): void {
    const { resolution } = this.options;
    const isMoving = abs(this.spring.velocity) > MOVES;
    if (resolution.judge({ ms, now, u: this.spring.value, isMoving })) this.fit();
  }

  /** Takes the size that was asked for last. */
  private takeSize(): void {
    if (!this.asked) return;
    const { width, height, most, queried } = this.asked;
    this.asked = null;
    this.width = width;
    this.height = height;
    this.queried = queried;
    const { renderer, resolution, high } = this.options;
    resolution.fit(bestDensity(globalThis.devicePixelRatio ?? 1, high, width, height), most);
    renderer.setPixelRatio(resolution.canvasDensity);
    renderer.setSize(width, height, false);
    this.fit();
  }

  /** Remakes everything that is as large as the picture. */
  private fit(): void {
    const { hole, stage, resolution } = this.options;
    const { width, height, queried } = this;
    const { density } = resolution;
    this.picture.fit({ width, height, density, queried });
    const [across, down] = [max(1, floor(width * density)), max(1, floor(height * density))];
    hole.resize(across, down);
    stage.resize(across, down, resolution.isFull);
    this.rehearses = this.picture.archive !== null;
    this.isDirty = true;
  }
}
