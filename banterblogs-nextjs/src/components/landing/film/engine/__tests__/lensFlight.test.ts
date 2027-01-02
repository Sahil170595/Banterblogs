import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { actById, CAPTION_FADE } from '../../../acts';
import { screensAt, uAtScreens } from '../../../pace';
import { gateway, thisSite } from '../../acts';
import { CLOSE, gasFrom, glowFrom, isAtHome } from '../galaxy/galaxy';
import { seenNear, shadowFrom } from '../galaxy/sagittarius';
import { CORE, LensFlight } from '../lensFlight';
import { CameraPath, COMPOSED_FOR, type Sway } from '../path';
import { swayAt } from '../picture';
import { timedAct } from '../timeline';

const SHAPES = { laptop: 1440 / 900, phone: 390 / 844, tablet: 820 / 1180 } as const;
/** half of the black disc behind the line-up, to half of the picture's height: everything else there stands round it */
const OUTRANKS: Readonly<Record<string, number>> = { laptop: 0.15, phone: 0.085, tablet: 0.11 };
const { hall } = thisSite;
/** from here the camera of the far side draws the picture */
const CUT = timedAct('this-site').at(hall.cut);
const ARCHIVE = new THREE.Vector3(0, hall.height, -hall.distance);
/** where Chimera is told, where the machines stand in line, and where the last act comes to rest */
const RESTS = { chimera: 9.8, lineUp: 11.1, archive: 13.6 };
/** from the last machine to the hole, and from the line-up through it */
const DIVES = { first: [8.9, RESTS.chimera], second: [11.46, 12.6] } as const;
/** screens of scroll in one frame of a flick, and the most that u goes in it: in the dives it goes less far (pace.ts) */
const STEP = 0.01;
/** the most that the lens comes nearer to the hole in it, as a share of the way that is left, and the most it moves aside, in radians about the hole */
const LEAP = { nearer: 0.3, aside: 0.1 };
/** screens of scroll in one frame while somebody watches the dives, and the most the picture turns in it, in radians */
const FRAME = 0.0074;
const FASTEST = 0.04;
/** screens of scroll in one frame of somebody who goes on to the next act, and the most that the disc shrinks in it on the way back, as a share */
const PULL = 0.0208;
const SHRINKS = 0.1;
/** the words of Chimera take up so much of the disc they stand in, from its middle */
const WORDS = 0.75;
/** The bright part of the gas about the hole reaches so far out, in radii of the disc, and the shade under the page's header so far down, in px. */
const GAS = 2;
const HEADER = 88;
/** Where the hole is a disc and no dot (u), and how far over the plane the lens is there: degrees. Much farther, and the band were out of the picture. */
const BOW = { from: 9.5, to: 12, over: [8, 14] } as const;
/** Behind the line-up the middle of the bow stands no farther over the picture than this, as a share of its height: its lower half is in it then. */
const BOW_RISES = 0.125;
/** as good as endlessly far behind the hole, in radii of that */
const ENDLESS = 1e5;
/** this much of the sky is none */
const NOTHING = 0.01;
/** half the angle of the window onto the sky when that is open: its rim is behind the lens */
const OPEN = THREE.MathUtils.degToRad(150);
/** inside this share of it the sky is as bright as it gets (galaxy/shaders/lensing.ts) */
const WHOLE = 0.55;
/** radius of the tunnel, and when it begins to open (u) */
const TUNNEL = { radius: 3, opens: timedAct('this-site').at(hall.unroll[0]) };
/** what lies in the middle of another thing is no farther from there, in radians */
const IN_THE_MIDDLE = 0.02;
/** the most the picture may move where one camera takes over from the other, in radians: a pixel or two */
const SEAM = 0.002;
/** All of the crowd about the hole is there here, and here, where that is a dot, most of it; so much of it around the words, and behind the names. */
const CROWDED = { from: 9.3, hole: 9.5, words: [0.005, 0.1], names: 0.2 } as const;
const AHEAD = new THREE.Vector3(0, 0, -1);
/** at these the lens stands where the maps of the sky are drawn from; and some at which it does not */
const HOMES = [0, RESTS.archive];
const AWAY = [0.01, 1.4, 8.05, RESTS.chimera, RESTS.lineUp, 12.05, 12.3, 13.5];
/** a picture of so many lines, and the most that any of its sky may move at once, in its pixels; the other camera may be a little off */
const LINES = 1080;
const AT_ONCE = { most: 0.1, other: 2 };
/** where the pointer may be, and when: a hand that sways is somewhere else at every moment */
const POINTED = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
const MOMENT = 4;

