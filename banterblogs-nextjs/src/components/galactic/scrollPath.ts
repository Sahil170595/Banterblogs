// The landing's scroll tour. The hero is a scroll track with the scene's
// stage stuck to the top of the view; progress through the track (0..1)
// picks the featured system and the camera's pose around the black hole.
// Pure math, no three.js: the backdrop (main bundle) reads the stops, the
// scene chunk the poses.

export type Vec3 = readonly [number, number, number];

/** the opening camera: the frame the poster is a still of */
export const CAMERA_HOME: Vec3 = [0, 6, 28.5];
/** where the black hole sits; the camera always looks here */
export const CAMERA_TARGET: Vec3 = [3, 0, 0];

/** Scroll per system, in viewports: five or six wheel notches a stop. */
export const TRACK_VIEWPORTS_PER_SYSTEM = 0.6;

// The track, its sticky stage and the switch that lengthens it (globals.css).
export const TRACK_ATTRIBUTE = 'data-landing-track';
export const STAGE_ATTRIBUTE = 'data-landing-stage';
export const SCROLL_TRACK_ATTRIBUTE = 'data-scroll-track';
export const TRACK_LENGTH_PROPERTY = '--landing-track-length';

/** the featured index at the very top, where the timer tour runs */
export const NO_SYSTEM = -1;

/** The camera around the hole: azimuth about the vertical axis, elevation above the plane, distance. */
export interface CameraPose {
  azimuth: number;
  elevation: number;
  distance: number;
}

const DEG = Math.PI / 180;
// Over the whole track the camera orbits this far toward +x. That side keeps
// the tilted disk at least as open as the opening view, and the disk's
// doppler-bright limb stays on the left with the halo's.
const AZIMUTH_SWEEP = 50 * DEG;
// a rise that peaks mid-track and the share of it the path keeps at the end
const ELEVATION_RISE = 5 * DEG;
const ELEVATION_SETTLE = 3 * DEG;
// the push-in by the end, as a share of the opening distance: the outer
// orbits stay outside the camera, the disk inside a 16:10 frame
const DISTANCE_PUSH = 0.11;

const HOME_OFFSET: Vec3 = [
  CAMERA_HOME[0] - CAMERA_TARGET[0],
  CAMERA_HOME[1] - CAMERA_TARGET[1],
  CAMERA_HOME[2] - CAMERA_TARGET[2],
];
const HOME_DISTANCE = Math.hypot(...HOME_OFFSET);

export const HOME_POSE: Readonly<CameraPose> = {
  azimuth: Math.atan2(HOME_OFFSET[0], HOME_OFFSET[2]),
  elevation: Math.asin(HOME_OFFSET[1] / HOME_DISTANCE),
  distance: HOME_DISTANCE,
};

// NaN and anything below the top read as the top
const clamp01 = (value: number) => (value > 0 ? Math.min(value, 1) : 0);
// flat at both ends, so the path leaves the opening frame and settles gently
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** The camera's pose at a point on the track. */
export function cameraPoseAt(progress: number, out: CameraPose = { azimuth: 0, elevation: 0, distance: 0 }): CameraPose {
  const p = clamp01(progress);
  const eased = smoothstep(p);
  out.azimuth = HOME_POSE.azimuth + AZIMUTH_SWEEP * eased;
  out.elevation = HOME_POSE.elevation + ELEVATION_RISE * Math.sin(Math.PI * p) + ELEVATION_SETTLE * eased;
  out.distance = HOME_POSE.distance * (1 - DISTANCE_PUSH * eased);
  return out;
}

/** The camera's position relative to the hole. */
export function poseOffset(pose: CameraPose, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const horizontal = pose.distance * Math.cos(pose.elevation);
  out[0] = horizontal * Math.sin(pose.azimuth);
  out[1] = pose.distance * Math.sin(pose.elevation);
  out[2] = horizontal * Math.cos(pose.azimuth);
  return out;
}

/**
 * The horizontal axis (x, z) the ambient drift and pointer parallax move the
 * camera along: world x at the opening frame, turned with the camera as it
 * orbits, so the drift keeps its direction on screen.
 */
export function driftAxis(pose: CameraPose): [number, number] {
  const turn = pose.azimuth - HOME_POSE.azimuth;
  return [Math.cos(turn), -Math.sin(turn)];
}

/** The system a point on the track features: none at the very top, then one band each. */
export function featuredIndexAt(progress: number, count: number): number {
  if (!(progress > 0)) return NO_SYSTEM;
  return Math.min(count - 1, Math.floor(progress * count));
}

/** Where a system's stop sits on the track: the middle of its band. */
export function stopProgress(index: number, count: number): number {
  return (index + 0.5) / count;
}

// to a thousandth of a viewport (under a pixel), so the style reads 6.4, not 6.3999999999999995
const LENGTH_PRECISION = 1000;

/** The track's height in viewports: the one-screen stage, then the scroll for every system. */
export function trackLengthViewports(count: number): number {
  return Math.round((1 + count * TRACK_VIEWPORTS_PER_SYSTEM) * LENGTH_PRECISION) / LENGTH_PRECISION;
}

/**
 * Progress through the track from its box in the view: 0 while its top is at
 * or below the top of the view, 1 once the stage has stuck for the whole
 * range. A track no taller than its stage (the poster, or a browser without
 * the tall track) stays at the top.
 */
export function trackProgress(trackTop: number, trackHeight: number, stageHeight: number): number {
  const range = trackHeight - stageHeight;
  if (!(range > 0)) return 0;
  return clamp01(-trackTop / range);
}

/** The latest progress, read per frame without a React render. */
export interface ProgressSignal {
  readonly value: number;
  set(progress: number): void;
  subscribe(listener: (progress: number) => void): () => void;
}

export function createProgressSignal(): ProgressSignal {
  let value = 0;
  const listeners = new Set<(progress: number) => void>();
  return {
    get value() {
      return value;
    },
    set(progress) {
      if (progress === value) return;
      value = progress;
      for (const listener of listeners) listener(progress);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
