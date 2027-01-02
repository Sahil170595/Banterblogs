import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ECOSYSTEM_EDGES, edgeKey } from '@/components/platform/connections';
import { CORE_ID, type SystemId } from '@/lib/ecosystem';
import { gateway } from '../acts';
import { COMPOSITE_FRAGMENT } from '../engine/hole/shaders/lens';
import { CALLS, createLinks, HEAVY_GLSL, layCalls, type Links, PULSE_GLSL, showCalls } from '../engine/links';
import { Glsl } from '../engine/__tests__/runGlsl';
import { timedAct } from '../engine/timeline';
import { DISHES } from '../machines/echo';

// The light between the machines says who calls whom. The platform page is where
// that is written down with its sources, so nothing may be drawn that is not a
// live call there.

const LIVE_CALLS = ECOSYSTEM_EDGES.filter(({ kind, status }) => kind === 'call' && status === 'live').map(edgeKey);
const DRAWN = CALLS.map(edgeKey);

describe('the calls that are drawn in the line-up', () => {
  it('are live calls on the platform page, the same way round', () => {
    expect(new Set(DRAWN).size).toBe(DRAWN.length);
    for (const call of DRAWN) expect(LIVE_CALLS, call).toContain(call);
  });

  it('are the ones the caption tells: the console, the handset and the channels to the gateway, the gateway to the core', () => {
    expect(DRAWN).toEqual([
      'jarvis-console>banterpacks',
      'chimeradroid>banterpacks',
      'echo>banterpacks',
      `banterpacks>${CORE_ID}`,
    ]);
  });

  // A call that starts or stops being live has to be decided on here: draw it, or leave it out on purpose.
  it('leave out only these live calls', () => {
    expect(LIVE_CALLS.filter((call) => !DRAWN.includes(call)).sort()).toEqual([
      'banterpacks>chimera-multi-agent',
      'chimera-multi-agent>banterpacks',
      `jarvis-console>${CORE_ID}`,
    ]);
  });

  it('has one line for every channel of Echo', () => {
    expect(CALLS.find(({ from }) => from === 'echo')?.starts).toHaveLength(DISHES.length);
  });
});

const CAMERA = new THREE.Vector3(12, 6.6, 34);
/** the way to the core of the galaxy */
const CORE = new THREE.Vector3(-0.3, 0.4, -1).normalize();
const SKY = { camera: CAMERA, core: CORE, shadow: 0.03 };
const ASPECT = 1.6;
const act = timedAct('gateway');
const { steps, out } = gateway.lineUp.calls;
/** the sentence is told to its end, and its lines are still there */
const TOLD = act.at((steps.core[1] + out[0]) / 2);
const LINES = CALLS.flatMap((call) => call.starts.map(() => call));

function standAt(x: number, y: number, z: number): THREE.Object3D {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.scale.setScalar(gateway.lineUp.scale.landscape);
  root.updateMatrixWorld(true);
  return root;
}

const roots: Partial<Record<SystemId, THREE.Object3D>> = {
  banterpacks: standAt(3, -2, 14),
  'jarvis-console': standAt(-15, 2.6, 1),
  chimeradroid: standAt(-9, 0.6, 11),
  echo: standAt(-17, -1, 6),
};

/** The two ends of every line, as the shader gets them. */
function endsOf({ mesh }: Links): { from: THREE.Vector3; to: THREE.Vector3; heavy: number; grown: number }[] {
  const { a, b, heavy, grown } = mesh.material.uniforms;
  return LINES.map((_, i) => ({ from: a.value[i], to: b.value[i], heavy: heavy.value[i], grown: grown.value[i] }));
}

