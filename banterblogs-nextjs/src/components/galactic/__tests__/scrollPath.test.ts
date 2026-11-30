import { describe, expect, it, vi } from 'vitest';
import { DISK_OUTER_RADIUS, SHADOW_RADIUS } from '../BlackHole';
import {
  CAMERA_HOME,
  CAMERA_TARGET,
  HOME_POSE,
  NO_SYSTEM,
  TRACK_VIEWPORTS_PER_SYSTEM,
  cameraPoseAt,
  createProgressSignal,
  driftAxis,
  featuredIndexAt,
  poseOffset,
  stopProgress,
  trackLengthViewports,
  trackProgress,
  type CameraPose,
} from '../scrollPath';
import { STAR_SYSTEMS } from '../systems';

// The landing's scroll tour: progress through the scroll track (0..1) picks
// the featured system and the camera's pose around the black hole. At 0 the
// camera is today's opening frame, the one the poster is a still of.

const COUNT = STAR_SYSTEMS.length;
const SAMPLES = 1000;
const DEG = Math.PI / 180;
// the steepest the path may look down on the disk, above the opening view
const MAX_EXTRA_ELEVATION = 10 * DEG;
// "push in modestly": never closer than this share of the opening distance
const MIN_DISTANCE_SHARE = 0.85;
// a sample step (1/1000 of the track) may turn or lift the camera this far
const MAX_ANGLE_STEP = 0.5 * DEG;
const MAX_DISTANCE_STEP = 0.05;
const samples = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
const position = (pose: CameraPose) => poseOffset(pose).map((v, k) => v + CAMERA_TARGET[k]);

describe('scroll tour camera path', () => {
  it('starts on the opening frame: the camera at (0, 6, 28.5) looking at the hole', () => {
    expect(CAMERA_HOME).toEqual([0, 6, 28.5]);
    expect(CAMERA_TARGET).toEqual([3, 0, 0]);
    expect(cameraPoseAt(0)).toEqual(HOME_POSE);
    position(cameraPoseAt(0)).forEach((v, k) => expect(v).toBeCloseTo(CAMERA_HOME[k], 12));
    // the drift and the pointer parallax run along world x there, as before
    const [axisX, axisZ] = driftAxis(cameraPoseAt(0));
    expect(axisX).toBe(1);
    expect(Math.abs(axisZ)).toBe(0);
  });

  it('sweeps around the hole and pushes in modestly by the end', () => {
    const end = cameraPoseAt(1);
    expect(end.azimuth - HOME_POSE.azimuth).toBeGreaterThanOrEqual(30 * DEG);
    expect(end.distance).toBeLessThan(HOME_POSE.distance);
    expect(end.distance).toBeGreaterThanOrEqual(HOME_POSE.distance * MIN_DISTANCE_SHARE);
    for (let i = 1; i < samples.length; i++) {
      expect(cameraPoseAt(samples[i]).azimuth).toBeGreaterThanOrEqual(cameraPoseAt(samples[i - 1]).azimuth);
    }
  });

  it('never flies through the disk or into the shadow, and keeps the disk as open as the opening view', () => {
    for (const p of samples) {
      const pose = cameraPoseAt(p);
      // outside the disk's rim, so no path can cross the disk sheet
      expect(pose.distance).toBeGreaterThan(DISK_OUTER_RADIUS);
      expect(pose.distance).toBeGreaterThan(SHADOW_RADIUS);
      expect(pose.distance).toBeGreaterThanOrEqual(HOME_POSE.distance * MIN_DISTANCE_SHARE);
      expect(pose.elevation).toBeGreaterThanOrEqual(HOME_POSE.elevation);
      expect(pose.elevation).toBeLessThanOrEqual(HOME_POSE.elevation + MAX_EXTRA_ELEVATION);
      expect(position(pose)[1]).toBeGreaterThan(0);
    }
  });

  it('moves continuously: no sample step jumps the camera', () => {
    for (let i = 1; i < samples.length; i++) {
      const [a, b] = [cameraPoseAt(samples[i - 1]), cameraPoseAt(samples[i])];
      expect(Math.abs(b.azimuth - a.azimuth)).toBeLessThan(MAX_ANGLE_STEP);
      expect(Math.abs(b.elevation - a.elevation)).toBeLessThan(MAX_ANGLE_STEP);
      expect(Math.abs(b.distance - a.distance)).toBeLessThan(MAX_DISTANCE_STEP);
    }
  });

  it('clamps progress outside the track, and reads a broken measurement as the top', () => {
    expect(cameraPoseAt(-0.5)).toEqual(cameraPoseAt(0));
    expect(cameraPoseAt(2)).toEqual(cameraPoseAt(1));
    expect(cameraPoseAt(Number.NaN)).toEqual(HOME_POSE);
  });

  it('turns the drift axis with the camera, so the drift keeps its direction on screen', () => {
    // the axis against the camera's horizontal line of sight
    const againstSight = (pose: CameraPose) => {
      const [x, z] = driftAxis(pose);
      const [ox, , oz] = poseOffset(pose);
      return (x * ox + z * oz) / Math.hypot(ox, oz);
    };
    for (const p of [0.25, 0.5, 1]) {
      const pose = cameraPoseAt(p);
      const [x, z] = driftAxis(pose);
      expect(Math.hypot(x, z)).toBeCloseTo(1, 12);
      expect(againstSight(pose)).toBeCloseTo(againstSight(HOME_POSE), 12);
    }
  });

  it('writes into a caller-owned pose and offset, so a frame allocates nothing', () => {
    const pose: CameraPose = { azimuth: 0, elevation: 0, distance: 0 };
    expect(cameraPoseAt(0.5, pose)).toBe(pose);
    expect(pose).toEqual(cameraPoseAt(0.5));
    const offset: [number, number, number] = [0, 0, 0];
    expect(poseOffset(pose, offset)).toBe(offset);
    expect(offset).toEqual(poseOffset(pose));
  });
});

