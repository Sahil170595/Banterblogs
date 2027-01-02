import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CORE_ID, type SystemId } from '@/lib/ecosystem';
import { LOOPS } from '../../../../../../scripts/film/loops.mjs';
import { CAPTION_FADE, actById, type ActId } from '../../../acts';
import { gateway } from '../../acts';
import { Machine, flagsOf, type Rig } from '../../kit';
import { standInMaterials } from '../../materials/standIns';
import { Cast, type CastView } from '../cast';
import { shadowFrom } from '../galaxy/sagittarius';
import { fitFor } from '../fit';
import { KeyShadow, type ShadowMoment } from '../keyShadow';
import { labelsAt } from '../labels';
import { ActLights, litBy } from '../light';
import { darkness } from '../lightRig';
import { LensFlight } from '../lensFlight';
import { LINE_UP, LineUpOrbit } from '../lineUp';
import { CameraPath } from '../path';
import { shutterBlur } from '../shutter';
import { lightAt } from '../telling';
import { FILM_END, TIMELINE, actAt, timedAct } from '../timeline';
import { NO_PLATES, dummy as nothing, run } from './runLoop';

// Who is on stage and when, how they are lit, and where their names stand.

const SHAPES = [
  ['a laptop', 1440, 900],
  ['a small laptop', 1024, 768],
  ['a very wide screen', 2560, 1080],
  ['a tablet', 820, 1180],
  ['a phone', 390, 844],
] as const;

/** The two flights past the machines, each from the line-up on: the one before it runs backwards. */
const act = timedAct('gateway');
const FLIGHTS: [string, [number, number]][] = [
  ['draws back from the hole, seen backwards', [act.at(gateway.lineUp.gather[1]), act.at(gateway.lineUp.gather[0])]],
  ['flies on at the hole', [act.at(gateway.lineUp.leave[0]), act.at(gateway.lineUp.leave[1])]],
];
/** all has been told, and nobody stands back any more */
const { rest: RESTS_AT } = actById('gateway');
/** moments looked at in each */
const STEPS = 60;
/** radians off the way to the hole, from which on the middle of a machine is far outside of any picture */
const BESIDE = 1;
/** in frames up to so wide, a machine is far enough off while it is in the picture for a sphere to stand for it */
const SPHERES_DO = 2;
/** The `bounds` of the machines. */
const BOUNDS: Partial<Record<SystemId, number>> = {
  banterpacks: 6.4,
  banterhearts: 5.4,
  'chimera-multi-agent': 4.6,
  'jarvis-console': 5,
  chimeraforge: 7.4,
  echo: 4.8,
  chimeradroid: 3.5,
  'project-wyvern': 5.2,
  'this-site': 4.6,
};

/** One mesh in place of a machine: the film only asks where it is and how large. */
function dummy(id: SystemId): Rig {
  const machine = new Machine(id, {}, standInMaterials());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  flagsOf(mesh).castsShadow = true;
  machine.root.add(mesh);
  return machine.finish({ bounds: BOUNDS[id] ?? 5, update: () => {} });
}

/** The nine of them, and the camera, laid out for a frame of this size. */
function stage(width: number, height: number) {
  const aspect = width / height;
  const path = new CameraPath();
  path.layout(aspect, fitFor({ width, height }));
  const lineUp = new LineUpOrbit();
  lineUp.layout(aspect, path);
  const flight = new LensFlight();
  flight.layout(aspect, path, timedAct('this-site').at(0));
  const cast = new Cast(lineUp, true);
  const group = new THREE.Group();
  for (const id of LINE_UP) {
    const rig = dummy(id);
    group.add(rig.root);
    cast.rigs.set(id, rig);
  }
  const camera = new THREE.PerspectiveCamera();
  const at = (u: number, over: Partial<CastView> = {}) => {
    path.pose(camera, u);
    lineUp.fly(camera, flight.coreFor(u, camera), u, over.time);
    cast.place({ camera, u, time: 0, act: actAt(u), height: 900, density: 1, caster: null, ...over });
    return LINE_UP.filter((id) => cast.rigs.get(id)?.root.visible);
  };
  /** the names, where the core lies as the galaxy stands then */
  const labels = (u: number) => labelsAt(u, cast.rigs, camera, aspect, flight.coreFor(u, camera));
  return { path, lineUp, flight, cast, camera, at, labels };
}

