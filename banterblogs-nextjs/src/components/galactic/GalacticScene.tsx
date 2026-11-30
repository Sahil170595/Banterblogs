'use client';

import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import { NAV_RECEDE_RESET_MS, NAV_START_EVENT } from '@/components/motion/navRecede';
import { BlackHole } from './BlackHole';
import {
  SCENE_BACKGROUND,
  SCENE_CONTEXT_ATTRIBUTES,
  SCENE_OPENING_RENDER_MS,
  createWarmupGate,
  sceneTimeRate,
} from './sceneOpening';
import {
  CAMERA_HOME,
  CAMERA_TARGET,
  HOME_POSE,
  cameraPoseAt,
  driftAxis,
  poseOffset,
  type CameraPose,
  type ProgressSignal,
} from './scrollPath';
import { StarSystems } from './StarSystems';
import { Starfield } from './Starfield';
import type { GalacticSelection } from './systems';

// Camera rig: the scroll tour's path around the hole (scrollPath.ts), plus a
// slow ambient drift and pointer parallax, eased. The camera looks at the
// black hole, so it sits at the centre of every viewport.

const CAMERA_BASE = new THREE.Vector3(...CAMERA_HOME);
const TARGET_OFFSET = new THREE.Vector3(...CAMERA_TARGET);
const HOME_OFFSET = poseOffset(HOME_POSE);
// pointer parallax reach, world units at full deflection
const PARALLAX_X = 1.6;
const PARALLAX_Y = 1.0;
// ambient drift: rates (rad per scene second) and reach (world units)
const DRIFT_X_RATE = 0.05;
const DRIFT_X_REACH = 2.2;
const DRIFT_Y_RATE = 0.033;
const DRIFT_Y_REACH = 1.1;
// drift and parallax easing (1/s)
const DRIFT_DAMPING = 1.2;
// the scroll path's easing (1/s): the camera trails the scroll by ~0.3 s
const SCROLL_DAMPING = 3.5;
// the longest step the path eases over: after a held (demand) loop, the
// next frame's delta spans the whole pause and would snap the camera
const MAX_SCROLL_STEP_S = 0.1;
// a pose this close to the path, in radians and world units, is on it
const POSE_SETTLED = 1e-4;
// adaptive resolution: step down when the GPU can't hold framerate
const DPR_MAX = 1.75;
const DPR_MIN = 1;
// runs before every other useFrame subscriber (they read clock.elapsedTime);
// a negative priority does not take rendering over from EffectComposer
const SCENE_CLOCK_PRIORITY = -1;
const MS_PER_SECOND = 1000;

// Every ambient mover reads scene time (clock.elapsedTime, set by
// SceneClock), never the frame delta, so a held clock holds the whole frame.
// At scene time 0 and the top of the page the camera rests at CAMERA_BASE:
// the frame the poster is a still of. The scroll path alone runs on real
// frame time, so the camera answers the reader while the clock is held
// ("Pause motion", an open card), drawing frames on demand until it settles.
function CameraRig({ scrollProgress }: { scrollProgress: ProgressSignal }) {
  const { camera, pointer, invalidate } = useThree();
  const look = useRef(new THREE.Vector3().copy(TARGET_OFFSET));
  const lastSceneTime = useRef(0);
  const pose = useRef<CameraPose>({ ...HOME_POSE });
  const goal = useRef<CameraPose>({ ...HOME_POSE });
  const offset = useRef<[number, number, number]>([0, 0, 0]);
  // drift and parallax, along the drift axis and world y
  const drift = useRef({ x: 0, y: 0 });

  useEffect(() => scrollProgress.subscribe(() => invalidate()), [scrollProgress, invalidate]);

  useFrame(({ clock }, frameDelta) => {
    const t = clock.elapsedTime;
    const sceneDelta = t - lastSceneTime.current;
    lastSceneTime.current = t;

    const step = Math.min(frameDelta, MAX_SCROLL_STEP_S);
    const target = cameraPoseAt(scrollProgress.value, goal.current);
    const current = pose.current;
    current.azimuth = THREE.MathUtils.damp(current.azimuth, target.azimuth, SCROLL_DAMPING, step);
    current.elevation = THREE.MathUtils.damp(current.elevation, target.elevation, SCROLL_DAMPING, step);
    current.distance = THREE.MathUtils.damp(current.distance, target.distance, SCROLL_DAMPING, step);
    const settled =
      Math.abs(current.azimuth - target.azimuth) < POSE_SETTLED &&
      Math.abs(current.elevation - target.elevation) < POSE_SETTLED &&
      Math.abs(current.distance - target.distance) < POSE_SETTLED;
    if (settled) Object.assign(current, target);
    else invalidate();

    const sway = drift.current;
    sway.x = THREE.MathUtils.damp(sway.x, Math.sin(t * DRIFT_X_RATE) * DRIFT_X_REACH + pointer.x * PARALLAX_X, DRIFT_DAMPING, sceneDelta);
    sway.y = THREE.MathUtils.damp(sway.y, Math.sin(t * DRIFT_Y_RATE) * DRIFT_Y_REACH - pointer.y * PARALLAX_Y, DRIFT_DAMPING, sceneDelta);

    // the base plus the pose's change from home: exactly CAMERA_BASE at home
    const [x, y, z] = poseOffset(current, offset.current);
    const [axisX, axisZ] = driftAxis(current);
    camera.position.set(
      CAMERA_BASE.x + (x - HOME_OFFSET[0]) + axisX * sway.x,
      CAMERA_BASE.y + (y - HOME_OFFSET[1]) + sway.y,
      CAMERA_BASE.z + (z - HOME_OFFSET[2]) + axisZ * sway.x,
    );
    camera.lookAt(look.current);
  });

  return null;
}

