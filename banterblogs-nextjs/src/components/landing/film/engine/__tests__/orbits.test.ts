import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BrightStars, IMAGES, ORBITS, Star, onAndOn, timeOf } from '../galaxy/orbits';
import { seenNear, shadowFrom } from '../galaxy/sagittarius';
import { LensFlight } from '../lensFlight';
import { CameraPath } from '../path';

const SHAPES = { laptop: 1440 / 900, tablet: 820 / 1180, phone: 390 / 844 };
/** where Chimera is told; where the hole is more than a dot, and where the lens is about to go through it; and a step between */
const TOLD = 9.8;
const WAY = { from: 9.45, to: 11.9, step: 0.05 };
/** the far side is not drawn here: any cut after the way will do */
const CUT = 11.96;
/** a picture of so many lines */
const LINES = 900;
/** seconds into the film, and for how long somebody may stay, looked at so often */
const STAY = { from: 12, for: 600, every: 0.5 };
/** moments of a round that are looked at */
const MOMENTS = 150;
/** seconds the slowest of them takes for a round, and moments of that at which they are looked at as they are drawn */
const LONGEST = 93;
const DRAWN = 60;

/** where the lens is from the hole, in radii of that, and where a way in the galaxy is in the picture, in px from its middle */
function lensAt(aspect: number) {
  const path = new CameraPath();
  path.layout(aspect);
  const flight = new LensFlight();
  flight.layout(aspect, path, CUT);
  const camera = new THREE.PerspectiveCamera(30, aspect, 0.05, 400);
  return (u: number) => {
    path.pose(camera, u);
    camera.updateMatrixWorld();
    const { frame, from } = flight.at(u, camera);
    if (!from) throw new Error(`there is no hole at ${u}`);
    const placeOf = ({ x, y, z }: THREE.Vector4) => {
      const way = new THREE.Vector3(x, y, z).applyMatrix3(frame).transformDirection(camera.matrixWorldInverse);
      const isAhead = way.z < 0;
      way.applyMatrix4(camera.projectionMatrix);
      return { x: (way.x * LINES * aspect) / 2, y: (way.y * LINES) / 2, isIn: isAhead && Math.max(Math.abs(way.x), Math.abs(way.y)) < 1 };
    };
    return { from: from.clone(), placeOf };
  };
}

describe('the bright stars that go round the hole', () => {
  it('are a dozen to twenty, on long ellipses that are tilted every way', () => {
    expect(ORBITS.length).toBeGreaterThanOrEqual(12);
    expect(ORBITS.length).toBeLessThanOrEqual(20);
    const poles = ORBITS.map((orbit) => {
      const star = new Star(orbit);
      const at = star.placeAt(0).at.clone();
      return at.cross(star.placeAt(star.takes / 5).at).normalize();
    });
    const alike = poles.flatMap((pole, i) => poles.slice(0, i).map((other) => pole.angleTo(other)));
    expect(Math.min(...alike), 'no two in one plane').toBeGreaterThan(0.05);
    for (const { large, near } of ORBITS) expect(1 - near / large).toBeGreaterThan(0.35);
  });

  it('go as Kepler says: round and round, fast near the hole and slow far off', () => {
    for (const orbit of ORBITS) {
      const star = new Star(orbit);
      const [first, last] = [ORBITS[0], orbit];
      expect(star.takes / new Star(first).takes).toBeCloseTo((last.large / first.large) ** 1.5, 6);
      const rounds = Array.from({ length: MOMENTS }, (_, i) => {
        const { at, runs } = star.placeAt((star.takes * i) / MOMENTS);
        return { off: at.length(), speed: runs.length(), at: at.clone(), runs: runs.clone() };
      });
      const byOff = [...rounds].sort((a, b) => a.off - b.off);
      expect(byOff[0].off).toBeCloseTo(orbit.near, 1);
      expect(byOff[MOMENTS - 1].off).toBeCloseTo(2 * orbit.large - orbit.near, 1);
      expect(byOff[0].speed).toBeGreaterThan(1.5 * byOff[MOMENTS - 1].speed);
      expect(byOff[0].speed).toBeLessThan(0.75);
      // the way it goes is the way to where it is next, but for how much that turns in between
      rounds.slice(1).forEach(({ at }, i) => expect(at.clone().sub(rounds[i].at).angleTo(rounds[i].runs)).toBeLessThan(0.3));
      expect(star.placeAt(star.takes).at.distanceTo(rounds[0].at)).toBeLessThan(1e-6);
    }
  });

  it.each(Object.entries(SHAPES))('never come before the black disc and its words, nor close by the lens, on a %s', (_, aspect) => {
    const at = lensAt(aspect);
    const nearest = { share: Infinity, away: Infinity, drawn: Infinity };
    const stars = new BrightStars();
    for (let u = WAY.from; u < WAY.to; u += WAY.step) {
      const far = at(u).from.length();
      const lens = new THREE.Vector3(far, 0, 0);
      const disc = Math.sin(shadowFrom(far));
      // and as they are drawn, for as long as the slowest takes
      const toHole = at(u).from.clone().negate().normalize();
      for (let i = 0; i < DRAWN; i++) {
        stars.see(at(u).from, onAndOn((LONGEST * i) / DRAWN));
        for (const { x, y, z, w } of stars.ways) if (w > 0) nearest.drawn = Math.min(nearest.drawn, new THREE.Vector3(x, y, z).angleTo(toHole) / shadowFrom(far));
      }
      for (const orbit of ORBITS) {
        const star = new Star(orbit);
        for (let i = 0; i < MOMENTS; i++) {
          const place = star.placeAt((star.takes * i) / MOMENTS).at;
          nearest.away = Math.min(nearest.away, place.distanceTo(lens));
          const before = place.angleTo(lens);
          // only what is before the hole can be before the disc
          if (before > Math.PI / 2 || place.length() > far) continue;
          nearest.share = Math.min(nearest.share, Math.sin(seenNear(Math.PI - before, place.length(), far).seen) / disc);
        }
      }
    }
    expect(nearest.share).toBeGreaterThan(1);
    expect(nearest.drawn).toBeGreaterThan(1);
    // it would be a lamp
    expect(nearest.away).toBeGreaterThan(2);
  });

  it('are so far on that one or two of them always sweep past while somebody reads', () => {
    /** px in a second: a glance sees it move, and the eye can follow it */
    const SWEEPS = { least: 40, most: 420 };
    const { from, placeOf } = lensAt(SHAPES.laptop)(TOLD);
    const stars = new BrightStars();
    const seen = () => stars.ways.filter((__, i) => i % 2 === 0).map((way) => ({ ...placeOf(way), isIn: way.w > 0 && placeOf(way).isIn }));
    stars.see(from, onAndOn(STAY.from - STAY.every));
    let before = seen();
    const counts: number[] = [];
    for (let time = STAY.from; time < STAY.from + STAY.for; time += STAY.every) {
      stars.see(from, onAndOn(time));
      const now = seen();
      counts.push(
        now.filter(({ x, y, isIn }, i) => {
          const speed = Math.hypot(x - before[i].x, y - before[i].y) / STAY.every;
          return isIn && before[i].isIn && speed > SWEEPS.least && speed < SWEEPS.most;
        }).length,
      );
      before = now;
    }
    expect(Math.min(...counts), 'at the emptiest moment').toBeGreaterThan(0);
    expect(counts.filter((count) => count > 1).length / counts.length, 'two and more').toBeGreaterThan(0.85);
    expect(counts.reduce((sum, count) => sum + count, 0) / counts.length, 'on the whole: single stars, and no swarm').toBeLessThan(8);
  });
});

