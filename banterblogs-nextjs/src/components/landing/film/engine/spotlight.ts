import type { SystemId } from '@/lib/ecosystem';
import { clamp01 } from '../kit';

// The one machine whose name is pointed at, or has the focus: it comes up in
// light, and goes back when the name is left. This follows the reader's hand and
// not the scroll, so the loop moves it on by the time that goes by.

/** Seconds it takes to come up or to go. */
const RISES = 0.22;
/** How much more light it has then. */
const LIFT = 1.4;

export class Spotlight {
  /** The last step moved a light, so the picture has to be drawn again: true for the step that arrives, too. */
  isRestless = false;
  private on: SystemId | null = null;
  private readonly levels = new Map<SystemId, number>();

  /** The machine to light, or none. */
  point(id: SystemId | null): void {
    this.on = id;
    if (id && !this.levels.has(id)) this.levels.set(id, 0);
  }

  /** Moves every light on by `dt` seconds. */
  step(dt: number): void {
    this.isRestless = false;
    for (const [id, level] of this.levels) {
      const next = clamp01(level + (id === this.on ? dt : -dt) / RISES);
      this.isRestless ||= next !== level;
      this.levels.set(id, next);
    }
  }

  /** What a machine's light is multiplied by. */
  liftOf(id: SystemId): number {
    const level = this.levels.get(id);
    return level ? 1 + LIFT * level * level * (3 - 2 * level) : 1;
  }
}
