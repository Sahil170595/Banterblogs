import { MEASUREMENTS, REPORTS, SITE_CONFIG } from '@/lib/constants';
import { ECOSYSTEM_CORE, ECOSYSTEM_SYSTEMS, type EcosystemSystem, type SystemId } from '@/lib/ecosystem';
import { ACCEPTED, PUBLIC_PREPRINTS } from '@/lib/papers';
import { CHIMERAFORGE_TOOL } from '@/lib/tools';
import type { ActId } from './acts';

// What the acts say. Names, roles, destinations and counts come from the
// site's own data; only the sentences that exist nowhere else are here.

const SYSTEM_BY_ID = new Map<SystemId, EcosystemSystem>(ECOSYSTEM_SYSTEMS.map((system) => [system.id, system]));

export function systemById(id: SystemId): EcosystemSystem {
  const system = SYSTEM_BY_ID.get(id);
  if (!system) throw new Error(`[landing] unknown system: ${String(id)}`);
  return system;
}

/** what the rail calls each act, in film order */
export const ACT_NAMES: Record<ActId, string> = {
  open: 'Opening',
  banterpacks: systemById('banterpacks').name,
  banterhearts: systemById('banterhearts').name,
  'chimera-multi-agent': systemById('chimera-multi-agent').name,
  'jarvis-console': systemById('jarvis-console').name,
  chimeraforge: systemById('chimeraforge').name,
  echo: systemById('echo').name,
  chimeradroid: systemById('chimeradroid').name,
  'project-wyvern': systemById('project-wyvern').name,
  chimera: ECOSYSTEM_CORE.name,
  gateway: 'The gateway',
  'this-site': systemById('this-site').name,
};

/** over the headline: whose this is, and what it is */
export const NAME_LINE = { name: `${SITE_CONFIG.AUTHOR}.`, line: 'AI systems and the research behind them.' } as const;
export const HEADLINE = ['Nine systems.', 'One constitutional core.'] as const;
export const HEADLINE_SUB = `${REPORTS.DISPLAY} technical reports and ${MEASUREMENTS.DISPLAY} measurements in orbit.`;

// a blurb is "role — what it is made of"
const BLURB_SEPARATOR = ' — ';

export function splitBlurb(blurb: string): { role: string; separator: string; detail: string } {
  const at = blurb.indexOf(BLURB_SEPARATOR);
  if (at < 0) return { role: blurb, separator: '', detail: '' };
  return { role: blurb.slice(0, at), separator: BLURB_SEPARATOR, detail: blurb.slice(at + BLURB_SEPARATOR.length) };
}

// the shadow holds a sentence, not the full list: the blurb's role and its first three parts
const LEDE_PARTS = 3;
const [first, second, third] = splitBlurb(ECOSYSTEM_CORE.blurb).detail.split(', ').slice(0, LEDE_PARTS);
export const CORE_LEDE = `${splitBlurb(ECOSYSTEM_CORE.blurb).role}: ${first}, ${second} and ${third}.`;
export const CORE_LINK = { href: '/platform', label: 'Explore the platform' } as const;

/** One more line, only where the model on screen counts or shows something true. */
export const TRUTH_LINES: Partial<Record<SystemId, string>> = {
  // each of the calls is live in components/platform/connections.ts
  banterpacks: 'The console, the phone and five channels all call this gateway.',
  banterhearts: 'One pin for every thousand measurements.',
  'chimera-multi-agent': 'Six modules, one for each agent.',
  echo: 'Five dishes, one for each channel.',
  'project-wyvern': 'Simulation only, and still being built.',
  'this-site': `${REPORTS.DISPLAY} plates, one for each report.`,
};

/** what a caption leaves out of its blurb, because the line under it says it in plain words */
const SAID_IN_FULL: Partial<Record<SystemId, string>> = { 'project-wyvern': ' (sim-only MVP)' };

/** A system's blurb as its caption has it; everywhere else it is whole. */
export const captionBlurb = (id: SystemId): string => systemById(id).blurb.replace(SAID_IN_FULL[id] ?? '', '');

const OPT_IN = /^opt-in\b/;

/** the planner's gates in order, as the tool page words them */
export const FIVE_GATES = (CHIMERAFORGE_TOOL.pipeline?.steps ?? [])
  .filter((step) => step.kind === undefined)
  .map(({ label, detail }) => ({ label, optIn: OPT_IN.test(detail) }));

export const GATEWAY_HEADING = 'One gateway, one core.';
// each of these calls is live in components/platform/connections.ts. Not all of
// the gateway's callers: Chimera Multi-Agent's fixers call it too.
export const GATEWAY_BODY =
  'The web console, the Android client and five messaging channels all call one gateway, and the gateway calls the core.';

export const ARCHIVE_HEADING = 'The research is written down.';
/** shown only where the film lets a reader pick a plate */
export const PICK_LINE = 'Pick one to read it.';

export interface WayIn {
  href: string;
  title: string;
  /** one line on why to go there */
  blurb: string;
}

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The page's close: the main way into the site, then the others. */
export const WAYS_IN: readonly WayIn[] = [
  {
    href: '/reports',
    title: 'Research archive',
    blurb: `${REPORTS.DISPLAY} technical reports and ${MEASUREMENTS.DISPLAY} measurements across inference, optimization and safety.`,
  },
  {
    href: '/papers',
    title: 'Papers',
    // the count form /papers uses (workshopFraming.test.ts)
    blurb: `${ACCEPTED.length} workshop papers accepted and ${counted(PUBLIC_PREPRINTS.length, 'public preprint', 'public preprints')}.`,
  },
  {
    href: '/platform',
    title: 'Platform',
    blurb: `The ${ECOSYSTEM_SYSTEMS.length} repositories and how they fit together.`,
  },
  {
    href: '/projects',
    title: 'Projects',
    blurb: 'Interactive builds, each running live and saying where its numbers come from.',
  },
  {
    href: '/work',
    title: 'Work',
    blurb: 'Experience, upstream open-source fixes and the tools shipped from this research.',
  },
];