describe.each(SHAPES)('who is on stage, on %s', (_, width, height) => {
  const aspect = width / height;
  const { at, cast, camera, flight, lineUp, labels: namesAt } = stage(width, height);

  it("shows an act's own machine in the middle of its act", () => {
    for (const { id, scene, at: share } of TIMELINE) {
      if (scene.machine) expect(at(share(0.5))).toContain(id);
    }
  });

  it('sends a machine outward from the moment its act gives, and leaves one alone that is to stay', () => {
    const placeAt = (id: SystemId, k: number) => {
      at(timedAct(id).at(k));
      return cast.rigs.get(id)?.root.position.clone() ?? new THREE.Vector3();
    };
    const { leave, seen } = timedAct('chimeraforge').scene.machine ?? {};
    if (!leave || !seen) throw new Error('the probe has to leave');
    const stands = placeAt('chimeraforge', 0.5);
    expect(placeAt('chimeraforge', leave.from).distanceTo(stands)).toBeCloseTo(0, 6);
    const half = placeAt('chimeraforge', (leave.from + seen[1]) / 2);
    expect(half.length()).toBeCloseTo(stands.length() * (1 + leave.by / 2), 6);
    const console = timedAct('jarvis-console').scene.machine;
    const last = placeAt('jarvis-console', (console?.seen[1] ?? 0) - 0.001);
    expect(last.distanceTo(placeAt('jarvis-console', 0.5))).toBeCloseTo(0, 6);
  });

  it('has cleared the stage for the low pass over the gas', () => {
    expect(at(timedAct('chimera').at(0.74))).toEqual([]);
    expect(cast.isEmpty).toBe(true);
  });

  it('brings all nine together while they are named, with a name on each inside the frame', () => {
    const act = timedAct('gateway');
    const [, named, goes] = gateway.labels.at.map(act.at);
    const told = act.at(gateway.lineUp.calls.aside.at[3]);
    for (const u of [named, told, goes]) {
      expect(at(u)).toEqual(LINE_UP);
      const labels = namesAt(u);
      expect(labels.map(({ id }) => id)).toEqual([...LINE_UP, CORE_ID]);
      for (const { id, x, y, opacity, machine } of labels) {
        if (id !== CORE_ID) expect(opacity, id).toBe(1);
        const middle = [machine?.x ?? x, machine?.y ?? y];
        // a phone has the machines, and its names in a list
        for (const share of aspect > 1 ? [x, y, ...middle] : middle) expect(Math.abs(share - 0.5), id).toBeLessThan(0.5);
      }
    }
  });

  it('gives each a line to its name that starts on the machine and leads away from it', () => {
    const u = timedAct('gateway').at(gateway.lineUp.calls.aside.at[3]);
    at(u);
    for (const { id, x, y, lead, machine } of namesAt(u)) {
      if (id === CORE_ID) {
        expect(lead).toBeUndefined();
        continue;
      }
      if (!lead || !machine) throw new Error(`${id} has no line`);
      expect(Math.hypot(...lead)).toBeCloseTo(1, 9);
      const from = [(x - machine.x) * aspect, y - machine.y];
      expect(Math.hypot(...from), id).toBeLessThan(machine.reach);
      expect(from[0] * lead[0] + from[1] * lead[1], id).toBeGreaterThan(0);
    }
  });

  it('writes the name of the core in its disc, wherever it lies', () => {
    const u = timedAct('gateway').at(gateway.lineUp.calls.aside.at[3]);
    at(u);
    const nameFor = (toCore: THREE.Vector3) =>
      labelsAt(u, cast.rigs, camera, aspect, toCore).find(({ id }) => id === CORE_ID);
    const ahead = nameFor(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
    const toTheRight = nameFor(new THREE.Vector3(0.2, 0, -1).applyQuaternion(camera.quaternion));
    for (const name of [ahead, toTheRight]) expect(name?.y).toBeCloseTo(0.5, 6);
    expect(ahead?.x).toBeCloseTo(0.5, 6);
    expect(toTheRight?.x).toBeGreaterThan(0.55);
  });

  it('names the core only once it is called', () => {
    const { at: share } = timedAct('gateway');
    const { steps } = gateway.lineUp.calls;
    const coreAt = (u: number) => namesAt(u).find(({ id }) => id === CORE_ID)?.opacity;
    expect(coreAt(share(steps.core[0]))).toBe(0);
    expect(coreAt(share(steps.core[1]))).toBe(1);
  });

  it('names nobody before and after that, nor one that is not there', () => {
    const [from, , , to] = gateway.labels.at.map(timedAct('gateway').at);
    expect(namesAt(from - 0.01)).toEqual([]);
    expect(namesAt(to + 0.01)).toEqual([]);
    const u = (from + to) / 2;
    at(u);
    const hidden = cast.rigs.get('echo');
    if (hidden) hidden.root.visible = false;
    expect(namesAt(u).find(({ id }) => id === 'echo')?.opacity).toBe(0);
  });

  describe.each(FLIGHTS)('as the lens %s', (_way, [from, to]) => {
    const moments = Array.from({ length: STEPS + 1 }, (_step, i) => from + ((to - from) * i) / STEPS);
    /** Each machine that is in the picture at u: half the angle it is seen under, the angle between it and the hole, and whether the lens is beside it. */
    const seenAt = (u: number) => {
      const ids = at(u);
      const toCore = flight.coreFor(u, camera).clone();
      const hole = shadowFrom(flight.at(u, camera).from?.length() ?? NaN);
      return ids.map((id) => {
        const { root, bounds } = cast.rigs.get(id) as Rig;
        const way = root.position.clone().sub(camera.position);
        const half = Math.asin(Math.min((bounds * root.scale.x) / way.length(), 1));
        const angle = way.angleTo(toCore);
        return { id, half, between: angle - half - hole, isBeside: angle > BESIDE };
      });
    };

    it('has every machine larger from one moment to the next, until the lens is beside it', () => {
      const before = new Map<SystemId, number>();
      for (const u of moments) {
        for (const { id, half, isBeside } of seenAt(u)) {
          if (!isBeside) expect(half, `${id} at ${u}`).toBeGreaterThan(before.get(id) ?? 0);
          before.set(id, half);
        }
      }
      expect(before.size).toBe(LINE_UP.length);
    });

    // on a very wide screen the lens is still beside one of them then, and a sphere round it says too much: rollCallFit.test.ts has the machines themselves
    if (aspect < SPHERES_DO)
      it('lets none of them come before the hole', () => {
        for (const u of moments) {
          for (const { id, between } of seenAt(u)) expect(between, `${id} at ${u}`).toBeGreaterThan(0);
        }
      });

    it('is past all of them, with none left in the picture, before they are taken away', () => {
      expect(at(from)).toEqual(LINE_UP);
      const last = to - Math.sign(to - from) * 1e-6;
      for (const id of LINE_UP) expect(lineUp.standingAt(id, last, new THREE.Vector3()), id).not.toBeNull();
      expect(at(last)).toEqual([]);
      expect(lineUp.standingAt('echo', to, new THREE.Vector3())).toBeNull();
    });
  });
});

describe('on the way back from the hole', () => {
  it('has the machines come in one after another, and all of them all but stand before a word is said of them', () => {
    const { at } = stage(1440, 900);
    /** u in one frame, at the most, and how many frames there are between the arrival of the second and of the last */
    const FRAME = 0.0208;
    const TAKES = 7;
    const [starts, stands] = gateway.lineUp.gather.map(act.at);
    const arrived: number[] = [];
    for (let u = starts + 1e-6; u < stands; u += FRAME) arrived.push(at(u).length);
    expect(arrived.indexOf(LINE_UP.length) - arrived.findIndex((count) => count > 1), arrived.join()).toBeGreaterThanOrEqual(TAKES);
    expect(act.at(gateway.labels.at[0])).toBeGreaterThanOrEqual(stands);
    expect(act.caption[0] - CAPTION_FADE).toBeGreaterThanOrEqual(stands);
  });

  const WINDOW = [1440, 900] as const;
  /** how many px the machines move from one u or time to another, the one that moves furthest */
  const { labels, at } = stage(...WINDOW);
  const placesAt = (u: number, time = 0) => {
    at(u, { time });
    return new Map(labels(u).map(({ id, x, y, machine }) => [id, [(machine?.x ?? x) * WINDOW[0], (machine?.y ?? y) * WINDOW[1]]]));
  };
  const movedBetween = (one: ReturnType<typeof placesAt>, other: ReturnType<typeof placesAt>) =>
    Math.max(...[...one].map(([id, [x, y]]) => Math.hypot(x - (other.get(id)?.[0] ?? NaN), y - (other.get(id)?.[1] ?? NaN))));

  it('dies away softly: no frame is much slower than the one before, and no name stands far from where it is read', () => {
    /** screens of scroll in a frame of a reader's own pace, and px: less than that in a frame is not seen to stop */
    const FRAME = 0.0135;
    const UNSEEN = 0.5;
    /** px: the way that is left when the names are there */
    const LEFT = 6;
    const [comes, named] = gateway.labels.at.map(act.at);
    const steps: number[] = [];
    for (let u = comes + 1e-6; u < RESTS_AT; u += FRAME) steps.push(movedBetween(placesAt(u), placesAt(u + FRAME)));
    steps.slice(1).forEach((step, i) => {
      if (steps[i] > UNSEEN) expect(step / steps[i], `${i}`).toBeGreaterThan(0.7);
      expect(step, `${i}`).toBeLessThanOrEqual(steps[i]);
    });
    expect(movedBetween(placesAt(named), placesAt(RESTS_AT))).toBeLessThan(LEFT);
  });

  it('never hangs quite still there, and leaves the hole where it is', () => {
    const { by, every } = gateway.lineUp.drifts.landscape;
    expect(by).toBeGreaterThan(0);
    const [still, out] = [placesAt(RESTS_AT), placesAt(RESTS_AT, every / 4)];
    expect(movedBetween(still, out)).toBeGreaterThan(1);
    expect(movedBetween(still, out)).toBeLessThan(3);
    for (const axis of [0, 1]) expect(out.get(CORE_ID)?.[axis]).toBeCloseTo(still.get(CORE_ID)?.[axis] ?? NaN, 6);
    // a still and a clip are of one moment, and a phone's clip has to close
    expect(placesAt(RESTS_AT, every / 2).get('echo')?.[0]).toBeCloseTo(still.get('echo')?.[0] ?? NaN, 6);
    expect(gateway.lineUp.drifts.portrait.by).toBe(0);
    expect(act.at(gateway.lineUp.rests.portrait)).toBeLessThanOrEqual(LOOPS.gateway.runs[1][0][1]);
  });
});

describe('a machine whose name is pointed at', () => {
  it('comes up in light, over a few frames, and goes back when the name is left', () => {
    const { path, at } = stage(1440, 900);
    const lineUp = new LineUpOrbit();
    lineUp.layout(1.6, path);
    const u = timedAct('gateway').at(gateway.lineUp.calls.aside.at[3]);
    at(u);
    const lightOf = (id: SystemId) => lineUp.standingAt(id, u, new THREE.Vector3())?.stage ?? 0;
    const [rest, other] = [lightOf('echo'), lightOf('this-site')];
    expect(rest).toBe(lightAt('echo', u));
    lineUp.spotlight.point('echo');
    lineUp.spotlight.step(0.05);
    const rising = lightOf('echo');
    expect(rising).toBeGreaterThan(rest);
    for (let i = 0; i < 20; i++) lineUp.spotlight.step(0.05);
    expect(lineUp.spotlight.isRestless).toBe(false);
    expect(lightOf('echo')).toBeGreaterThan(rising);
    expect(lightOf('this-site')).toBe(other);
    lineUp.spotlight.point(null);
    for (let i = 0; i < 20; i++) lineUp.spotlight.step(0.05);
    expect(lightOf('echo')).toBe(rest);
  });
});

describe('the light in the line-up', () => {
  it('is less on the machines behind the hole, and all of it on those before it', () => {
    const { path } = stage(1440, 900);
    const lineUp = new LineUpOrbit();
    lineUp.layout(1.6, path);
    const shareOf = (id: SystemId) => (lineUp.standingAt(id, RESTS_AT, new THREE.Vector3())?.stage ?? 0) / lightAt(id, RESTS_AT);
    for (const id of ['banterpacks', 'echo', 'chimeradroid', 'chimeraforge'] as const) expect(shareOf(id), id).toBe(1);
    for (const id of ['chimera-multi-agent', 'banterhearts'] as const) {
      expect(shareOf(id), id).toBeLessThan(0.75);
      expect(shareOf(id), id).toBeGreaterThanOrEqual(gateway.lineUp.behind);
    }
  });
});

describe("an act's light", () => {
  const lights = new ActLights();
  const view = { bearing: 0, aim: new THREE.Vector3(), risen: () => 1 };

  it('changes without a step from one act to the next', () => {
    for (const { from } of TIMELINE.slice(1)) {
      const before = { ...lights.at(from - 1e-6, actAt(from - 1e-6), view), disk: lights.at(from - 1e-6, actAt(from - 1e-6), view).disk.clone() };
      const after = { ...lights.at(from, actAt(from), view) };
      for (const part of ['r', 'g', 'b'] as const) expect(after.disk[part]).toBeCloseTo(before.disk[part], 3);
      for (const power of ['keyPower', 'rimPower', 'diskPower', 'skyPower'] as const) {
        expect(after[power] / before[power] || 1, power).toBeCloseTo(1, 3);
      }
      const [last, next] = [actAt(from - 1e-6), actAt(from)];
      if (litBy(last) !== litBy(next)) expect(before.shadow + after.shadow).toBeCloseTo(0, 3);
    }
  });

  it('is paler from the hole for the line-up, where it falls on all of them: the usual orange would paint them', () => {
    const colourIn = (id: ActId) => lights.at(timedAct(id).at(0.5), timedAct(id), view).disk.getHex();
    expect(colourIn('gateway')).toBe(gateway.light.disk);
    expect(colourIn('gateway')).not.toBe(colourIn('echo'));
  });

  it("leaves the back of Echo's dish dark as the lens goes by it, and is whole again for the words on either side", () => {
    const keyAt = (u: number) => lights.at(u, actAt(u), view).keyPower;
    for (const id of ['echo', 'chimeradroid'] as const) {
      const { caption, scene } = timedAct(id);
      for (const u of caption) expect(keyAt(u), `${id} at ${u}`).toBeCloseTo(scene.light.keyPower, 6);
    }
    expect(keyAt(timedAct('echo').to)).toBeLessThan(timedAct('echo').scene.light.keyPower / 5);
  });

  it('comes up with its machine', () => {
    const act = timedAct('echo');
    const dark = lights.at(act.at(0.5), act, { ...view, risen: () => 0 });
    expect([dark.keyPower, dark.rimPower, dark.diskPower, dark.corePower, dark.skyPower]).toEqual([0, 0, 0, 0, 0]);
    const half = lights.at(act.at(0.5), act, { ...view, risen: () => 0.5 }).keyPower;
    expect(half).toBeCloseTo(act.scene.light.keyPower / 2, 12);
  });
});

describe("the key light's shadow", () => {
  const setUp = () => {
    const map = { needsUpdate: false } as THREE.WebGLShadowMap;
    const rigs = new Map<SystemId, Rig>([
      ['echo', dummy('echo')],
      ['banterpacks', dummy('banterpacks')],
    ]);
    const shadow = new KeyShadow(map);
    const moment = (over: Partial<ShadowMoment> = {}): ShadowMoment => ({
      machine: 'echo',
      light: { ...darkness(), key: new THREE.Vector3(0.3, 0.8, 0.5), shadow: 1 },
      flung: false,
      everyFrame: true,
      ...over,
    });
    /** Whether that moment draws the map. */
    const draws = (pose: string, over: Partial<ShadowMoment> = {}) => {
      map.needsUpdate = false;
      shadow.update(rigs, pose, moment(over));
      return map.needsUpdate;
    };
    const casters = () =>
      [...rigs].filter(([, { root }]) => (root.children[0] as THREE.Mesh).castShadow).map(([id]) => id);
    return { shadow, rigs, moment, draws, casters };
  };

  it('is drawn once for a machine that stands still, and again when it moves', () => {
    const { draws, casters } = setUp();
    expect(draws('a')).toBe(true);
    expect(draws('a')).toBe(false);
    expect(draws('b')).toBe(true);
    expect(casters()).toEqual(['echo']);
  });

  it('passes to the machine of the next act, and is settled again when another one arrives', () => {
    const { shadow, draws, casters } = setUp();
    draws('a');
    expect(draws('a', { machine: 'banterpacks' })).toBe(true);
    expect(casters()).toEqual(['banterpacks']);
    expect(draws('a', { machine: 'banterpacks' })).toBe(false);
    shadow.renew();
    expect(draws('a', { machine: 'banterpacks' })).toBe(true);
  });

  it('is drawn for every second change on a small GPU', () => {
    const { draws } = setUp();
    const small = { everyFrame: false };
    expect(['a', 'b', 'c', 'd'].map((pose) => draws(pose, small))).toEqual([true, false, true, false]);
  });

  it('is left out in a fling, and comes back softly', () => {
    const { shadow, rigs, draws, moment } = setUp();
    draws('a');
    expect(draws('a', { machine: 'banterpacks', flung: true })).toBe(false);
    const slow = moment({ machine: 'banterpacks' });
    shadow.update(rigs, 'a', slow);
    expect(slow.light.shadow).toBeGreaterThan(0);
    expect(slow.light.shadow).toBeLessThan(0.2);
  });
});

describe('the shutter', () => {
  const camera = new THREE.PerspectiveCamera(40, 1.6);
  camera.updateMatrixWorld();
  const moving = (x: number, z: number) => (u: number, out: THREE.Vector3) => out.set(u * x, 0, u * z);
  const blur = (velocity: number, positionAt = moving(0, -30)) =>
    shutterBlur({ u: 1, velocity, focus: 10, camera, positionAt }, true, 1);

  it('blurs along the way the camera goes, about the point it goes to', () => {
    const slow = blur(0.2);
    const fast = blur(0.6);
    expect(slow?.rushCentre).toEqual([0.5, 0.5]);
    expect(fast?.rush).toBeCloseTo(3 * (slow?.rush ?? 0), 9);
    expect(blur(-0.2)?.rush).toBeCloseTo(slow?.rush ?? 0, 12);
  });

  it('has a longest blur, and none at rest or sideways', () => {
    expect(blur(50)?.rush).toBe(blur(500)?.rush);
    expect(blur(0)).toBeNull();
    expect(blur(1, moving(30, 0))).toBeNull();
    expect(blur(1, moving(0, 0))).toBeNull();
  });

  it('fades while the camera turns aside, and while it comes to a stop', () => {
    const falls = (rushes: readonly number[]) => {
      for (const [i, rush] of rushes.slice(1).entries()) {
        expect(rush, `step ${i}`).toBeLessThanOrEqual(rushes[i]);
        expect(rushes[i] - rush, `step ${i}`).toBeLessThan(0.1 * rushes[0]);
      }
      expect(rushes[rushes.length - 1]).toBe(0);
    };
    const DEGREE = Math.PI / 180;
    falls(Array.from({ length: 91 }, (_, i) => blur(0.3, moving(30 * Math.sin(i * DEGREE), -30 * Math.cos(i * DEGREE)))?.rush ?? 0));
    falls(Array.from({ length: 41 }, (_, i) => blur(0.08 - i * 0.002)?.rush ?? 0));
  });
});

describe.each(SHAPES)('the shutter through the whole film, on %s', (_, width, height) => {
  /** u a second, an easy scroll; and what the spring leaves between two frames where the film goes slowly */
  const SCROLLS = 0.3;
  const STEP = 0.002;
  /** of the longest blur there is: what of it may come or go in such a step */
  const MOST = 0.11;

  it('never makes a sharp picture a blurred one from one frame to the next, or a blurred one sharp', () => {
    const { loop, drawn } = run();
    loop.addMachine({ id: 'archive', rig: Object.assign(nothing('archive'), { look: () => {}, keepTo: () => {}, plates: NO_PLATES }) });
    loop.resize(width, height);
    const steps = Math.round(FILM_END / STEP);
    for (let i = 0; i <= steps; i++) loop.probe(i * STEP, 12, SCROLLS, 12);
    const rushes = drawn.map(({ params }) => params.rush);
    const longest = Math.max(...rushes);
    expect(longest).toBeGreaterThan(0.02);
    const sudden = rushes.flatMap((rush, i) =>
      i > 0 && Math.abs(rush - rushes[i - 1]) > MOST * longest ? [`${(i * STEP).toFixed(3)}: ${rushes[i - 1]} to ${rush}`] : [],
    );
    expect(sudden).toEqual([]);
  });
});
