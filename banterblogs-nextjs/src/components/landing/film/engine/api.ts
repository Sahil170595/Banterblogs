import type * as THREE from 'three';
import type { Film, FilmOptions, FilmTier } from '../types';
import type { Round } from './galaxy/orbits';

// The film as its own tools use it: the page's contract (../types.ts), and what
// it takes to render its stills and to measure it.

export interface EngineOptions extends FilmOptions {
  /** no smoothing, sway or shutter: every picture depends on u and time alone */
  still?: boolean;
  /** The page has a still of the first picture up, with its machines lit: so are the film's. Left out, their light comes up. */
  startsLit?: boolean;
}

export interface FilmStats {
  readonly gpu: string;
  readonly tier: FilmTier;
  /** milliseconds from the start to each step of the loading */
  readonly marks: Readonly<Record<string, number>>;
  readonly frames: number;
  readonly dpr: number;
  /** how finely the light between the stars is worked out, 0 to 1: the first thing a slow GPU gives up */
  readonly glow: number;
  /** the position last drawn */
  readonly u: number;
  /** for how many frames the picture has been standing */
  readonly stood: number;
  readonly programs: number;
  readonly memory: { geometries: number; textures: number };
  readonly render: { calls: number; triangles: number };
}

export interface FilmDebug {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  /**
   * Draws one frame outside the loop. The canvas holds it until the current task ends. skyTime: the seconds by which the
   * sky behind the archive turns and its visitor walks, if they are others. round: in a phone's
   * loop, the clock of all that only goes one way, and how much light the calls have.
   */
  probe(u: number, time?: number, velocity?: number, skyTime?: number, round?: Round): { calls: number; triangles: number };
  /** Returns when the GPU has done all it was given. */
  flush(): void;
  /** What everything solid was drawn into, as light rather than as a picture: half floats, before the sky is laid behind it. */
  solid(): THREE.WebGLRenderTarget;
}

export interface EngineFilm extends Film {
  readonly stats: FilmStats;
  readonly debug: FilmDebug;
}
