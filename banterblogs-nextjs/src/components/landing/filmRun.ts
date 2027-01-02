import { MOTION_ATTRIBUTE } from '@/components/motion/prePaint';
import { ACTS } from './acts';
import { afterLoad } from './afterLoad';
import type { FilmFacts } from './film/facts';
import type { Film, FilmFrame } from './film/types';
import { createHolds } from './filmHolds';
import { loadFilm } from './filmLoad';
import type { FilmPage } from './filmPage';
import { actIndexAt } from './filmPath';
import { createPlateFlight, createPlatePointing, type PlatePointing } from './filmPlates';
import { takeOver } from './filmTakeover';
import { createWarmup } from './filmWarmup';
import { addMover, landingMotion, subscribePaused } from './landingMotion';

// The film's lifecycle on the page. The stills are the page; the film is
// loaded after them, draws unseen until it is steady, fades in over them
// wherever the reader is, and hands back to them whenever it cannot show the
// act on screen.

/** denser canvases cost fill rate no one can see */
export const MAX_DPR = 2;
/** the fade is over by then, whatever the browser reports (--duration-scene-crossfade) */
export const CROSSFADE_FALLBACK_MS = 2000;

type FilmPhase = 'loading' | 'fading' | 'live';

export interface FilmRun {
  setTarget(u: number): void;
  /** the page has moved to u at once: so do the picture and the words */
  jump(u: number): void;
  stop(): void;
}

/** Where the pointer is, -1 to 1 across and down the view. Returns the goodbye. */
function followPointer(onMove: (x: number, y: number) => void): () => void {
  const onPointer = ({ clientX, clientY }: PointerEvent) =>
    onMove((clientX / window.innerWidth) * 2 - 1, (clientY / window.innerHeight) * 2 - 1);
  window.addEventListener('pointermove', onPointer, { passive: true });
  return () => window.removeEventListener('pointermove', onPointer);
}

/** Calls back when the window has come to a screen of another density, which may change nothing else. Returns the goodbye. */
function onNewDensity(callback: () => void): () => void {
  let current: MediaQueryList;
  // a query can only tell that the density is no longer the one it was asked about
  const ask = () => {
    current = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    current.addEventListener('change', onChange);
  };
  const forget = () => current.removeEventListener('change', onChange);
  const onChange = () => {
    forget();
    ask();
    callback();
  };
  ask();
  return forget;
}

/** The fade's own end, not one inside the stage or of another property. Returns the goodbye. */
function onFadeEnd(stage: HTMLElement, callback: () => void): () => void {
  const onTransitionEnd = (event: TransitionEvent) => {
    if (event.target === stage && event.propertyName === 'opacity') callback();
  };
  stage.addEventListener('transitionend', onTransitionEnd);
  return () => stage.removeEventListener('transitionend', onTransitionEnd);
}

