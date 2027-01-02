import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPORTS } from '@/lib/constants';
import { ECOSYSTEM_CORE, ECOSYSTEM_SYSTEMS } from '@/lib/ecosystem';
import { CHIMERAFORGE_TOOL } from '@/lib/tools';
import { ECOSYSTEM_EDGES } from '@/components/platform/connections';
import { ACT_NAMES, CORE_LEDE, FIVE_GATES, TRUTH_LINES, captionBlurb } from '../actCopy';
import { ACTS, CAPTION_FADE, FILM_LENGTH, STILL_DISSOLVE, actById } from '../acts';

// The landing's twelve acts: the order, the lengths and the caption windows
// the page and the film both read. Copy is data from the site's libs, never
// a second copy of it.

// the cut in film order, with where each act starts and ends in u
const CUT: [string, number, number][] = [
  ['open', 0, 0.9],
  ['banterpacks', 0.9, 2.1],
  ['banterhearts', 2.1, 3.1],
  ['chimera-multi-agent', 3.1, 4.1],
  ['jarvis-console', 4.1, 5.15],
  ['chimeraforge', 5.15, 6.2],
  ['echo', 6.2, 7.05],
  ['chimeradroid', 7.05, 7.95],
  ['project-wyvern', 7.95, 8.95],
  ['chimera', 8.95, 10.1],
  ['gateway', 10.1, 11.7],
  ['this-site', 11.7, 13.6],
];
// a boundary may move this far if a shot needs it; the total may not
const BOUNDARY_TOLERANCE = 0.15;

describe('the act list', () => {
  it('is the twelve acts of the final cut, in order, 13.6 units long', () => {
    expect(ACTS.map(({ id }) => id)).toEqual(CUT.map(([id]) => id));
    expect(FILM_LENGTH).toBe(13.6);
    expect(ACTS[0].from).toBe(0);
    expect(ACTS.at(-1)?.to).toBe(FILM_LENGTH);
    for (const [index, [id, from, to]] of CUT.entries()) {
      expect(Math.abs(ACTS[index].from - from), id).toBeLessThanOrEqual(BOUNDARY_TOLERANCE);
      expect(Math.abs(ACTS[index].to - to), id).toBeLessThanOrEqual(BOUNDARY_TOLERANCE);
    }
  });

  it('leaves no gap and no overlap between acts', () => {
    for (let i = 1; i < ACTS.length; i++) expect(ACTS[i].from, ACTS[i].id).toBe(ACTS[i - 1].to);
  });

  it('keeps each caption inside its act and rests where it is fully shown', () => {
    for (const act of ACTS) {
      const [shown, gone] = act.caption;
      expect(shown, act.id).toBeGreaterThanOrEqual(act.from);
      expect(gone, act.id).toBeLessThanOrEqual(act.to);
      expect(act.rest, act.id).toBeGreaterThanOrEqual(shown);
      expect(act.rest, act.id).toBeLessThanOrEqual(gone);
    }
    // the film opens on its headline and ends on the ways in
    expect(ACTS[0].caption[0]).toBe(0);
    expect(ACTS.at(-1)?.caption[1]).toBe(FILM_LENGTH);
    expect(ACTS.at(-1)?.rest).toBe(FILM_LENGTH);
  });

  it('shows one caption at a time: one is gone before the next starts to show', () => {
    for (let i = 1; i < ACTS.length; i++) {
      const goneAt = ACTS[i - 1].caption[1] + CAPTION_FADE;
      expect(ACTS[i].caption[0] - CAPTION_FADE, ACTS[i].id).toBeGreaterThanOrEqual(goneAt);
    }
  });

  it('reads each caption over its own picture: the dissolve is over by the time it is fully shown', () => {
    for (const act of ACTS.slice(1)) {
      expect(act.caption[0], act.id).toBeGreaterThanOrEqual(act.from + STILL_DISSOLVE);
      expect(act.caption[1], act.id).toBeLessThanOrEqual(act.to - (act === ACTS.at(-1) ? 0 : STILL_DISSOLVE));
    }
  });
});

