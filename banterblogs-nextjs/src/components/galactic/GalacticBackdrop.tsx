'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type TransitionEvent } from 'react';
import dynamic from 'next/dynamic';
import { Pause, Play } from 'lucide-react';
import { NAV_RECEDE_ATTRIBUTE, NAV_RECEDE_RESET_MS, NAV_START_EVENT } from '@/components/motion/navRecede';
import { MOTION_ATTRIBUTE } from '@/components/motion/prePaint';
import { ScenePoster } from './ScenePoster';
import { SCENE_CONTEXT_ATTRIBUTES } from './sceneOpening';
import {
  NO_SYSTEM,
  STAGE_ATTRIBUTE,
  TRACK_ATTRIBUTE,
  createProgressSignal,
  featuredIndexAt,
  stopProgress,
  trackProgress,
} from './scrollPath';
import type { SceneVideoVariant } from './SceneVideo';
import { ART_DIRECTION_QUERIES, allowsVideo, posterVariantFor, type VideoSignals } from './sceneVideoGate';
import { SelectionCard } from './SelectionCard';
import { TICKER_INTERVAL_MS, TICKER_START_DELAY_MS } from './TrackingTicker';
import { SystemRail } from './SystemRail';
import { CORE_SELECTION, STAR_SYSTEMS, type GalacticSelection } from './systems';

// Client island for the 3D scene. The scene chunk (three + fiber + drei)
// loads only in capable, motion-permitted, fine-pointer browsers, and only
// once the main thread is idle; everyone else gets the poster, a still of
// the scene's opening frame (ScenePoster), and touch devices a loop of the
// scene over it once the page has loaded (SceneVideo). The
// accessible systems nav below renders in ALL modes — it is
// the keyboard/screen-reader/no-WebGL path to the same selection cards the
// canvas drives, and it puts the nine system names AND blurbs in the
// server-rendered HTML (SSR emits the poster branch, so the sr-only spans
// there are what crawlers and text-only agents read).

// the poster stays underneath while the chunk loads, so nothing stands in
const GalacticScene = dynamic(() => import('./GalacticScene'), {
  ssr: false,
  loading: () => null,
});
// the touch devices' loop (sceneVideoGate.ts); its chunk loads once it is armed
const SceneVideo = dynamic(() => import('./SceneVideo'), {
  ssr: false,
  loading: () => null,
});

// Scene mode: links reveal on keyboard focus. Poster mode: the same links are
// VISIBLE chips — sighted mouse/touch users without WebGL (or with reduced
// motion) can still select systems, so the "select a system" hint never lies.
const NAV_LINK_SCENE_CLASS =
  'sr-only focus:not-sr-only focus:absolute focus:bottom-24 focus:left-4 focus:z-40 focus:block ' +
  'focus:rounded-lg focus:border focus:border-border/60 focus:bg-background/95 focus:px-4 focus:py-2 ' +
  'focus:text-sm focus:text-foreground focus:shadow-xl';
const NAV_LINK_POSTER_CLASS =
  'inline-block rounded-full border border-border/60 bg-background/80 px-3 py-1.5 font-mono ' +
  'text-[10px] uppercase tracking-[0.08em] text-muted-foreground backdrop-blur transition-colors ' +
  'hover:border-primary/50 hover:text-primary focus-visible:border-primary/50 focus-visible:text-primary';

// Scene gate — any one of these sends the visit to the poster.
// deviceMemory is bucketed (0.25–8 GB); below 4 GB is the low-end phone class
export const MIN_MEMORY_GB = 4;
// fewer cores can't absorb the ~1 s scene-chunk evaluation without input stalls
export const MIN_CORES = 4;
// longest wait for an idle period before the scene chunk loads anyway
const SCENE_IDLE_TIMEOUT_MS = 2000;
// no requestIdleCallback (Safari): let hydration and first paint go first
const SCENE_FALLBACK_DELAY_MS = 500;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const COARSE_POINTER_QUERY = '(pointer: coarse)';
// remembers "Pause motion" across visits; the value is 'paused' or absent
export const MOTION_STORAGE_KEY = 'chimeraforge:landing-motion';
// Scene arrival: the canvas layer stays all but invisible over the poster
// until the scene is drawing steadily (sceneOpening.ts), fades in over it
// while motion is armed (--duration-scene-crossfade in globals.css), then
// goes live without it.
type SceneStage = 'loading' | 'fading' | 'live';
// longest the poster waits under the fade for its transitionend; outlasts
// the crossfade token (pinned by sceneArrival.test.tsx)
export const SCENE_CROSSFADE_FALLBACK_MS = 2000;