describe('laying the calls', () => {
  it('uses every line there is room for, so that none is left at the origin', () => {
    expect(createLinks().mesh.geometry.instanceCount).toBe(LINES.length);
  });

  it('runs from each caller into the mouth of the gateway, where every line has a place of its own', () => {
    const links = createLinks();
    layCalls(links, (id) => roots[id], SKY, ASPECT, TOLD);
    const incoming = endsOf(links).filter((_, i) => LINES[i].to === 'banterpacks');
    for (const [i, { from, to }] of incoming.entries()) {
      const caller = roots[LINES[i].from];
      expect(from.distanceTo(caller?.position ?? CAMERA), LINES[i].from).toBeLessThan(3);
      expect(to.distanceTo(roots.banterpacks?.position ?? CAMERA)).toBeLessThan(3);
      expect(to.distanceTo(incoming[0].to)).toBeLessThan(2);
    }
    expect(new Set(incoming.map(({ to }) => to.toArray().join())).size).toBe(incoming.length);
  });

  it('draws them one after the other: the console, the handset, the channels, and last the core', () => {
    const links = createLinks();
    const grownAt = (u: number) => {
      layCalls(links, (id) => roots[id], SKY, ASPECT, u);
      return endsOf(links).map(({ grown }) => grown);
    };
    expect(new Set(grownAt(act.at(steps.console[0])))).toEqual(new Set([0]));
    expect(new Set(grownAt(TOLD))).toEqual(new Set([1]));
    for (const step of ['console', 'phone', 'channels', 'core'] as const) {
      const half = grownAt(act.at((steps[step][0] + steps[step][1]) / 2));
      LINES.forEach((line, i) => {
        const [from, to] = steps[line.step];
        const isNow = line.step === step;
        if (isNow) expect(half[i], step).toBeGreaterThan(0);
        else if (to <= steps[step][0]) expect(half[i], `${line.step} during ${step}`).toBe(1);
        else if (from >= steps[step][1]) expect(half[i], `${line.step} during ${step}`).toBe(0);
      });
    }
    // and the same way back
    expect(new Set(grownAt(act.at(steps.console[0])))).toEqual(new Set([0]));
  });

  it('takes them off the stage before the first and after the last, and while the gateway is not there', () => {
    const links = createLinks();
    const isShown = (u: number, rootOf = (id: SystemId) => roots[id]) => {
      showCalls(links, { u, clock: [0, 0, 0], camera: new THREE.PerspectiveCamera(), core: CORE, shadow: 0.02, height: 900, rootOf });
      return links.mesh.visible;
    };
    expect(isShown(act.at(steps.console[0]))).toBe(false);
    expect(isShown(TOLD)).toBe(true);
    expect(isShown(act.at(out[1]))).toBe(false);
    expect(isShown(TOLD, () => undefined)).toBe(false);
  });

  it('draws only the call to the core heavy, and sends it so far that it ends in the core', () => {
    const links = createLinks();
    layCalls(links, (id) => roots[id], SKY, ASPECT, TOLD);
    const heavy = endsOf(links).filter((line) => line.heavy === 1);
    expect(heavy).toHaveLength(1);
    const seen = heavy[0].to.clone().sub(CAMERA).normalize();
    expect(THREE.MathUtils.radToDeg(seen.angleTo(CORE))).toBeLessThan(1);
    expect(heavy[0].to.distanceTo(CAMERA)).toBeGreaterThan(50);
  });

  it('goes by the size of the black disc, so that the call to the core ends at the rim of that', () => {
    const links = createLinks();
    const view = { u: TOLD, clock: [0, 0, 0] as const, camera: new THREE.PerspectiveCamera(), core: CORE, height: 900, rootOf: (id: SystemId) => roots[id] };
    for (const shadow of [0.02, 0.1]) {
      showCalls(links, { ...view, shadow });
      const { disc, way } = links.uniforms;
      expect(disc.value).toBeCloseTo(Math.tan(shadow), 9);
      const { x, y, z } = way.value[way.value.length - 1];
      const end = new THREE.Vector3(x, y, z).angleTo(CORE) / shadow;
      expect(end).toBeGreaterThan(1);
      expect(end).toBeLessThan(1.2);
    }
  });

  it('gives a caller that is not there yet a line without length', () => {
    const links = createLinks();
    layCalls(links, (id) => (id === 'echo' ? undefined : roots[id]), SKY, ASPECT, TOLD);
    endsOf(links).forEach(({ from, to }, i) => {
      if (LINES[i].from === 'echo') expect(from.distanceTo(to)).toBe(0);
      else expect(from.distanceTo(to)).toBeGreaterThan(1);
    });
  });
});

describe('the pulses along the calls', () => {
  const glsl = new Glsl(PULSE_GLSL);
  /** units, a pixel or so in the picture; and seconds, one frame at 60 a second */
  const PIXEL = 0.025;
  const FRAME = 1 / 60;
  const pulseAt = (run: number, t: number) => Number(glsl.call('pulseAt', run, 7, t));
  const along = Array.from({ length: 400 }, (_, i) => i * PIXEL);

  it('have no edge: from one pixel to the next they change by a few hundredths at most', () => {
    const light = along.map((run) => pulseAt(run, 12));
    expect(Math.max(...light)).toBeGreaterThan(0.95);
    expect(Math.min(...light)).toBeLessThan(0.01);
    light.slice(1).forEach((here, i) => expect(Math.abs(here - light[i])).toBeLessThan(0.05));
  });

  it('run from who calls to who is called', () => {
    const WAY = 3.4 * FRAME;
    for (const run of along) expect(pulseAt(run + WAY, 12 + FRAME)).toBeCloseTo(pulseAt(run, 12), 3);
  });

  // The film shows all that is bright enough as white: with too much light between them, no pulse is seen to run.
  it('are seen on the one to the core: it is no dashed line, and a pulse in it is a good deal brighter', () => {
    const light = new Glsl(HEAVY_GLSL);
    // the same letters for the parts of a colour and of a place, which are all that runGlsl.ts knows
    const film = new Glsl(COMPOSITE_FRAGMENT.replace(/\.([rgb])\b/g, (_, part: string) => `.${'xyz'['rgb'.indexOf(part)]}`), { uWhite: [1, 1, 1] });
    const shown = (pulse: number, left: number) =>
      Number(film.call('lum', film.call('ember', light.call('heavyLight', 1, 1, left, pulse), 1))) ** (1 / 2.2);
    for (const left of [1, 0.8, 0.6]) {
      expect(shown(0, left), `${left}`).toBeGreaterThan(0.5);
      expect(shown(1, left) - shown(0, left), `${left}`).toBeGreaterThan(0.15);
    }
  });
});
