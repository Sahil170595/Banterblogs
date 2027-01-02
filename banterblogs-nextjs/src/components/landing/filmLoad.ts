import { createLossGate } from './film/afterLoss';
import { wakeGpu } from './film/engine/wake';
import type { FilmFacts } from './film/facts';
import type { CreateFilm, Film, FilmFrame } from './film/types';
import { hasWebGL2 } from './filmGate';
import type { Holds } from './filmHolds';

// Getting a film onto the page: whether this GPU can carry one, its engine, its
// canvas, and a second one if the GPU was only taken away for a moment.

export interface FilmOwner {
  facts: FilmFacts;
  holds: Pick<Holds, 'released'>;
  /** aborted when no film is wanted any more */
  signal: AbortSignal;
  /** a new film, with nothing told to it yet */
  onFilm(film: Film): void;
  onReady(): void;
  onFrame(frame: FilmFrame): void;
  /** the film has stopped by itself, or could not be made: whatever there is of it is to be let go */
  onOver(): void;
  /** there will be none on this visit */
  onRefused(): void;
}

/** One film from start to end. Resolves when it is over by itself; one the owner ends has nobody waiting for it. */
const untilOver = (createFilm: CreateFilm, canvas: HTMLCanvasElement, owner: FilmOwner) =>
  new Promise<void>((resolve) => {
    const { facts, signal, onReady, onFrame } = owner;
    let isOver = false;
    const end = (...why: unknown[]) => {
      if (isOver || signal.aborted) return;
      isOver = true;
      console.warn(...why);
      owner.onOver();
      resolve();
    };
    const onContextLost = () => end('[landing] the film has stopped; showing the stills instead');
    createFilm({ canvas, facts, signal, onReady, onFrame, onContextLost })
      .then((film) => {
        if (isOver || signal.aborted) film.dispose();
        else owner.onFilm(film);
      })
      .catch((error: unknown) => {
        // the page went, or another film took this one's place; nothing failed
        if (signal.aborted) console.debug('[landing] a film no one waits for did not start', error);
        else end('[landing] the film is unavailable; keeping the stills', error);
      });
  });

async function run(createFilm: CreateFilm, canvas: HTMLCanvasElement, owner: FilmOwner): Promise<void> {
  const { holds, signal } = owner;
  const mayRebuild = createLossGate(canvas);
  do {
    await holds.released();
    if (signal.aborted) return;
    await untilOver(createFilm, canvas, owner);
  } while (await mayRebuild(signal));
  if (!signal.aborted) owner.onRefused();
}

/** Loads nothing while the page is held, and nothing at all for a device that the film would hold up (isFit in film/engine/gpu.ts). */
export async function loadFilm(stage: HTMLElement, owner: FilmOwner): Promise<void> {
  const { holds, signal, onRefused } = owner;
  await holds.released();
  if (signal.aborted) return;
  const gpu = await wakeGpu(signal);
  if (signal.aborted) return;
  if (gpu === 'unfit' || (gpu === 'unknown' && !hasWebGL2())) {
    onRefused();
    return;
  }
  await holds.released();
  if (signal.aborted) return;
  let createFilm: CreateFilm;
  try {
    ({ createFilm } = await import('./film/createFilm'));
  } catch (error) {
    if (signal.aborted) return;
    console.warn('[landing] the film could not be loaded; keeping the stills', error);
    onRefused();
    return;
  }
  if (signal.aborted) return;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  signal.addEventListener('abort', () => canvas.remove(), { once: true });
  await run(createFilm, canvas, owner);
}
