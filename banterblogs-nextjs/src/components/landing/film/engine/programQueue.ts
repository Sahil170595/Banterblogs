import { gpuIdle, sleep } from './gpu';
import { FilmGone, SLICE_MS, type Pace } from './pace';

// Hands the driver its programs, no more at once than there are cores for. It
// takes a thread for each one it has: with all of them it left the page without
// a core for up to a second and a half on a small machine.

/** ms between two looks at the GPU */
const POLL = 4;

interface Job {
  /** resolves when the work is over, whether or not it failed */
  run(): Promise<void>;
  drop(): void;
}
/** Programs that wait for their turn, and how many of their kind are with the driver. */
interface Line {
  jobs: Job[];
  sent: number;
}

export class ProgramQueue {
  private readonly draws: Job[] = [];
  private readonly programs: Line = { jobs: [], sent: 0 };
  /** those that nothing waits for yet */
  private readonly later: Line = { jobs: [], sent: 0 };
  private isRunning = false;
  private wake: (() => void) | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    /** how many programs the driver may have at once */
    private readonly atOnce: number,
    private readonly pace: Pick<Pace, 'wanted' | 'askPrograms' | 'between'>,
  ) {}

  /** Runs work that sends one program to the driver, in its turn. Resolves with the work, when the program is compiled. */
  readonly send = <T>(work: () => Promise<T>): Promise<T> => this.sendIn(this.programs, work);

  /**
   * The same for a program that is not needed yet, and may take the driver long: it goes when nothing else is left to
   * send. All of these together leave one place to the others, so that none has to wait for one of them.
   */
  readonly sendLater = <T>(work: () => Promise<T>): Promise<T> => this.sendIn(this.later, work);

  private sendIn<T>(line: Line, work: () => Promise<T>): Promise<T> {
    return this.add(line.jobs, async () => {
      line.sent++;
      try {
        return await work();
      } finally {
        line.sent--;
        this.ring();
      }
    });
  }

  /**
   * Runs the first draw with a program, over which the driver may take as long as over compiling it. The GPU process does
   * nothing else meanwhile, and the page would wait for it with whatever it sent then: so it is done when there is nothing
   * to send, and nothing is sent until the GPU has drawn. Resolves then. What three.js asks a program before it draws with
   * it is asked of all of them first: between two first draws the page would wait for the driver.
   */
  readonly draw = (work: () => void): Promise<void> =>
    this.add(this.draws, async () => {
      await this.pace.between(() => {
        this.pace.askPrograms();
        work();
      });
      await gpuIdle(this.gl, { poll: POLL, wanted: this.pace.wanted });
    });

  private add<T>(jobs: Job[], work: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      jobs.push({ run: () => work().then(resolve, reject), drop: () => reject(new FilmGone()) });
      this.ring();
      if (!this.isRunning) void this.empty();
    });
  }

  private ring(): void {
    this.wake?.();
    this.wake = null;
  }

  /** Whose turn it is, if the driver has room for one more. */
  private get next(): Line | null {
    const { programs, later, atOnce } = this;
    // where the driver takes only one at a time, one that is needed goes beside one that is not
    if (programs.jobs.length) return programs.sent < Math.max(atOnce - later.sent, 1) ? programs : null;
    const isRoom = programs.sent + later.sent < atOnce && later.sent < Math.max(atOnce - 1, 1);
    return later.jobs.length && isRoom ? later : null;
  }

  private get waiting(): number {
    return this.draws.length + this.programs.jobs.length + this.later.jobs.length;
  }

  private async empty(): Promise<void> {
    this.isRunning = true;
    // whatever is asked for in one go is in the queue then
    await sleep(0);
    while (this.waiting && this.pace.wanted()) {
      if (this.next) {
        this.sendSome();
        await sleep(0);
      } else if (this.draws.length) {
        // it waits for the GPU itself
        await this.draws.shift()?.run();
      } else {
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
      }
    }
    this.isRunning = false;
    for (const jobs of [this.draws, this.programs.jobs, this.later.jobs]) for (const job of jobs.splice(0)) job.drop();
  }

  private sendSome(): void {
    const began = performance.now();
    while (this.next && performance.now() - began <= SLICE_MS) void this.next.jobs.shift()?.run();
  }
}
