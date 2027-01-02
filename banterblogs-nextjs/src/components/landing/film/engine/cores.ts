// How the cores are shared out while the film loads. The workers model, the
// driver compiles, and each of its programs takes a thread: more of both than
// there are cores, and the page's own thread waits up to a second for its turn.

/** Some are left to the page, the browser and the driver. */
const WORKERS = { least: 2, most: 5, spare: 3 };
/** The share of the cores that the driver has at least: the hole is compiled before the workers begin, where they are few. */
const COMPILING = 0.5;
/** the page's own thread */
const PAGE = 1;
/** of a device that does not say */
const USUAL_CORES = 4;

export interface CoreShare {
  workers: number;
  /** how many programs the driver is given at once */
  programs: number;
  /** there are cores for both at the same time */
  isEnough: boolean;
}

export function shareCores(cores: number = globalThis.navigator?.hardwareConcurrency ?? USUAL_CORES): CoreShare {
  const workers = Math.max(WORKERS.least, Math.min(WORKERS.most, cores - WORKERS.spare));
  const programs = Math.max(1, Math.floor(cores * COMPILING), cores - PAGE - workers);
  return { workers, programs, isEnough: PAGE + workers + programs <= cores };
}
