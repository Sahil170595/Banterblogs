import { createSignal } from './filmPath';

// "Pause motion" (WCAG 2.2.2) and what there is to pause. The film and the
// clips read the choice and say when they are moving; the control reads both.

// remembers the choice across visits; the value is 'paused' or absent
export const MOTION_STORAGE_KEY = 'chimeraforge:landing-motion';
const PAUSED = 'paused';

const paused = createSignal(false);
const movers = createSignal(0);

export const landingMotion = {
  get paused() {
    return paused.value;
  },
  get moving() {
    return movers.value > 0;
  },
};

export const subscribePaused = paused.subscribe;
export const subscribeMoving = movers.subscribe;

/** Reads the choice an earlier visit stored; later changes come from the control. */
export function restoreMotionPaused(): void {
  try {
    if (window.localStorage.getItem(MOTION_STORAGE_KEY) === PAUSED) paused.set(true);
  } catch (error) {
    console.warn('[landing] stored motion preference unavailable', error);
  }
}

/** The control's choice, kept for the next visit. */
export function setMotionPaused(next: boolean): void {
  paused.set(next);
  try {
    if (next) window.localStorage.setItem(MOTION_STORAGE_KEY, PAUSED);
    else window.localStorage.removeItem(MOTION_STORAGE_KEY);
  } catch (error) {
    console.warn('[landing] could not persist motion preference', error);
  }
}

/** Something on the page has started to move by itself; returns its goodbye. */
export function addMover(): () => void {
  movers.set(movers.value + 1);
  let gone = false;
  return () => {
    if (gone) return;
    gone = true;
    movers.set(movers.value - 1);
  };
}
