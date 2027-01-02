import type { NodeId, SystemId } from '@/lib/ecosystem';
import type { FilmFacts } from './facts';

// The contract between the page and the film. The film draws; the page owns
// the document. The film never touches the DOM beyond its own canvas.

/** Where one machine of the roll call is on screen, or the core, for the name that belongs to it. */
export interface FilmLabel {
  id: NodeId;
  /** Across and down the canvas, 0 to 1: the middle of the name. With `lead`, where the line to the name leaves the machine. */
  x: number;
  y: number;
  /** the direction of that line on screen, across and down, of length 1; the name stands at its end */
  lead?: readonly [across: number, down: number];
  /** the machine itself: its middle, across and down, and half its size as a share of the canvas's height */
  machine?: { x: number; y: number; reach: number };
  /** 0 while the machine is out of view, 1 where its name can be read */
  opacity: number;
}

/** A point of the canvas, 0 to 1 across and down. */
export interface FilmPoint {
  readonly x: number;
  readonly y: number;
}

/** The plate of the archive under the pointer, as the frame just drawn shows it. */
export interface FilmPlate {
  /** which of `facts.reports` it is */
  index: number;
  /** its face: far left, far right, near right, near left. They may lie outside the canvas. */
  corners: readonly [FilmPoint, FilmPoint, FilmPoint, FilmPoint];
}

/** A picture on the page, in CSS pixels from the canvas's top left corner. It may reach beyond the canvas. */
export interface FilmBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A way to lay the canvas: made so many times as large about its middle, and then moved, in CSS pixels. */
export interface FilmLay {
  scale: number;
  x: number;
  y: number;
}

/** What one drawn frame shows. */
export interface FilmFrame {
  /** the smoothed position the picture shows (acts.ts) */
  u: number;
  /** empty outside the roll call */
  labels: readonly FilmLabel[];
  /**
   * How many steps of the roll call's sentence have begun, 0 to 5: the console calls, the phone, the five channels, the
   * gateway answers, it calls the core. Counts down again when the reader scrolls back.
   */
  told?: number;
  /** The plate under the pointer, null if there is none. Left out wherever the plates cannot be picked. */
  plate?: FilmPlate | null;
}

export type FilmTier = 'high' | 'low';

/** How much of the film can be shown. */
export interface FilmReady {
  /** the same as readyThrough() at that moment */
  through: number;
}

export interface FilmOptions {
  canvas: HTMLCanvasElement;
  /** what it shows of the site's data: the archive's plates, the furnace's pins */
  facts: FilmFacts;
  /** left out, the film measures the device itself */
  tier?: FilmTier;
  /**
   * Pixels to a CSS pixel, for as long as the film lives. Left out, the film adapts its resolution to the frame rate,
   * and the density given to resize() is only the most it may use.
   */
  dpr?: number;
  /** freezes ambient time at this many seconds, for stills and tests */
  time?: number;
  /** aborted when the page no longer wants the film, at any moment: it stops building, frees everything and rejects */
  signal?: AbortSignal;
  /** The hole is drawn, and again as each machine comes in, and the sky about the core. None of the three is called before createFilm resolves. */
  onReady: (ready: FilmReady) => void;
  /** The film has stopped for good: the page disposes of it. */
  onContextLost: () => void;
  /** once per drawn frame */
  onFrame: (frame: FilmFrame) => void;
}

export interface Film {
  /** where the page is scrolled to; the camera eases after it */
  setTarget(u: number): void;
  /** the same, at once: the next frame shows u */
  jump(u: number): void;
  /** stops ambient time; the camera still follows the scroll */
  setPaused(paused: boolean): void;
  /** the pointer over the page, -1 to 1 from its centre */
  setPointer(x: number, y: number): void;
  /** Where the pointer is on the canvas while it means the picture; null while it means something of the page's. */
  pointAt(point: FilmPoint | null): void;
  /** Flies at a plate, for as long as the page takes to change; null comes back. */
  flyAt(plate: number | null): void;
  /** Lights one machine of the roll call, because its name is pointed at or has the focus. null: none. */
  light(id: SystemId | null): void;
  /**
   * How the canvas has to lie for its picture at u to be the still's that is on the page there, so that one can take over
   * from the other without a jump. `still` is the whole picture, whatever is cut off. Null where the film's camera is not
   * where the still's was. A stand-in for the film may leave it out.
   */
  overStill?(u: number, still: FilmBox): FilmLay | null;
  /**
   * Takes effect with the next frame it draws. `queried`: the width the page's media queries go by, where a scrollbar makes
   * that another than the canvas's. The words are laid out by it, and the machines have to keep clear of them.
   */
  resize(width: number, height: number, dpr: number, queried?: number): void;
  /** stops drawing altogether, holding the last frame */
  pause(): void;
  resume(): void;
  dispose(): void;
  /** the furthest u for which all is in that is seen on the way there; the page shows stills past it */
  readyThrough(): number;
}

/** Resolves when the hole is drawn and the film runs; the machines come in after that. */
export type CreateFilm = (options: FilmOptions) => Promise<Film>;