/** Loads the film for this page and runs it until `stop`. `onRefused`: not on this visit. */
export function startFilm(page: FilmPage, facts: FilmFacts, onRefused: () => void): FilmRun {
  const { root, stage } = page;
  let film: Film | null = null;
  let phase: FilmPhase | null = null;
  let engineReady = false;
  let fadeTimer: ReturnType<typeof setTimeout> | undefined;
  let stopMoving: (() => void) | undefined;
  let plates: PlatePointing | undefined;
  /** the canvas on its way from the still's frame to its own */
  let drawingBack: Animation | null = null;
  const unwanted = new AbortController();
  /** what the page tells this film */
  const wires: (() => void)[] = [];

  const showing = () => phase === 'fading' || phase === 'live';
  const setPhase = (next: FilmPhase | null) => {
    phase = next;
    if (next) root.dataset.film = next;
    else delete root.dataset.film;
    page.holdWords(showing());
  };
  /** all that the act at u shows is in */
  const covers = (u: number) => film !== null && film.readyThrough() >= ACTS[actIndexAt(u)].to;

  const finishFade = () => {
    clearTimeout(fadeTimer);
    if (phase === 'fading') setPhase('live');
  };

  const fadeIn = () => {
    const u = page.readU();
    // the picture and the words are exactly where the page is as they take over
    film?.jump(u);
    page.show({ u, labels: [] });
    setPhase('fading');
    film?.setPaused(landingMotion.paused);
    stopMoving = addMover();
    drawingBack?.cancel();
    drawingBack = null;
    if (document.documentElement.hasAttribute(MOTION_ATTRIBUTE)) {
      if (film && !landingMotion.paused) drawingBack = takeOver(root, stage, film, ACTS[actIndexAt(u)].id, u);
      fadeTimer = setTimeout(finishFade, CROSSFADE_FALLBACK_MS);
    } else finishFade();
  };
  const warmup = createWarmup(
    () => engineReady,
    () => covers(page.readU()),
    fadeIn,
  );
  const flight = createPlateFlight(root, () => film);
  const holds = createHolds((isHeld) => {
    if (isHeld) {
      warmup.stop();
      // a click on a plate: the camera is on its way there while the page changes
      if (!flight.begins()) film?.pause();
      return;
    }
    flight.ends();
    film?.resume();
    if (phase === 'loading') warmup.start();
  });

  /** unseen, and still: the stills are the film's own frames at rest */
  const standBy = () => {
    film?.setPaused(true);
    setPhase('loading');
    if (!holds.isHeld()) warmup.start();
  };

  const giveBack = () => {
    clearTimeout(fadeTimer);
    stopMoving?.();
    stopMoving = undefined;
    standBy();
  };

  const fit = () => {
    const density = Math.min(window.devicePixelRatio, MAX_DPR);
    film?.resize(stage.offsetWidth, stage.offsetHeight, density, window.innerWidth);
  };

  const onFrame = (frame: FilmFrame) => {
    if (!showing()) return;
    page.show(frame);
    plates?.show(frame.plate);
  };

  /** the film is over; the page is on its stills, as before it came */
  const letGo = () => {
    clearTimeout(fadeTimer);
    // on the way to a plate the words are gone: with no camera left to fly there, they are back
    flight.ends();
    warmup.stop();
    wires.splice(0).forEach((cut) => cut());
    stopMoving?.();
    stopMoving = undefined;
    film?.dispose();
    film = null;
    engineReady = false;
    setPhase(null);
  };

  /** the new film as the page has it, and everything the page tells it from now on */
  const connect = (created: Film) => {
    film = created;
    fit();
    film.jump(page.readU());
    if (holds.isHeld()) film.pause();
    standBy();

    const resize = new ResizeObserver(fit);
    resize.observe(stage);
    const pointing = createPlatePointing(root, stage, (point) => film?.pointAt(point));
    plates = pointing;
    wires.push(
      pointing.dispose,
      () => resize.disconnect(),
      onNewDensity(fit),
      followPointer((x, y) => film?.setPointer(x, y)),
      page.followPointing((id) => film?.light(id)),
      onFadeEnd(stage, finishFade),
      subscribePaused(() => {
        if (landingMotion.paused) drawingBack?.finish();
        if (showing()) film?.setPaused(landingMotion.paused);
      }),
    );
  };

  const stop = () => {
    if (unwanted.signal.aborted) return;
    unwanted.abort();
    unwait();
    holds.dispose();
    letGo();
  };
  const unwait = afterLoad(
    () =>
      void loadFilm(stage, {
        facts,
        holds,
        signal: unwanted.signal,
        onFilm: connect,
        onReady: () => {
          engineReady = true;
        },
        onFrame,
        onOver: letGo,
        onRefused: () => {
          stop();
          onRefused();
        },
      }),
  );

  // Where a machine is missing on the way, the film waits in the act before it,
  // with that act's words. The reader has gone on: theirs come by the scroll,
  // with their still, until the film can be there. Asked when the page moves and
  // not when a frame comes: a film that holds still while it waits draws none.
  const isLeftBehind = (u: number) => showing() && !covers(u);

  return {
    setTarget: (u) => {
      film?.setTarget(u);
      if (isLeftBehind(u)) giveBack();
    },
    jump: (u) => {
      film?.jump(u);
      if (isLeftBehind(u)) giveBack();
      else if (showing()) page.show({ u, labels: [] });
    },
    stop,
  };
}
