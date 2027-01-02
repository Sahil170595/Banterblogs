import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { ECOSYSTEM_SYSTEMS } from '@/lib/ecosystem';
import { FIVE_GATES } from '../../actCopy';
import { Machine, packAssemblies, setDetail, unpackParts } from '../kit';
import { MACHINES, type MachineId } from '../machines';
import { GATES, GATE_PLACES, GUIDE_REACH, LAST_GATE } from '../machines/chimeraforge/bed';
import { onTrack } from '../machines/chimeraforge/probe';
import { GATE_NAMES } from '../machines/chimeraforge/signs';
import { DISHES } from '../machines/echo';
import { SYSTEMS_SHOWN, SYSTEM_BOX, drawScreens } from '../machines/jarvisConsole/screenArt';
import { standInMaterials } from '../materials/standIns';

// What these machines count has to be what the site says there is. The film
// never loads the site's copy, so the two are held together here.

type BoxCall = [x: number, y: number, width: number, height: number, radius: number];

/** Every rounded box that is drawn while a test runs. */
let boxes: BoxCall[] = [];

/** A canvas that draws nothing and remembers the boxes. */
class ListeningCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  getContext() {
    const known: Record<string, unknown> = { roundRect: (...box: BoxCall) => boxes.push(box) };
    return new Proxy(known, { get: (target, name: string) => target[name] ?? (() => {}) });
  }
}

beforeEach(() => {
  boxes = [];
  vi.stubGlobal('OffscreenCanvas', ListeningCanvas);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Stands a machine up, and says in how many different places the copies of one of its groups are. */
function placesOf(id: MachineId, group: string): number {
  const take = vi.spyOn(Machine.prototype, 'takeCopies');
  const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
  setDetail(0.5);
  const parts = unpackParts(packAssemblies(MACHINES[id].build({ detail: 0.5, counts })));
  MACHINES[id].rig(parts, standInMaterials(), { counts, letters: null });
  const taken = take.mock.calls.findIndex(([name]) => name === group);
  const result = take.mock.results[taken];
  if (result?.type !== 'return') throw new Error(`${id} has no copies of ${group}`);
  const [{ count, instanceMatrix }] = result.value.meshes;
  const placeOf = (i: number) => instanceMatrix.array.slice(i * 16, i * 16 + 16).join();
  return new Set(Array.from({ length: count }, (_, i) => placeOf(i))).size;
}

describe("the control room on the bridge's screen", () => {
  it('shows every system once', () => {
    expect(SYSTEMS_SHOWN).toBe(ECOSYSTEM_SYSTEMS.length);
    drawScreens();
    const systems = boxes.filter(([, , width, height]) => width === SYSTEM_BOX.width && height === SYSTEM_BOX.height);
    expect(new Set(systems.map(([x, y]) => `${x},${y}`)).size).toBe(ECOSYSTEM_SYSTEMS.length);
  });
});

describe('the gates of Chimeraforge', () => {
  it("are as many as the planner's", () => {
    expect(GATES).toBe(FIVE_GATES.length);
    expect(placesOf('chimeraforge', 'gate')).toBe(FIVE_GATES.length);
  });

  it('carry the names of the planner, in its order', () => {
    expect(GATE_NAMES).toEqual(FIVE_GATES.map(({ label }) => label));
  });

  it('have their lamps and trusses between them, and none past the last, where the lens comes out', () => {
    expect(GUIDE_REACH).toBeLessThan(LAST_GATE);
  });

  it('all stand on the straight part of the track, so the probe goes through every one', () => {
    for (const x of GATE_PLACES) expect(onTrack(x)).toEqual({ x, y: 0, z: 0, yaw: 0 });
  });
});

describe('the dishes of Echo', () => {
  it('are as many as its channels', () => {
    const blurb = ECOSYSTEM_SYSTEMS.find(({ id }) => id === 'echo')?.blurb ?? '';
    const channels = blurb.split(' — ')[1].split(/, (?:and )?/);
    expect(DISHES).toHaveLength(channels.length);
    expect(placesOf('echo', 'head')).toBe(channels.length);
  });
});