describe('a bright star in the picture', () => {
  const stars = new BrightStars();
  /** the lens may come from anywhere but from right above */
  const from = (far: number) => new THREE.Vector3(-0.9, 0.2, 0.3).setLength(far);
  const drawn = (far: number, time: number) => {
    stars.see(from(far), onAndOn(time));
    return stars.ways.flatMap((way, i) => (way.w > 0 ? [{ way: way.clone(), light: stars.lights[i].clone(), isSecond: i % 2 === 1 }] : []));
  };

  it('is a point: a few pixels wide, white with a breath of warmth or of blue', () => {
    let count = 0;
    for (let time = 0; time < 200; time += 10) {
      for (const { way, light } of drawn(9, time)) {
        count++;
        // from its middle to where most of it is gone
        expect(way.w).toBeGreaterThan(0.8);
        expect(way.w).toBeLessThan(2);
        expect(new THREE.Vector3(way.x, way.y, way.z).length()).toBeCloseTo(1, 5);
        expect(Math.max(...light.toArray()) / Math.min(...light.toArray())).toBeLessThan(1.7);
        expect(light.y).toBeLessThan(30);
      }
    }
    expect(count).toBeGreaterThan(20 * ORBITS.length);
    expect(stars.ways).toHaveLength(IMAGES);
  });

  it('is seen once more on the other side of the hole, close by its edge and fainter, where it is behind it', () => {
    const [far, time] = [9, 33];
    const images = drawn(far, time).filter(({ isSecond }) => isSecond);
    expect(images.length).toBeGreaterThan(0);
    const ahead = from(far).negate();
    for (const { way } of images) {
      const share = Math.sin(new THREE.Vector3(way.x, way.y, way.z).angleTo(ahead)) / Math.sin(shadowFrom(far));
      expect(share).toBeGreaterThan(1);
      expect(share).toBeLessThan(1.6);
    }
  });

  it('is one light with all the others from light years off, and small behind the line-up', () => {
    expect(drawn(3000, 0)).toHaveLength(0);
    const [near, away] = [9, 85].map((far) => Math.max(...drawn(far, 0).map(({ way }) => way.w)));
    expect(away).toBeLessThan(0.75 * near);
  });
});

describe("the clock of a phone's loop", () => {
  const [SECONDS, FRAMES] = [7, 210];
  const STARS = Array.from({ length: 50 }, (_, i) => i / 49);
  const at = (own: number, frame: number) => timeOf(own, { time: 12 + (SECONDS * frame) / FRAMES, over: frame / FRAMES, seconds: SECONDS });

  it('is the film\'s own where there is no loop', () => {
    for (const own of STARS) expect(timeOf(own, onAndOn(31.5))).toEqual({ time: 31.5, there: 1 });
  });

  it('closes: after its last frame every star is where it was in the first, with all of its light', () => {
    for (const own of STARS) {
      expect(at(own, 0)).toEqual({ time: 12, there: 1 });
      expect(at(own, FRAMES).time).toBeCloseTo(12, 9);
      expect(at(own, FRAMES).there).toBe(1);
    }
  });

  it('sends each back once, at a moment of its own and in the dark', () => {
    const moments = STARS.map((own) => {
      const back = Array.from({ length: FRAMES }, (_, frame) => frame).filter((frame) => at(own, frame + 1).time < at(own, frame).time);
      expect(back).toHaveLength(1);
      expect(at(own, back[0]).there).toBeLessThan(0.1);
      return back[0];
    });
    // never many at once
    expect(new Set(moments).size).toBeGreaterThan(0.9 * STARS.length);
  });
});