function fly(aspect: number, pointer?: Sway['pointer']) {
  const path = new CameraPath();
  path.layout(aspect);
  const flight = new LensFlight();
  flight.layout(aspect, path, CUT);
  const camera = new THREE.PerspectiveCamera(30, aspect, 0.05, 400);
  return (u: number) => {
    if (u >= CUT) path.poseHall(camera, u);
    else path.pose(camera, u, pointer && { time: MOMENT, amount: swayAt(u), pointer });
    camera.updateMatrixWorld();
    const { eye, frame, from, isWithin, sky, heart, body, window } = u >= CUT ? flight.inHall(u, camera, ARCHIVE) : flight.at(u, camera);
    const inCamera = (way: THREE.Vector3) => way.clone().normalize().applyMatrix3(frame).transformDirection(camera.matrixWorldInverse);
    const seen = inCamera(new THREE.Vector3().subVectors(CORE, eye));
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(frame));
    // from the way to the hole to the farthest corner of the picture
    const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => new THREE.Vector3(x, y, 0.5).applyMatrix4(camera.projectionMatrixInverse)));
    return {
      eye: eye.clone(),
      away: CORE.distanceTo(eye),
      /** the way to the hole, for the camera */
      seen,
      /** a way in the galaxy as a place in the picture, 0 to 1 from the upper left corner */
      placeOf: (way: THREE.Vector3) => {
        const { x, y } = inCamera(way).applyMatrix4(camera.projectionMatrix);
        return new THREE.Vector2((x + 1) / 2, (1 - y) / 2);
      },
      /** what of the galaxy is at this place in the picture */
      wayTo: (x: number, y: number) =>
        new THREE.Vector3(x * 2 - 1, 1 - y * 2, 0.5)
          .applyMatrix4(camera.projectionMatrixInverse)
          .transformDirection(camera.matrixWorld)
          .applyMatrix3(frame.clone().transpose()),
      archive: ARCHIVE.clone().sub(camera.position).transformDirection(camera.matrixWorldInverse),
      toArchive: ARCHIVE.distanceTo(camera.position),
      turn: turn.premultiply(camera.quaternion.clone().invert()),
      far: from?.length() ?? null,
      farthest: Math.max(...corners.map((corner) => corner.angleTo(seen))),
      halfHeight: THREE.MathUtils.degToRad(camera.fov) / 2,
      isWithin,
      sky,
      /** how many of the stars that crowd about the hole are left, 0 to 1 */
      crowd: body,
      /** and of the glow of those that nothing resolves */
      glow: isWithin ? heart * glowFrom(CORE.distanceTo(eye)) : heart,
      window: window.half,
      /** the way to the middle of that, for the camera */
      opening: inCamera(window.way),
    };
  };
}

/** The first moment from `from` on at which this is so. */
function whenFirst(from: number, isSo: (u: number) => boolean): number {
  let u = from;
  while (!isSo(u)) {
    u += STEP;
    if (u > RESTS.archive) throw new Error('that never happens');
  }
  let before = u - STEP;
  for (let i = 0; i < 40; i++) {
    const middle = (before + u) / 2;
    if (isSo(middle)) u = middle;
    else before = middle;
  }
  return u;
}

describe('the first screen of a window that lies on its side', () => {
  /** how the galaxy stands there, in the world of the machines */
  const standsIn = (aspect: number) => {
    const [path, flight, camera] = [new CameraPath(), new LensFlight(), new THREE.PerspectiveCamera()];
    path.layout(aspect);
    flight.layout(aspect, path, CUT);
    path.pose(camera, 0);
    return flight.at(0, camera).frame.elements;
  };

  it.each([COMPOSED_FOR, 1440 / 844, 16 / 9, 2560 / 1080])('has the core at its own share of it from the composed shape on, where the stills are taken: %f', (aspect) => {
    const core = fly(aspect)(0).placeOf(CORE);
    expect(core.x).toBeCloseTo(0.417, 6);
    expect(core.y).toBeCloseTo(0.278, 6);
  });

  it.each([0.81, 960 / 1040, 1280 / 1290, 4 / 3, 1.59])('has the sky of the composed shape where it is narrower, as its still does: %f', (aspect) => {
    expect(standsIn(aspect)).toEqual(standsIn(COMPOSED_FOR));
  });
});