// Owns scene time. It holds at 0 until the scene wakes (the poster frame),
// then runs at sceneTimeRate as the wake eases in, and stands still while
// paused. Paused also means frameloop 'demand': frames render only when
// something invalidates (resize, hover glow), and they see the held time.
// R3F rewrites elapsedTime every frame and zeroes it on a frameloop switch;
// setting it here first makes every subscriber see scene time instead.
function SceneClock({ paused, awake }: { paused: boolean; awake: boolean }) {
  const clock = useThree((state) => state.clock);
  const sceneTime = useRef(0);
  const sinceWakeMs = useRef(0);

  useFrame((_, delta) => {
    if (awake) sinceWakeMs.current += delta * MS_PER_SECOND;
    if (!paused) sceneTime.current += delta * sceneTimeRate(sinceWakeMs.current);
    clock.elapsedTime = sceneTime.current;
  }, SCENE_CLOCK_PRIORITY);

  return null;
}

/**
 * A navigation away (navRecede's NAV_START_EVENT) stops the render loop, so
 * the GPU and the main thread go to the next page, through the scene's own
 * store rather than a React render: pausing through props re-rendered the
 * whole scene inside the click's task. A navigation that never replaces the
 * page lets it run again as it ran before.
 */
export function NavigationHold({ frozen }: { frozen: boolean }) {
  const setFrameloop = useThree((state) => state.setFrameloop);
  const frozenRef = useRef(frozen);
  useEffect(() => {
    frozenRef.current = frozen;
  }, [frozen]);

  useEffect(() => {
    let reset: ReturnType<typeof setTimeout> | undefined;
    const hold = () => {
      setFrameloop('never');
      clearTimeout(reset);
      reset = setTimeout(() => setFrameloop(frozenRef.current ? 'demand' : 'always'), NAV_RECEDE_RESET_MS);
    };
    window.addEventListener(NAV_START_EVENT, hold);
    return () => {
      window.removeEventListener(NAV_START_EVENT, hold);
      clearTimeout(reset);
    };
  }, [setFrameloop]);

  return null;
}

// Reports once, when the scene is warm (sceneOpening.ts). Subscribers run
// just before a frame is drawn, in the same task, so the state update this
// triggers lands after that frame.
function SceneReadySignal({ onReady }: { onReady: () => void }) {
  const [isWarm] = useState(createWarmupGate);
  const reported = useRef(false);
  useFrame(() => {
    if (reported.current || !isWarm(performance.now())) return;
    reported.current = true;
    onReady();
  });
  return null;
}

interface GalacticSceneProps {
  onSelect: (selection: GalacticSelection | null) => void;
  /** system narrated by the tracking ticker — its label/orbit glow like a hover */
  featuredName: string | null;
  onStarHover: (name: string, hovering: boolean) => void;
  /** the scene is drawing steadily; the poster over it can fade out */
  onReady: () => void;
  /** "Pause motion", a selection card covering the scene, or an offscreen canvas */
  paused: boolean;
  /** false holds the opening frame the poster shows; true lets time run */
  awake: boolean;
  /** the reader's progress through the scroll track, read per frame */
  scrollProgress: ProgressSignal;
}

export default function GalacticScene({ onSelect, featuredName, onStarHover, onReady, paused, awake, scrollProgress }: GalacticSceneProps) {
  const [dpr, setDpr] = useState(1.5);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOpened(true), SCENE_OPENING_RENDER_MS);
    return () => clearTimeout(timer);
  }, []);
  const frozen = paused && opened;

  return (
    <Canvas
      camera={{ position: CAMERA_BASE.toArray(), fov: 42, near: 0.1, far: 400 }}
      dpr={dpr}
      frameloop={frozen ? 'demand' : 'always'}
      gl={{ ...SCENE_CONTEXT_ATTRIBUTES, antialias: false, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
      onPointerMissed={() => onSelect(null)}
    >
      {/* integrated GPUs get a resolution step-down instead of permanent jank;
          unmounted while frozen, where sparse frames would read as a stall */}
      {!frozen && (
        <PerformanceMonitor
          onIncline={() => setDpr(DPR_MAX)}
          onDecline={() => setDpr(DPR_MIN)}
        />
      )}
      <SceneClock paused={paused} awake={awake} />
      <NavigationHold frozen={frozen} />
      <SceneReadySignal onReady={onReady} />
      <color attach="background" args={[SCENE_BACKGROUND]} />
      <CameraRig scrollProgress={scrollProgress} />
      <Starfield />
      <group position={TARGET_OFFSET.toArray()}>
        <BlackHole onSelect={onSelect} />
        <StarSystems featuredName={featuredName} onSelect={onSelect} onHover={onStarHover} />
      </group>
      {/* multisampling off: EffectComposer defaults to 8x MSAA in WebGL2,
          silently negating antialias:false; bloom hides aliasing anyway */}
      <EffectComposer multisampling={0}>
        <Bloom intensity={0.5} luminanceThreshold={0.62} luminanceSmoothing={0.18} mipmapBlur radius={0.55} levels={5} />
      </EffectComposer>
    </Canvas>
  );
}