describe('scroll tour stops', () => {
  it('features nothing at the very top, then each system in turn, the last at the end', () => {
    expect(featuredIndexAt(0, COUNT)).toBe(NO_SYSTEM);
    expect(featuredIndexAt(Number.NaN, COUNT)).toBe(NO_SYSTEM);
    expect(featuredIndexAt(1e-6, COUNT)).toBe(0);
    expect(featuredIndexAt(1, COUNT)).toBe(COUNT - 1);
    expect(featuredIndexAt(2, COUNT)).toBe(COUNT - 1);
    const seen = new Set(samples.slice(1).map((p) => featuredIndexAt(p, COUNT)));
    expect([...seen]).toEqual(STAR_SYSTEMS.map((_, i) => i));
    for (let i = 1; i < samples.length; i++) {
      expect(featuredIndexAt(samples[i], COUNT)).toBeGreaterThanOrEqual(featuredIndexAt(samples[i - 1], COUNT));
    }
  });

  it('puts each system’s stop inside its own band, in order', () => {
    STAR_SYSTEMS.forEach((_, i) => {
      expect(featuredIndexAt(stopProgress(i, COUNT), COUNT)).toBe(i);
      if (i > 0) expect(stopProgress(i, COUNT)).toBeGreaterThan(stopProgress(i - 1, COUNT));
    });
    expect(stopProgress(0, COUNT)).toBeGreaterThan(0);
    expect(stopProgress(COUNT - 1, COUNT)).toBeLessThanOrEqual(1);
  });

  it('gives each system 0.5 to 0.7 of a viewport of scroll, after the one-screen stage', () => {
    expect(TRACK_VIEWPORTS_PER_SYSTEM).toBeGreaterThanOrEqual(0.5);
    expect(TRACK_VIEWPORTS_PER_SYSTEM).toBeLessThanOrEqual(0.7);
    expect(trackLengthViewports(COUNT)).toBeCloseTo(1 + COUNT * TRACK_VIEWPORTS_PER_SYSTEM, 12);
  });
});

describe('scroll track progress', () => {
  const HEIGHT = 5760;
  const STAGE = 900;

  it('runs 0..1 over the range where the stage sticks', () => {
    expect(trackProgress(0, HEIGHT, STAGE)).toBe(0);
    expect(trackProgress(-(HEIGHT - STAGE) / 2, HEIGHT, STAGE)).toBe(0.5);
    expect(trackProgress(-(HEIGHT - STAGE), HEIGHT, STAGE)).toBe(1);
  });

  it('clamps above and below the track', () => {
    expect(trackProgress(120, HEIGHT, STAGE)).toBe(0);
    expect(trackProgress(-HEIGHT, HEIGHT, STAGE)).toBe(1);
  });

  it('reads a track no taller than its stage (no tall track) as the top', () => {
    expect(trackProgress(-200, STAGE, STAGE)).toBe(0);
    expect(trackProgress(-200, STAGE - 10, STAGE)).toBe(0);
  });
});

describe('scroll progress signal', () => {
  it('holds the latest progress and tells subscribers only when it changes', () => {
    const signal = createProgressSignal();
    const listener = vi.fn();
    expect(signal.value).toBe(0);
    const stop = signal.subscribe(listener);
    signal.set(0.25);
    signal.set(0.25);
    signal.set(0.5);
    expect(signal.value).toBe(0.5);
    expect(listener.mock.calls).toEqual([[0.25], [0.5]]);

    stop();
    signal.set(0.75);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(signal.value).toBe(0.75);
  });
});
