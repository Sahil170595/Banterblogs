import { sleep } from './gpu';
import { FilmGone } from './pace';

// How long a film lasts: until its owner ends it, or it fails. Whatever was
// made for it is given back then, the last thing first.

export class Life {
  private readonly controller = new AbortController();
  private readonly undo: (() => void)[] = [];
  /** rejects with the reason when it is over */
  readonly over: Promise<never>;

  /** owner: aborted when the film is no longer wanted. */
  constructor(owner?: AbortSignal) {
    const { signal } = this;
    this.over = new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    // most films end with nobody waiting for it
    this.over.catch(() => {});
    if (!owner) return;
    const onAbort = () => this.end(owner.reason);
    owner.addEventListener('abort', onAbort, { once: true });
    this.hold(() => owner.removeEventListener('abort', onAbort));
  }

  /** Aborted when the film ends, before anything is given back: whoever works for it stops. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  readonly goesOn = (): boolean => !this.signal.aborted;

  /** Called after every wait, before anything else is made. */
  check(): void {
    if (this.signal.aborted) throw new FilmGone();
  }

  /** Gives the page a turn. */
  async breathe(): Promise<void> {
    await sleep(0);
    this.check();
  }

  /** What has to be done when it ends. */
  hold(undo: () => void): void {
    this.undo.push(undo);
  }

  end(reason: unknown = new FilmGone()): void {
    if (this.signal.aborted) return;
    this.controller.abort(reason);
    for (const undo of this.undo.splice(0).reverse()) {
      try {
        undo();
      } catch (error) {
        // the rest is given back all the same
        console.error('[landing film] something was not given back as the film ended', error);
      }
    }
  }
}
