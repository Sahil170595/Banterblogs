import { onNavigationAway } from './navigationAway';

// A page in a hidden tab, or on its way out, loads nothing and draws nothing.

type Reason = 'hidden' | 'leaving';

export interface Holds {
  isHeld(): boolean;
  /** resolves at once, or when nothing holds the page any more */
  released(): Promise<void>;
  dispose(): void;
}

/** `onChange` is called when the first reason to hold comes up, and when the last one goes. */
export function createHolds(onChange: (isHeld: boolean) => void): Holds {
  const reasons = new Set<Reason>();
  let onReleased: (() => void) | undefined;

  const hold = (reason: Reason, on: boolean) => {
    const wasHeld = reasons.size > 0;
    if (on) reasons.add(reason);
    else reasons.delete(reason);
    const isHeld = reasons.size > 0;
    if (isHeld === wasHeld) return;
    onChange(isHeld);
    if (!isHeld) onReleased?.();
  };
  const onVisibility = () => hold('hidden', document.visibilityState === 'hidden');
  onVisibility();
  document.addEventListener('visibilitychange', onVisibility);
  const stayed = onNavigationAway((leaving) => hold('leaving', leaving));

  return {
    isHeld: () => reasons.size > 0,
    released: () => (reasons.size === 0 ? Promise.resolve() : new Promise((resolve) => void (onReleased = resolve))),
    dispose: () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stayed();
    },
  };
}
