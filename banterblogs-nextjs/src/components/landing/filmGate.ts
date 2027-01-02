import { isFit } from './film/engine/gpu';

// Who gets what. The film runs only in the film layout, on a device that can
// carry it; touch devices get the stills and, for acts that have one, a short
// clip; everyone else gets the stills.

/**
 * The viewports whose sections are as tall as their acts. The stylesheet and
 * the script read this one string, so the layout and the film cannot disagree.
 * A 1080p laptop at 150% leaves a page 540 to 551px high under Chrome's bars;
 * every act still stands clear of its words down to 520.
 */
export const FILM_LAYOUT_QUERY =
  '(pointer: fine) and (prefers-reduced-motion: no-preference) and (min-width: 768px) and (min-height: 520px)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
export const COARSE_POINTER_QUERY = '(pointer: coarse)';
// the screens that get the portrait stills and clips. Here and not read from
// media.manifest.json, so the client's script does not carry the whole list
// of files; filmStill.test.tsx holds the two together.
export const PORTRAIT_QUERY = '(max-aspect-ratio: 4/5)';

// deviceMemory is bucketed (0.25-8 GB); below 4 GB is the low-end class
export const MIN_MEMORY_GB = 4;
// fewer cores cannot take the engine's start without input stalls
export const MIN_CORES = 4;

// WebGL on a software renderer (VMs, remote desktops, blocklisted GPUs) then
// fails, and the visit keeps the stills instead of seconds of blocking
export const FILM_CONTEXT_ATTRIBUTES = { failIfMajorPerformanceCaveat: true };

// connection types too slow to spend a clip's bytes on: its act would be gone
// before it could play
const SLOW_CONNECTIONS: ReadonlySet<string> = new Set(['slow-2g', '2g', '3g']);

export interface FilmSignals {
  filmLayout: boolean;
  deviceMemoryGb?: number;
  logicalCores?: number;
  saveData?: boolean;
}

export function allowsFilm(signals: FilmSignals): boolean {
  return (
    signals.filmLayout &&
    (signals.deviceMemoryGb === undefined || signals.deviceMemoryGb >= MIN_MEMORY_GB) &&
    (signals.logicalCores === undefined || signals.logicalCores >= MIN_CORES) &&
    signals.saveData !== true
  );
}

export interface ClipSignals {
  reducedMotion: boolean;
  coarsePointer: boolean;
  saveData?: boolean;
  effectiveType?: string;
  hidden: boolean;
}

/**
 * Touch devices only: a fine-pointer visit on the stills has no GPU, or a
 * weak one, and would decode and composite a full-window clip on the CPU.
 */
export function allowsClip(signals: ClipSignals): boolean {
  return (
    signals.coarsePointer &&
    !signals.reducedMotion &&
    signals.saveData !== true &&
    !SLOW_CONNECTIONS.has(signals.effectiveType ?? '') &&
    !signals.hidden
  );
}

type NavigatorHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };

export function readFilmSignals(): FilmSignals {
  const nav = navigator as NavigatorHints;
  return {
    filmLayout: window.matchMedia(FILM_LAYOUT_QUERY).matches,
    deviceMemoryGb: nav.deviceMemory,
    logicalCores: nav.hardwareConcurrency || undefined,
    saveData: nav.connection?.saveData,
  };
}

export function readClipSignals(): ClipSignals {
  const nav = navigator as NavigatorHints;
  return {
    reducedMotion: window.matchMedia(REDUCED_MOTION_QUERY).matches,
    coarsePointer: window.matchMedia(COARSE_POINTER_QUERY).matches,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    hidden: document.visibilityState !== 'visible',
  };
}

/**
 * A GPU-backed WebGL2 context, probed once and released: browsers cap live contexts. It holds the page until the GPU is
 * awake, so it is only for browsers in which a worker cannot ask (film/engine/wake.ts).
 */
export function hasWebGL2(): boolean {
  // the film letters its plates and screens on one, and does not start without (film/engine/film.ts)
  if (typeof OffscreenCanvas === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2', FILM_CONTEXT_ATTRIBUTES);
  // the second narrows the DOM types' union of every kind of context
  if (gl === null || !('fenceSync' in gl)) return false;
  const fits = isFit(gl);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return fits;
}
