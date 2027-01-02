// The film's engine and the clips are for a page that has finished arriving:
// they wait for the load event, then for an idle main thread.

/** the longest wait for an idle period once the page has loaded */
export const LOAD_IDLE_TIMEOUT_MS = 2000;
// no requestIdleCallback (Safari): let hydration finish first
const IDLE_FALLBACK_MS = 500;

/** Calls back once the page has loaded and gone idle; returns the cancel. */
export function afterLoad(callback: () => void): () => void {
  let cancelIdle: (() => void) | undefined;
  const whenIdle = () => {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(callback, { timeout: LOAD_IDLE_TIMEOUT_MS });
      cancelIdle = () => window.cancelIdleCallback(id);
      return;
    }
    const id = setTimeout(callback, IDLE_FALLBACK_MS);
    cancelIdle = () => clearTimeout(id);
  };
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle, { once: true });
  return () => {
    window.removeEventListener('load', whenIdle);
    cancelIdle?.();
  };
}