describe.each(Object.entries(SHAPES))('the way through the galaxy on a %s', (shape, aspect) => {
  const at = fly(aspect);
  /** where the lens comes into the middle, and where it is through the hole */
  const middle = whenFirst(DIVES.first[0], (u) => at(u).isWithin);
  const through = whenFirst(DIVES.second[0], (u) => at(u).far === null);
  const JUST = 1e-6;

  it('begins where it always has: in the plane, eight units from the core, which stands where it was approved', () => {
    const first = at(0);
    expect(first.eye.length()).toBeLessThan(1e-9);
    expect(first).toMatchObject({ isWithin: false, sky: 1, window: Math.PI });
    const [x, y, falls] = shape === 'laptop' ? [0.417, 0.278, 11] : [0.42, 0.24, 30];
    const core = first.placeOf(CORE);
    expect(core.x).toBeCloseTo(x, 6);
    expect(core.y).toBeCloseTo(y, 6);
    // the band falls to the right by so much
    const band = first.placeOf(CORE.clone().add(new THREE.Vector3(0, -0.01, 0))).sub(core);
    expect(THREE.MathUtils.radToDeg(Math.atan2(band.y, band.x * aspect))).toBeCloseTo(falls, 1);
  });

  it('stands where the maps of the sky are drawn from on the first screen and the last, far from the core', () => {
    for (const u of HOMES) {
      expect(isAtHome(at(u).eye), `at ${u}`).toBe(true);
      // what the program for there leaves out of the sky (`home` in galaxy/shaders/march.ts)
      expect(at(u).isWithin).toBe(false);
      expect(at(u).away).toBeGreaterThan(CLOSE.from);
    }
    for (const u of AWAY) expect(isAtHome(at(u).eye), `at ${u}`).toBe(false);
  });

  it('stays quietly on the move while the machines are shown', () => {
    expect(at(0).eye.distanceTo(at(1.4).eye)).toBeGreaterThan(0.05);
    expect(at(3.7).eye.distanceTo(at(6.65).eye)).toBeGreaterThan(0.05);
  });

  it('flies from out here right up to the hole in the first dive', () => {
    expect(at(8.8).away).toBeGreaterThan(7);
    expect(at(RESTS.chimera).far).toBeLessThan(30);
    expect(at(RESTS.chimera).far).toBeGreaterThan(3);
  });

  it('has the hole in the middle of the picture where Chimera is told, black and wide enough for words, with all of its rim to see', () => {
    const { seen, far, halfHeight } = at(RESTS.chimera);
    expect(seen.angleTo(AHEAD)).toBeLessThan(IN_THE_MIDDLE);
    // half of its width in the picture, to half of the picture's own shorter side
    const wide = Math.tan(shadowFrom(far ?? NaN)) / Math.tan(halfHeight) / Math.min(aspect, 1);
    expect(wide).toBeGreaterThan(0.45);
    expect(wide).toBeLessThan(0.98);
  });

  it('keeps the crowd of stars about the hole on the way in, and some of it around the words', () => {
    const { from, hole, words } = CROWDED;
    expect(at(from).crowd).toBe(1);
    expect(at(hole).crowd).toBeGreaterThan(0.6);
    for (let u = from; u < RESTS.chimera; u += FRAME) expect(at(u + FRAME).crowd).toBeLessThanOrEqual(at(u).crowd + JUST);
    expect(at(RESTS.chimera).crowd).toBeGreaterThan(words[0]);
    expect(at(RESTS.chimera).crowd).toBeLessThan(words[1]);
  });

  it('has no haze about the hole once that has been reached', () => {
    expect(at(CROWDED.from).glow).toBeGreaterThan(0.75);
    for (let u = RESTS.chimera + 0.1; u < RESTS.archive; u += FRAME) expect(at(u).glow).toBe(0);
  });

  it('thins that crowd out behind the names of the line-up', () => {
    expect(at(RESTS.lineUp).crowd).toBeLessThan(CROWDED.names);
    expect(at(RESTS.lineUp).crowd).toBeGreaterThan(0);
  });

  it('has the same sky there on the way back in: no stars are switched on', () => {
    for (let u: number = RESTS.lineUp; u < DIVES.second[1]; u += FRAME) expect(at(u + FRAME).crowd).toBeLessThanOrEqual(at(u).crowd + JUST);
  });

  it('draws back in one sweep: the disc shrinks ever faster, and then ever slower', () => {
    const sizes = Array.from({ length: 41 }, (_, i) => Math.log(discAt(uAtScreens(THREE.MathUtils.lerp(screensAt(9.98), screensAt(10.66), i / 40)))));
    const speeds = sizes.slice(1).map((size, i) => sizes[i] - size);
    const fastest = speeds.indexOf(Math.max(...speeds));
    speeds.slice(1).forEach((speed, i) => (i < fastest ? expect(speed).toBeGreaterThan(speeds[i] - JUST) : expect(speed).toBeLessThan(speeds[i] + JUST)));
  });

  it('draws back from the hole for the line-up, and is on the plane of the band again at the end', () => {
    expect(at(RESTS.lineUp).away).toBeGreaterThan(4 * at(RESTS.chimera).away);
    expect(at(RESTS.archive)).toMatchObject({ far: null, sky: 1, isWithin: false });
    expect(at(RESTS.archive).away).toBeGreaterThan(5);
    expect(at(RESTS.archive).window).toBeGreaterThan(OPEN);
  });

  /** half of the black disc in the picture, to half of the picture's height */
  const discAt = (u: number) => {
    const { far, halfHeight } = at(u);
    return Math.tan(shadowFrom(far ?? NaN)) / Math.tan(halfHeight);
  };

  it('draws back softly, and never faster than an eye can follow', () => {
    const stands = timedAct('gateway').at(gateway.lineUp.gather[1]);
    for (let u = RESTS.chimera; u < stands; u += PULL) {
      expect(discAt(u + PULL) / discAt(u), `at ${u.toFixed(3)}`).toBeGreaterThan(1 - SHRINKS);
    }
    // the words have faded before the disc is no larger than they are
    const gone = actById('chimera').caption[1] + CAPTION_FADE;
    expect(discAt(gone)).toBeGreaterThan(WORDS * discAt(RESTS.chimera));
  });

  it('shows the hole behind the line-up plainly, with all of the gas about it clear of the header', () => {
    const height = shape === 'phone' ? 788 : 900;
    expect(discAt(RESTS.lineUp)).toBeGreaterThan(OUTRANKS[shape]);
    const { far, eye, halfHeight, placeOf } = at(RESTS.lineUp);
    const gas = ((Math.tan(GAS * shadowFrom(far ?? NaN)) / Math.tan(halfHeight)) * height) / 2;
    expect(placeOf(new THREE.Vector3().subVectors(CORE, eye)).y * height - gas).toBeGreaterThan(HEADER);
  });

  it('sees the hole from over the plane of the band, which bends over it as a bow: a whole ring about it would be an eye', () => {
    for (let u = BOW.from; u < BOW.to; u += FRAME) {
      const { eye, away } = at(u);
      const over = THREE.MathUtils.radToDeg(Math.asin((eye.z - CORE.z) / away));
      expect(over, `at ${u}`).toBeGreaterThan(BOW.over[0]);
      expect(over, `at ${u}`).toBeLessThan(BOW.over[1]);
    }
  });

  it('keeps that bow in the picture behind the line-up, or just over its upper edge', () => {
    const { eye, far, placeOf } = at(RESTS.lineUp);
    const hole = new THREE.Vector3().subVectors(CORE, eye).normalize();
    // the plane of the band right behind the hole, and the way on which its light comes past that
    const band = hole.clone().setZ(0).normalize();
    const { seen } = seenNear(hole.angleTo(band), ENDLESS, far ?? NaN);
    const bow = placeOf(hole.clone().applyAxisAngle(hole.clone().cross(band).normalize(), seen));
    expect(bow.y).toBeGreaterThan(-BOW_RISES);
    expect(bow.y).toBeLessThan(placeOf(hole).y);
  });

  it('comes ever nearer in the dives, and never goes back or jumps, until it is through', () => {
    for (const [from, to] of [DIVES.first, [DIVES.second[0], through - STEP - JUST]]) {
      for (let u = from; u < to - STEP / 2; u += STEP) {
        const [now, next] = [at(u), at(u + STEP)];
        const what = `at ${u.toFixed(2)}`;
        expect(next.away, what).toBeLessThan(now.away);
        expect(next.away, what).toBeGreaterThan((1 - LEAP.nearer) * now.away);
        const about = [now, next].map(({ eye }) => eye.clone().sub(CORE));
        expect(about[0].angleTo(about[1]), what).toBeLessThan(LEAP.aside);
      }
    }
  });

  it('comes up to the hole evenly by the scroll, as large in the picture as it is then, and lands softly', () => {
    /** screens of scroll from one look to the next; by so much the pace may change between two; and how much of the way it takes to land */
    const [LOOK, UNEVEN] = [0.05, 0.12];
    const [from, to] = [9.32, 9.8].map(screensAt);
    const sizes: number[] = [];
    for (let s = from; s <= to; s += LOOK) {
      const { far, halfHeight } = at(uAtScreens(s));
      sizes.push(Math.log(Math.tan(shadowFrom(far ?? NaN)) / Math.tan(halfHeight)));
    }
    const grows = sizes.slice(1).map((size, i) => size - sizes[i]);
    const landing = Math.floor(grows.length * 0.65);
    for (let i = 1; i < grows.length; i++) {
      expect(grows[i], `look ${i}`).toBeGreaterThan(0);
      if (i < landing) expect(Math.abs(grows[i] / grows[i - 1] - 1), `look ${i}`).toBeLessThan(UNEVEN);
      else expect(grows[i], `look ${i}`).toBeLessThan(grows[i - 1] * (1 + UNEVEN));
    }
    expect(grows.at(-1)).toBeLessThan(0.2 * grows[0]);
  });

  it('falls into the hole in one go: that grows ever faster in the picture, and comes to the middle of it and never past', () => {
    /** by so much less may it grow for a moment, and so far may it stray, as a share of the width */
    const [EVEN, STRAYS] = [0.94, 0.004];
    const looks = [];
    for (let u = 11.3; u < 12; u += STEP) {
      const { far, halfHeight, placeOf, eye } = at(u);
      const { x, y } = placeOf(new THREE.Vector3().subVectors(CORE, eye));
      looks.push({ u, size: Math.log(Math.tan(shadowFrom(far ?? NaN)) / Math.tan(halfHeight)), off: Math.hypot(x - 0.5, (y - 0.5) / aspect) });
    }
    for (let i = 2; i < looks.length; i++) {
      const [first, before, now] = [looks[i - 2], looks[i - 1], looks[i]];
      const what = `at ${now.u.toFixed(2)}`;
      expect(now.size - before.size, what).toBeGreaterThan(EVEN * (before.size - first.size));
      expect(now.off, what).toBeLessThan(before.off + STRAYS);
    }
    expect(looks.at(-1)!.off).toBeLessThan(STRAYS);
  });

  it('goes on without a jump on the other side', () => {
    for (let u = through + JUST; u < RESTS.archive; u += STEP) {
      expect(at(u).eye.distanceTo(at(u + STEP).eye), `at ${u.toFixed(2)}`).toBeLessThan(0.05);
      expect(at(u + STEP).window, `at ${u.toFixed(2)}`).toBeGreaterThanOrEqual(at(u).window);
    }
  });

  it('shows nothing of the sky when that is changed for the one of the middle', () => {
    for (const u of [middle - JUST, middle]) expect(at(u).sky, `at ${u}`).toBeLessThan(NOTHING);
    // and that one stays until the lens is through
    for (let u = middle; u < through; u += STEP) expect(at(u).isWithin, `at ${u.toFixed(2)}`).toBe(true);
  });

  it('goes through when all about it is black: the hole fills the picture, and the sky is still dark', () => {
    const { far, farthest } = at(through - JUST);
    expect(shadowFrom(far ?? NaN)).toBeGreaterThan(farthest);
    expect(at(through).sky).toBeLessThan(NOTHING);
  });

  it('sees the sky again all over the far end of the tunnel, which gets brighter and not wider', () => {
    for (let u = through; u < TUNNEL.opens; u += STEP) {
      const { opening, archive, toArchive, window, sky } = at(u);
      expect(opening.angleTo(archive), `at ${u.toFixed(2)}`).toBeLessThan(IN_THE_MIDDLE);
      // the far end is farther off than the place of the archive, and looks smaller than the tunnel there
      const wide = Math.atan(TUNNEL.radius / toArchive);
      expect(WHOLE * window, `at ${u.toFixed(2)}`).toBeGreaterThan(wide);
      expect(at(u + STEP).sky, `at ${u.toFixed(2)}`).toBeGreaterThanOrEqual(sky);
    }
    expect(at(TUNNEL.opens + STEP).sky).toBeGreaterThan(0.9);
  });

  it('has the rim of the hole and its gas out of the picture before the light goes on in the tunnel', () => {
    const { far, farthest } = at(timedAct('this-site').at(hall.tunnel.from));
    expect(shadowFrom(far ?? NaN)).toBeGreaterThan(farthest);
    // nor is there any of the gas about it, which would stand before the light
    expect(gasFrom(far ?? NaN)).toBe(0);
    expect(gasFrom(at(RESTS.chimera).far ?? NaN)).toBe(1);
  });

  it('has the tunnel run into the middle of the hole', () => {
    for (let u = 11.85; u < through; u += STEP) expect(at(u).seen.angleTo(at(u).archive), `at ${u.toFixed(2)}`).toBeLessThan(IN_THE_MIDDLE);
  });

  it('never whips the galaxy past, not even where it turns from the last machine to the core', () => {
    for (const [from, to] of [[8.75, RESTS.chimera], [RESTS.chimera, through - FRAME - JUST], [through, RESTS.archive]] as const) {
      for (let u = from; u < to; u += FRAME) {
        const turned = at(u).turn.angleTo(at(u + FRAME).turn);
        expect(turned, `at ${u.toFixed(3)}`).toBeLessThan(FASTEST);
      }
    }
  });

  it('turns without a jerk where one camera takes over from the other', () => {
    const [before, after] = [at(CUT - JUST), at(CUT)];
    expect(before.turn.angleTo(after.turn)).toBeLessThan(SEAM);
    expect(before.eye.distanceTo(after.eye)).toBeLessThan(1e-3 * after.away);
  });

  it.each(POINTED)('never moves the sky at once, with the pointer at $x, $y', (pointer) => {
    const swayed = fly(aspect, pointer);
    const SPOTS = [[0.5, 0.5], [0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98]] as const;
    /** how far what is seen at the one moment has moved in the picture at the other, in pixels, at most */
    const moved = (from: number, to: number) => {
      const before = swayed(from);
      // the camera is one and the same: these are taken before it goes on
      const ways = SPOTS.map(([x, y]) => before.wayTo(x, y));
      const { placeOf, sky } = swayed(to);
      if (sky < NOTHING || before.sky < NOTHING) return 0;
      return Math.max(
        ...ways.map((way, i) => Math.hypot((placeOf(way).x - SPOTS[i][0]) * aspect, placeOf(way).y - SPOTS[i][1]) * LINES),
      );
    };
    // in the dives it turns so fast that only a short stretch of it can be searched for a jump
    const steps = (u: number) => (u > DIVES.first[0] - 0.3 && u < through + STEP ? STEP / 4 : 3 * STEP);
    for (let u = 0; u < RESTS.archive; u += steps(u)) {
      let [from, to] = [u, u + steps(u)];
      // into the half in which it moves more: what goes by smoothly comes to nothing
      while (to - from > 1e-7) {
        const middle = (from + to) / 2;
        if (moved(from, middle) > moved(middle, to)) to = middle;
        else from = middle;
      }
      const isOther = from < CUT && to >= CUT;
      expect(moved(from, to), `at ${from.toFixed(4)}`).toBeLessThan(isOther ? AT_ONCE.other : AT_ONCE.most);
    }
  });
});
