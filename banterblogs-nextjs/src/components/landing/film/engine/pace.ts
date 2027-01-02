import type * as THREE from 'three';
import { gpuIdle } from './gpu';

// Loading happens between frames. Whatever would make the page wait for the GPU
// is asked in a gap: the film holds its frames, the queue runs dry, and only
// then is the question put.

/** Thrown where work was waiting when the film went away. It ends the work and is nobody's error. */
export class FilmGone extends Error {
  override name = 'FilmGone';
  constructor() {
    super('the film is gone');
  }
}

/** A hidden page draws no frames; loading then goes on after so many ms anyway. */
const FRAME_LIMIT = 120;
/** ms between two looks at the queue: the gap in the frames is as short as the queue */
const QUEUE_POLL = 3;
/** ms of the page's time that a step of the loading may take before the page gets a turn */
export const SLICE_MS = 6;

/** three.js's own record of a program, of which the types leave out the half that is used here. */
interface Program {
  isReady(): boolean;
  getUniforms(): unknown;
}

export class Pace {
  /** set when frames were held back, until the loop has seen it */
  interrupted = false;
  private quietings = 0;
  /** when a frame was last drawn */
  private frameAt = -Infinity;
  private readonly waiting = new Set<() => void>();
  private readonly asked = new WeakSet<Program>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly renderer: THREE.WebGLRenderer,
    /** aborted when the film goes away */
    private readonly gone: AbortSignal,
  ) {
    gone.addEventListener('abort', () => this.waitingNow()(), { once: true });
  }

  readonly wanted = (): boolean => !this.gone.aborted && !this.gl.isContextLost();

  /** no frame may be drawn now */
  get isHeld(): boolean {
    return this.quietings > 0;
  }

  /** somebody waits for the next frame */
  get isAwaited(): boolean {
    return this.waiting.size > 0;
  }

  /** Resolves after the next drawn frame. */
  readonly pause = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const go = () => {
        if (!this.waiting.delete(go)) return;
        if (this.gone.aborted) reject(new FilmGone());
        else resolve();
      };
      this.waiting.add(go);
      setTimeout(go, FRAME_LIMIT);
    });

  /** Whoever is waiting now, to be called once the frame is drawn. */
  waitingNow(): () => void {
    this.frameAt = performance.now();
    const calls = [...this.waiting];
    return () => calls.forEach((call) => call());
  }

  /** Runs work that asks the GPU something. */
  readonly quiet = async <T>(work: () => T): Promise<T> => {
    this.quietings++;
    try {
      await gpuIdle(this.gl, { poll: QUEUE_POLL, wanted: () => !this.gone.aborted });
      if (this.gone.aborted) throw new FilmGone();
      return work();
    } finally {
      this.quietings--;
      this.interrupted = true;
    }
  };

  /** The same, but at once while no frames are drawn. */
  readonly between = async <T>(work: () => T): Promise<T> =>
    performance.now() - this.frameAt > FRAME_LIMIT ? work() : this.quiet(work);

  /**
   * The first question about a program waits for the GPU, and comes by itself when the program first draws. This asks it
   * ahead of time, of every program that is compiled, for as many ms.
   */
  askPrograms(limit = Infinity): void {
    const began = performance.now();
    for (const program of this.unasked()) {
      program.getUniforms();
      this.asked.add(program);
      if (performance.now() - began > limit) return;
    }
  }

  /** The same between frames, and for no longer than the page can spare. */
  readonly settlePrograms = async (): Promise<void> => {
    while (this.unasked().length) {
      await this.quiet(() => this.askPrograms(SLICE_MS));
      await this.pause();
    }
  };

  /** Programs that are compiled, and were never asked anything. */
  private unasked(): Program[] {
    // the types lack isReady(), which every program has (three/src/renderers/webgl/WebGLProgram.js)
    const programs = (this.renderer.info.programs ?? []) as unknown as Program[];
    return programs.filter((program) => !this.asked.has(program) && program.isReady());
  }
}
