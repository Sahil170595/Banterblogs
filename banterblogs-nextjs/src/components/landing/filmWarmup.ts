// When the film may be seen: once the page's frames come steadily while it
// draws unseen. Counted on the page's own frames, because a film that holds
// still stops sending any.

/** frames must have come steadily this long before the film is shown */
export const WARMUP_STEADY_MS = 500;
/** a frame longer than this is a compile or an upload; the wait starts over */
export const WARMUP_LONG_FRAME_MS = 50;
/** a device that is never steady is shown the film anyway */
export const WARMUP_MAX_MS = 2000;

/** One film's warm-up: called with each frame's time, true once the frames come steadily. */
export function createWarmupGate(): (now: number) => boolean {
  let first: number | null = null;
  let last = 0;
  let steadySince = 0;
  return (now) => {
    if (first === null) {
      first = now;
      last = now;
      steadySince = now;
      return false;
    }
    if (now - last > WARMUP_LONG_FRAME_MS) steadySince = now;
    last = now;
    return now - steadySince >= WARMUP_STEADY_MS || now - first >= WARMUP_MAX_MS;
  };
}

export interface Warmup {
  /** counts from the start: the gap since the last frame it saw is not a stall */
  start(): void;
  stop(): void;
}

/** Calls `onWarm` once, when the frames since `isReady` have been steady and `mayShow` says so too. */
export function createWarmup(isReady: () => boolean, mayShow: () => boolean, onWarm: () => void): Warmup {
  let request = 0;
  const stop = () => cancelAnimationFrame(request);
  return {
    start: () => {
      stop();
      const isSteady = createWarmupGate();
      const look = (now: number) => {
        if (isReady() && isSteady(now) && mayShow()) onWarm();
        else request = requestAnimationFrame(look);
      };
      request = requestAnimationFrame(look);
    },
    stop,
  };
}
