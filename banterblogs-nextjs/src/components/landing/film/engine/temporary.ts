/** What is freed if the film goes away while it is still being put together. */
export interface Held {
  /** frees it now */
  free(): void;
  /** somebody else owns it from here on */
  release(): void;
}

export class Temporary {
  private readonly held = new Set<() => void>();

  hold(free: () => void): Held {
    this.held.add(free);
    return {
      free: () => {
        if (this.held.delete(free)) free();
      },
      release: () => {
        this.held.delete(free);
      },
    };
  }

  dispose(): void {
    const all = [...this.held];
    this.held.clear();
    for (const free of all) free();
  }
}