describe('the acts and the ecosystem', () => {
  it('gives each of the nine systems exactly one act', () => {
    const systems = ACTS.flatMap((act) => (act.system ? [act.system] : []));
    expect([...systems].sort()).toEqual(ECOSYSTEM_SYSTEMS.map(({ id }) => id).sort());
    expect(new Set(systems).size).toBe(9);
  });

  it('names every act for the rail, a system act after its system and the core act after the core', () => {
    expect(Object.keys(ACT_NAMES)).toEqual(ACTS.map(({ id }) => id));
    for (const act of ACTS) {
      expect(ACT_NAMES[act.id].length, act.id).toBeGreaterThan(2);
      if (act.system) expect(ACT_NAMES[act.id]).toBe(ECOSYSTEM_SYSTEMS.find(({ id }) => id === act.system)?.name);
    }
    expect(ACT_NAMES.chimera).toBe(ECOSYSTEM_CORE.name);
    expect(new Set(Object.values(ACT_NAMES)).size).toBe(ACTS.length);
  });

  // the browser and the film read the act list; the site's copy stays out of
  // both, so none of it is downloaded twice
  it('is pure data: the list imports nothing at run time', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'landing', 'acts.ts'), 'utf8');
    expect([...source.matchAll(/^import (?!type )/gm)]).toEqual([]);
  });

  it('fails loudly on an act that does not exist', () => {
    expect(() => actById('nope' as never)).toThrow(/unknown act/);
  });
});

describe('the copy the acts add', () => {
  it('shortens the core blurb from the blurb itself', () => {
    expect(CORE_LEDE).toBe('The constitutional AI architecture everything here orbits: debate engine, multi-model consensus and embedding-based safety routing.');
    const [role, parts] = ECOSYSTEM_CORE.blurb.split(' — ');
    expect(CORE_LEDE.startsWith(role)).toBe(true);
    for (const part of parts.split(', ').slice(0, 3)) expect(CORE_LEDE).toContain(part);
  });

  it('takes the five gates from the tool page, safety marked opt-in as it is there', () => {
    const steps = CHIMERAFORGE_TOOL.pipeline!.steps.filter((step) => step.kind === undefined);
    expect(FIVE_GATES.map(({ label }) => label)).toEqual(steps.map(({ label }) => label));
    expect(FIVE_GATES).toHaveLength(5);
    expect(FIVE_GATES.filter(({ optIn }) => optIn).map(({ label }) => label)).toEqual(['Safety']);
  });

  it('adds one line only where the model counts or shows something true', () => {
    expect(TRUTH_LINES).toEqual({
      banterpacks: 'The console, the phone and five channels all call this gateway.',
      banterhearts: 'One pin for every thousand measurements.',
      'chimera-multi-agent': 'Six modules, one for each agent.',
      echo: 'Five dishes, one for each channel.',
      'project-wyvern': 'Simulation only, and still being built.',
      'this-site': `${REPORTS.DISPLAY} plates, one for each report.`,
    });
  });

  it('names as the gateway’s callers only what the platform map has as live calls to it', () => {
    const callers = ECOSYSTEM_EDGES.filter(({ to, kind, status }) => to === 'banterpacks' && kind === 'call' && status === 'live').map(({ from }) => from);
    // the console, the phone, and the five channels Echo carries
    expect(callers).toEqual(expect.arrayContaining(['jarvis-console', 'chimeradroid', 'echo']));
  });

  it('says once that Wyvern is a simulation: the caption drops it from the blurb, the shared data does not', () => {
    const { blurb } = ECOSYSTEM_SYSTEMS.find(({ id }) => id === 'project-wyvern')!;
    expect(blurb).toContain('(sim-only MVP)');
    // no ROS 2: its repository plans it for a later phase
    expect(captionBlurb('project-wyvern')).toBe('Embodied autonomy — governed PX4 mission plane');
    for (const system of ECOSYSTEM_SYSTEMS.filter(({ id }) => id !== 'project-wyvern')) expect(captionBlurb(system.id)).toBe(system.blurb);
  });

  it('counts what the ecosystem data says: six agents, five channels', () => {
    const blurb = (id: string) => ECOSYSTEM_SYSTEMS.find((system) => system.id === id)!.blurb;
    expect(blurb('chimera-multi-agent')).toMatch(/\b6-agent\b/);
    expect(blurb('echo').split(' — ')[1].split(/, (?:and )?/)).toHaveLength(5);
    expect(blurb('project-wyvern')).toMatch(/sim-only/);
  });
});