export interface SceneSignals {
  reducedMotion: boolean;
  coarsePointer: boolean;
  deviceMemoryGb?: number;
  logicalCores?: number;
  saveData?: boolean;
  webgl: boolean;
}

// phones and tablets, weak devices, data savers, reduced motion, no WebGL
export function prefersPoster(signals: SceneSignals): boolean {
  return (
    signals.reducedMotion ||
    signals.coarsePointer ||
    (signals.deviceMemoryGb !== undefined && signals.deviceMemoryGb < MIN_MEMORY_GB) ||
    (signals.logicalCores !== undefined && signals.logicalCores < MIN_CORES) ||
    signals.saveData === true ||
    !signals.webgl
  );
}

type NavigatorHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };

// a GPU-backed context only: software WebGL refuses these attributes
function hasWebGL(): boolean {
  const canvas = document.createElement('canvas');
  const webgl = canvas.getContext('webgl2', SCENE_CONTEXT_ATTRIBUTES) ?? canvas.getContext('webgl', SCENE_CONTEXT_ATTRIBUTES);
  if (webgl === null) return false;
  // release the probe context — browsers cap live WebGL contexts
  if ('getExtension' in webgl) webgl.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

function shouldShowPoster(): boolean {
  const nav = navigator as NavigatorHints;
  const cheapSignals: SceneSignals = {
    reducedMotion: window.matchMedia(REDUCED_MOTION_QUERY).matches,
    coarsePointer: window.matchMedia(COARSE_POINTER_QUERY).matches,
    deviceMemoryGb: nav.deviceMemory,
    logicalCores: nav.hardwareConcurrency || undefined,
    saveData: nav.connection?.saveData,
    webgl: true,
  };
  // the WebGL probe creates a context; skip it when a cheap signal decides
  return prefersPoster(cheapSignals) || !hasWebGL();
}

function readVideoSignals(): VideoSignals {
  const nav = navigator as NavigatorHints;
  return {
    reducedMotion: window.matchMedia(REDUCED_MOTION_QUERY).matches,
    coarsePointer: window.matchMedia(COARSE_POINTER_QUERY).matches,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    hidden: document.visibilityState !== 'visible',
  };
}

const currentPosterVariant = () => posterVariantFor((media) => window.matchMedia(media).matches);

function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout: SCENE_IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(callback, SCENE_FALLBACK_DELAY_MS);
  return () => window.clearTimeout(id);
}

function readMotionPaused(): boolean {
  try {
    return window.localStorage.getItem(MOTION_STORAGE_KEY) === 'paused';
  } catch (error) {
    console.warn('[landing] stored motion preference unavailable', error);
    return false;
  }
}

function storeMotionPaused(paused: boolean): void {
  try {
    if (paused) window.localStorage.setItem(MOTION_STORAGE_KEY, 'paused');
    else window.localStorage.removeItem(MOTION_STORAGE_KEY);
  } catch (error) {
    console.warn('[landing] could not persist motion preference', error);
  }
}

// the hero's scroll track and its sticky stage (GalacticHero), around the scene
function trackAround(scene: HTMLElement | null): { track: HTMLElement; stage: HTMLElement } | null {
  const stage = scene?.closest<HTMLElement>(`[${STAGE_ATTRIBUTE}]`);
  const track = stage?.closest<HTMLElement>(`[${TRACK_ATTRIBUTE}]`);
  return stage && track ? { track, stage } : null;
}

