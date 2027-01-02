import { NAV_RECEDE_RESET_MS, NAV_START_EVENT } from '@/components/motion/navRecede';
import { followedPlate } from './filmPlates';

/**
 * The same for the way to a plate's report. The camera is at the plate by then, and has nothing to come back for while
 * a slow connection brings the page: to fly back and then to change pages after all would be two answers to one click.
 */
export const FLIGHT_RESET_MS = 10_000;

/**
 * Calls `onLeave(true)` when a navigation away begins, outside React, so the
 * click's task renders nothing; a navigation that never replaces the page
 * gives it back with `onLeave(false)`, and so does Back to a page the browser
 * had put away as it was. Returns the goodbye.
 */
export function onNavigationAway(onLeave: (leaving: boolean) => void): () => void {
  let reset: ReturnType<typeof setTimeout> | undefined;
  const stay = () => {
    clearTimeout(reset);
    reset = undefined;
    onLeave(false);
  };
  const leave = () => {
    onLeave(true);
    clearTimeout(reset);
    reset = setTimeout(stay, followedPlate.value === null ? NAV_RECEDE_RESET_MS : FLIGHT_RESET_MS);
  };
  // A navigation that Next hands to the browser (a new deployment, a failed fetch) freezes this page with its timer.
  const onPageShow = ({ persisted }: PageTransitionEvent) => {
    if (persisted && reset !== undefined) stay();
  };
  window.addEventListener(NAV_START_EVENT, leave);
  window.addEventListener('pageshow', onPageShow);
  return () => {
    window.removeEventListener(NAV_START_EVENT, leave);
    window.removeEventListener('pageshow', onPageShow);
    clearTimeout(reset);
  };
}