export function GalacticBackdrop() {
  const [mode, setMode] = useState<'pending' | 'scene' | 'poster'>('pending');
  const [sceneStage, setSceneStage] = useState<SceneStage>('loading');
  const [offscreen, setOffscreen] = useState(false);
  const [selection, setSelection] = useState<GalacticSelection | null>(null);
  // Tracking-ticker tour: -1 = pre-start (scene gets its cold open first)
  const [featuredIndex, setFeaturedIndex] = useState(-1);
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [selectionOpener, setSelectionOpener] = useState<HTMLElement | null>(null);
  const [motionPaused, setMotionPaused] = useState(false);
  // latest-value ref so the interval callback sees pause state without resubscribing
  const tickerPausedRef = useRef(false);
  // a navigation away is rendering the next page; a ref, so the click's task renders nothing
  const leavingRef = useRef(false);
  const sceneRef = useRef<HTMLDivElement>(null);
  // the chrome that recedes with the copy when a navigation leaves
  const railRef = useRef<HTMLDivElement>(null);
  const pauseRef = useRef<HTMLButtonElement>(null);
  const chipsRef = useRef<HTMLElement>(null);
  // a lost GPU context is not retried for the rest of the visit
  const contextLostRef = useRef(false);
  // the touch devices' loop: armed after load and idle, framed like the poster
  const [videoArmed, setVideoArmed] = useState(false);
  const [videoVariant, setVideoVariant] = useState<SceneVideoVariant | null>(null);
  // a loop that could not play is not retried for the rest of the visit
  const videoUnavailableRef = useRef(false);
  // The scroll tour (scrollPath.ts). The track lengthens the page once the
  // live scene is drawing and the reader is at the top (armed); progress
  // lives in a signal the scene and the rail read per frame, and below the
  // top the scroll owns the featured system.
  const [scrollArmed, setScrollArmed] = useState(false);
  const [scrollOwned, setScrollOwned] = useState(false);
  const [scrollProgress] = useState(createProgressSignal);
  const scrollOwnedRef = useRef(false);
  const scrollIndexRef = useRef(NO_SYSTEM);
  // the last measured place, to hand the page back if the track goes
  const trackPlaceRef = useRef({ scrollY: 0, range: 0 });
  const wasScrollTrackRef = useRef(false);
  const scrollTrack = scrollArmed && mode === 'scene' && sceneStage === 'live';

  useEffect(() => {
    // user intent wins: never advance the tour under an open card or a hover
    tickerPausedRef.current = selection !== null || hoveredName !== null;
  }, [selection, hoveredName]);

  const tourStarted = featuredIndex >= 0;
  useEffect(() => {
    if (mode !== 'scene' || tourStarted) return;
    const start = setTimeout(() => setFeaturedIndex(0), TICKER_START_DELAY_MS);
    return () => clearTimeout(start);
  }, [mode, tourStarted]);

  useEffect(() => {
    // "Pause motion" holds the tour on its current system too, and so do a
    // canvas nobody can see and a page on its way out; below the top of the
    // page the scroll has it, and the top gives a fresh dwell back
    if (mode !== 'scene' || !tourStarted || motionPaused || offscreen || scrollOwned) return;
    const interval = setInterval(() => {
      if (tickerPausedRef.current || leavingRef.current) return;
      setFeaturedIndex((index) => (index + 1) % STAR_SYSTEMS.length);
    }, TICKER_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [mode, tourStarted, motionPaused, offscreen, scrollOwned]);

  useEffect(() => {
    if (mode !== 'scene' || sceneStage !== 'live' || scrollArmed) return;
    // The track lengthens the page below the fold, so it arms only at the
    // top of the page, where nothing the reader can see moves.
    const arm = () => {
      if (window.scrollY <= 0) setScrollArmed(true);
    };
    arm();
    window.addEventListener('scroll', arm, { passive: true });
    return () => window.removeEventListener('scroll', arm);
  }, [mode, sceneStage, scrollArmed]);

  useEffect(
    () =>
      scrollProgress.subscribe((progress) => {
        const index = featuredIndexAt(progress, STAR_SYSTEMS.length);
        const owned = index !== NO_SYSTEM;
        if (owned !== scrollOwnedRef.current) {
          scrollOwnedRef.current = owned;
          setScrollOwned(owned);
        }
        // a render when the band changes, never per scroll frame
        if (owned && index !== scrollIndexRef.current) setFeaturedIndex(index);
        scrollIndexRef.current = index;
      }),
    [scrollProgress],
  );

  useEffect(() => {
    const around = trackAround(sceneRef.current);
    if (!scrollTrack || !around) return;
    const { track, stage } = around;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = track.getBoundingClientRect();
      const stageHeight = stage.getBoundingClientRect().height;
      trackPlaceRef.current = { scrollY: window.scrollY, range: box.height - stageHeight };
      scrollProgress.set(trackProgress(box.top, box.height, stageHeight));
    };
    // passive, and one measurement a frame however many events arrive
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      scrollProgress.set(0);
    };
  }, [scrollTrack, scrollProgress]);

  useLayoutEffect(() => {
    const was = wasScrollTrackRef.current;
    wasScrollTrackRef.current = scrollTrack;
    if (!was || scrollTrack) return;
    // The scene left mid-visit (reduced motion, a lost context) and the page
    // is one screen again, before it paints: a reader inside the track gets
    // the stage back, one past it keeps the closing section where it was.
    const { scrollY, range } = trackPlaceRef.current;
    if (scrollY > 0) window.scrollTo({ top: scrollY >= range ? scrollY - range : 0, behavior: 'instant' });
  }, [scrollTrack]);

  const stepToStop = useCallback((index: number) => {
    const around = trackAround(sceneRef.current);
    if (!around) return;
    const box = around.track.getBoundingClientRect();
    const range = box.height - around.stage.getBoundingClientRect().height;
    window.scrollTo({ top: window.scrollY + box.top + stopProgress(index, STAR_SYSTEMS.length) * range, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    // A navigation away: the chrome recedes with the copy and the tour holds
    // (the scene holds its own frame: NavigationHold), all without a render,
    // which would lengthen the click's task. One that never replaces the page
    // gives them back.
    let reset: ReturnType<typeof setTimeout> | undefined;
    const recede = (on: boolean) => {
      for (const el of [railRef.current, pauseRef.current, chipsRef.current]) el?.toggleAttribute(NAV_RECEDE_ATTRIBUTE, on);
    };
    const onLeave = () => {
      leavingRef.current = true;
      recede(true);
      clearTimeout(reset);
      reset = setTimeout(() => {
        leavingRef.current = false;
        recede(false);
      }, NAV_RECEDE_RESET_MS);
    };
    window.addEventListener(NAV_START_EVENT, onLeave);
    return () => {
      window.removeEventListener(NAV_START_EVENT, onLeave);
      clearTimeout(reset);
    };
  }, []);

  // pointerOver on star B can fire before pointerOut on star A — only the
  // owning star may clear its own hover
  const handleStarHover = (name: string, hovering: boolean) =>
    setHoveredName((prev) => (hovering ? name : prev === name ? null : prev));

  const hoveredSystem = hoveredName
    ? (STAR_SYSTEMS.find((system) => system.name === hoveredName) ?? null)
    : null;
  const featuredSystem = featuredIndex >= 0 ? STAR_SYSTEMS[featuredIndex] : null;
  // hover overrides the tour; an open card silences the readout entirely
  const tickerSystem = selection ? null : (hoveredSystem ?? featuredSystem);

  useEffect(() => {
    // Hydration-safe capability probe: the server can't know motion
    // preference, input type or WebGL support, so the first client pass
    // decides — and decides again when the reduced-motion setting changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMotionPaused(readMotionPaused());
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    let cancelIdle: (() => void) | undefined;
    const decide = () => {
      cancelIdle?.();
      cancelIdle = undefined;
      if (contextLostRef.current || shouldShowPoster()) {
        setScrollArmed(false);
        setMode('poster');
        return;
      }
      cancelIdle = whenIdle(() => {
        cancelIdle = undefined;
        // every arrival, including a return after reduced motion, starts
        // hidden over the poster, its scroll track waiting for the top again
        setSceneStage('loading');
        setOffscreen(false);
        setScrollArmed(false);
        setMode('scene');
      });
    };
    decide();
    reducedMotion.addEventListener('change', decide);
    return () => {
      reducedMotion.removeEventListener('change', decide);
      cancelIdle?.();
    };
  }, []);

  useEffect(() => {
    // The loop costs nothing before the page has loaded: it is armed only
    // after the load event and an idle period, for a visible page whose
    // visitor allows motion and data (allowsVideo). Reduced motion takes it
    // down again; the viewport's aspect picks its framing, as it picks the
    // poster's.
    if (mode !== 'poster') return;
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    const artDirection = ART_DIRECTION_QUERIES.map((query) => window.matchMedia(query));
    let armed = false;
    let cancelIdle: (() => void) | undefined;
    // the player's chunk carries the loop's manifest; this is where it loads
    let pickVariant: ((posterVariant: string) => SceneVideoVariant | null) | undefined;
    const arm = () => {
      if (armed || cancelIdle || videoUnavailableRef.current || document.readyState !== 'complete') return;
      if (!allowsVideo(readVideoSignals())) return;
      cancelIdle = whenIdle(() => {
        cancelIdle = undefined;
        // hidden or reduced meanwhile: the next visibility or motion change re-arms
        if (!allowsVideo(readVideoSignals())) return;
        armed = true;
        import('./SceneVideo').then(
          ({ videoVariantFor }) => {
            if (!armed) return;
            pickVariant = videoVariantFor;
            // a viewport whose poster has no loop (landscape) keeps the still
            setVideoVariant(videoVariantFor(currentPosterVariant()));
            setVideoArmed(true);
          },
          (error: unknown) => {
            console.warn('[landing] the scene video could not load; keeping the poster', error);
            videoUnavailableRef.current = true;
          },
        );
      });
    };
    const onMotionChange = () => {
      if (!reducedMotion.matches) return arm();
      cancelIdle?.();
      cancelIdle = undefined;
      armed = false;
      setVideoArmed(false);
    };
    const reframe = () => {
      if (armed && pickVariant) setVideoVariant(pickVariant(currentPosterVariant()));
    };
    arm();
    window.addEventListener('load', arm);
    document.addEventListener('visibilitychange', arm);
    reducedMotion.addEventListener('change', onMotionChange);
    for (const query of artDirection) query.addEventListener('change', reframe);
    return () => {
      armed = false;
      window.removeEventListener('load', arm);
      document.removeEventListener('visibilitychange', arm);
      reducedMotion.removeEventListener('change', onMotionChange);
      for (const query of artDirection) query.removeEventListener('change', reframe);
      cancelIdle?.();
    };
  }, [mode]);

  const handleVideoUnavailable = useCallback(() => {
    videoUnavailableRef.current = true;
    setVideoArmed(false);
  }, []);

  useEffect(() => {
    const container = sceneRef.current;
    if (mode !== 'scene' || !container) return;
    const onContextLost = () => {
      console.warn('[landing] WebGL context lost; showing the poster instead');
      contextLostRef.current = true;
      setMode('poster');
    };
    // dispatched at the canvas without bubbling, so listen in the capture phase
    container.addEventListener('webglcontextlost', onContextLost, true);
    return () => container.removeEventListener('webglcontextlost', onContextLost, true);
  }, [mode]);

  useEffect(() => {
    const container = sceneRef.current;
    if (mode !== 'scene' || !container || typeof IntersectionObserver === 'undefined') return;
    // an offscreen canvas stops rendering (demand frameloop) until it returns
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    observer.observe(container);
    return () => observer.disconnect();
  }, [mode]);

  useEffect(() => {
    if (sceneStage !== 'fading') return;
    const fallback = setTimeout(() => setSceneStage('live'), SCENE_CROSSFADE_FALLBACK_MS);
    return () => clearTimeout(fallback);
  }, [sceneStage]);

  const handleSceneReady = useCallback(() => {
    // the pre-paint gate arms motion only for visitors who allow it
    // (prePaint.ts); without it the canvas swaps in at once
    const armed = document.documentElement.getAttribute(MOTION_ATTRIBUTE) === 'on';
    setSceneStage((stage) => (stage === 'loading' ? (armed ? 'fading' : 'live') : stage));
  }, []);

  const handleSceneTransitionEnd = (event: TransitionEvent<HTMLDivElement>) => {
    // the layer's own fade, not a transition inside the scene
    if (event.target === event.currentTarget && event.propertyName === 'opacity') setSceneStage('live');
  };

  const isPoster = mode !== 'scene';
  const video = mode === 'poster' && videoArmed ? videoVariant : null;
  const select = (event: MouseEvent<HTMLAnchorElement>, next: GalacticSelection) => {
    // plain click opens the card; modified/middle clicks keep native
    // link behavior so the hrefs stay real for users and crawlers
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setSelectionOpener(event.currentTarget);
    setSelection(next);
  };
  const selectFromScene = (next: GalacticSelection | null) => {
    setSelectionOpener(null);
    setSelection(next);
  };
  const toggleMotion = () => {
    const next = !motionPaused;
    setMotionPaused(next);
    storeMotionPaused(next);
  };
  const motionLabel = motionPaused ? 'Resume motion' : 'Pause motion';

  return (
    <>
      {/* the server-rendered poster holds until the scene is live over it */}
      {(mode !== 'scene' || sceneStage !== 'live') && <ScenePoster />}
      {video && (
        <SceneVideo key={video.name} variant={video} paused={motionPaused} onUnavailable={handleVideoUnavailable} />
      )}
      {mode === 'scene' && (
        <div
          ref={sceneRef}
          data-scene-stage={sceneStage}
          // lengthens the hero's track (globals.css)
          data-scroll-track={scrollTrack ? 'on' : undefined}
          onTransitionEnd={handleSceneTransitionEnd}
          className="absolute inset-0 z-0 isolate overflow-hidden"
          aria-hidden="true"
        >
          <GalacticScene
            onSelect={selectFromScene}
            featuredName={tickerSystem?.name ?? null}
            onStarHover={handleStarHover}
            onReady={handleSceneReady}
            scrollProgress={scrollProgress}
            // an open card covers the scene, so it stops rendering behind it
            paused={motionPaused || selection !== null || offscreen}
            // holds the poster's frame under the poster; wakes as it fades
            awake={sceneStage !== 'loading'}
          />
        </div>
      )}

      {(mode === 'scene' || video) && (
        // WCAG 2.2.2: orbits, camera drift and the tour (or the touch
        // devices' loop) run indefinitely, so they need a stop control; it
        // sits at the end of the bottom chrome row
        <button
          type="button"
          onClick={toggleMotion}
          aria-label={motionLabel}
          title={motionLabel}
          // read by the hero pill's pulse (GalacticHero), which stops on 'paused'
          data-motion={motionPaused ? 'paused' : 'running'}
          ref={pauseRef}
          className="pointer-events-auto absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-5 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/25 text-foreground/80 backdrop-blur-sm transition-colors hover:border-white/25 hover:text-primary sm:right-8"
        >
          {motionPaused ? (
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      )}

      {mode === 'scene' && (
        <div
          className={`transition-opacity ${selection ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
          aria-hidden={selection ? true : undefined}
          inert={selection ? true : undefined}
          ref={railRef}
        >
          <SystemRail
            activeSystem={tickerSystem}
            onPreview={handleStarHover}
            onSelect={(system, trigger) => {
              setSelectionOpener(trigger);
              setSelection({ kind: 'star', system });
            }}
            tour={
              scrollTrack
                ? { index: scrollOwned ? featuredIndex : NO_SYSTEM, progress: scrollProgress, onStep: stepToStop }
                : undefined
            }
          />
        </div>
      )}

      {/* Keyboard / screen-reader / no-WebGL path to the same cards the
          canvas drives — real anchors, so crawlers get the destinations. */}
      {isPoster ? (
        <nav
          aria-label="Systems orbiting the Chimera core"
          className="pointer-events-auto absolute inset-x-4 bottom-20 z-30 sm:inset-x-8"
          ref={chipsRef}
        >
          <ul className="flex flex-wrap gap-2">
            <li>
              <a
                href={CORE_SELECTION.href}
                className={NAV_LINK_POSTER_CLASS}
                onClick={(event) => select(event, { kind: 'core' })}
              >
                {CORE_SELECTION.name} — {CORE_SELECTION.eyebrow}
                <span className="sr-only">. {CORE_SELECTION.blurb}</span>
              </a>
            </li>
            {STAR_SYSTEMS.map((system) => (
              <li key={system.name}>
                <a
                  href={system.href}
                  className={NAV_LINK_POSTER_CLASS}
                  onClick={(event) => select(event, { kind: 'star', system })}
                >
                  {system.name}
                  <span className="sr-only"> — {system.blurb}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <div className="pointer-events-auto">
          <a
            href={CORE_SELECTION.href}
            className={NAV_LINK_SCENE_CLASS}
            onClick={(event) => select(event, { kind: 'core' })}
          >
            {CORE_SELECTION.name} — {CORE_SELECTION.eyebrow}
            <span className="sr-only">. {CORE_SELECTION.blurb}</span>
          </a>
        </div>
      )}

      {selection && (
        <SelectionCard
          selection={selection}
          onClose={() => setSelection(null)}
          restoreFocusTo={selectionOpener}
        />
      )}
    </>
  );
}
