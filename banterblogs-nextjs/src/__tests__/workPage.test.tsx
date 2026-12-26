import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AboutPage from '@/app/about/page';
import WorkPage from '@/app/work/page';
import { ENTRANCE_GROUP_CLASS, ENTRANCE_ITEM_ATTRIBUTE } from '@/components/motion/entrance';
import { PROFILE_ITEMS_AFTER } from '@/components/ui/ProfileLayout';
import { parseSpan } from '@/lib/timeline';
import { CHIMERAFORGE_TOOL, QUANTFIT_TOOL } from '@/lib/tools';
import {
  COMBINED_PYPI_DOWNLOADS,
  EDUCATION,
  EXPERIENCE,
  HERO_HEADLINE,
  HERO_SUMMARY,
  NEXT_LINKS,
  PROFILE_CTA,
  PROFILE_LINKS,
  RESEARCH,
  SKILLS,
  WORK_TITLE,
  downloadFloor,
} from '@/lib/work';

// /work on the profile template (Phase R3-B): the identity and links in a
// rail, the research and the roles as hairline rows beside it, every
// sentence, figure and link of the résumé copy intact. R5: a title that
// reads as a title, with the owner's headline as its standfirst, and the
// roles drawn on one time axis under the lede.

// prefetch never reaches the DOM; surface it on the anchor
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ prefetch, children, onNavigate: _onNavigate, transitionTypes: _types, ...props }: { prefetch?: boolean | null; onNavigate?: unknown; transitionTypes?: unknown; children?: ReactNode }) =>
      createElement('a', { ...props, 'data-prefetch': prefetch === false ? 'off' : 'auto' }, children),
  };
});

const BORDER_WIDTH = /^(?:[\w-]+:)*border(?:-[trblxy])?(?:-\d+)?$/;
// the three hairline pills of the closing row; the rail's profile links are quiet text links
const MAX_BORDERED = 3;
// a title, not a sentence: one line at 48px across the page
const TITLE_MAX_CHARS = 32;
// bullets an entry shows before its disclosure: a research entry leads with
// its meta line and evidence, a role with the first two of its story
const RESEARCH_VISIBLE = 1;
const ROLE_VISIBLE = 2;
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const startOf = (dates: string) => {
  const { start } = parseSpan(dates);
  return start.year * 12 + start.month;
};

let page: HTMLElement;
let markup: string;
beforeAll(() => {
  markup = renderToStaticMarkup(<WorkPage />);
});
beforeEach(() => {
  page = render(<WorkPage />).container;
});

describe('work page copy', () => {
  it('titles the page with the name the site already uses, short enough to read as a title', () => {
    const h1s = page.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(text(h1s[0])).toBe(WORK_TITLE);
    expect(WORK_TITLE.length).toBeLessThanOrEqual(TITLE_MAX_CHARS);
    // not a new claim: /about names the builder the same way
    expect(text(render(<AboutPage />).container)).toContain(`Built by ${WORK_TITLE}`);
  });

  it('keeps the owner’s headline verbatim as the standfirst under the title, and the summary as the lede', () => {
    const standfirst = page.querySelector('header h1 + p')!;
    expect(text(standfirst)).toBe(HERO_HEADLINE);
    expect(text(page.querySelector('.profile-rail + div > p')!)).toBe(HERO_SUMMARY);
  });

  it('keeps every research entry: its label, annotation, every bullet and every evidence link', () => {
    const all = text(page);
    for (const item of RESEARCH) {
      expect(all, item.label).toContain(item.label);
      if (item.meta) expect(all, item.meta).toContain(item.meta);
      for (const bullet of item.bullets) expect(all, bullet.slice(0, 60)).toContain(bullet);
      expect(page.querySelector(`a[href="${item.href}"]`), item.href).not.toBeNull();
      for (const evidence of item.evidence ?? []) {
        const link = page.querySelector(`a[href="${evidence.href}"]`);
        expect(link, evidence.href).not.toBeNull();
        expect(text(link!)).toBe(evidence.label);
      }
    }
  });

  it('keeps every role, school and skill line', () => {
    const all = text(page);
    for (const job of EXPERIENCE) {
      for (const field of [job.role, job.company, job.location, job.dates, ...job.bullets]) expect(all, field.slice(0, 60)).toContain(field);
    }
    for (const school of EDUCATION) {
      for (const field of Object.values(school)) expect(all, field).toContain(field);
    }
    for (const skill of SKILLS) {
      expect(all).toContain(skill.label);
      expect(all).toContain(skill.items);
    }
  });

  it('keeps the profile links, the call to action and the links onward', () => {
    for (const link of [...PROFILE_LINKS, PROFILE_CTA, ...NEXT_LINKS]) {
      const found = [...page.querySelectorAll(`a[href="${link.href}"]`)].map(text);
      expect(found, link.href).toContain(link.label);
    }
  });
});

// R7: the copy follows the latest résumés (MLE v8 and the PhD CV v4 of
// 2026-09-21, the later one winning where they disagree): its counts, its
// added work, and none of the claims it withdrew or rescoped.
const RETIRED_CLAIMS = [
  // the speculative-decoding preprint's expansion and equivalence claims, retracted
  '60,849',
  "Cohen's h",
  '25/27',
  // endpoints that were not like for like; the per-response endpoints stay
  '80–400×',
  // a project-reported figure whose evaluation split is not recovered
  '93% diagnostic accuracy',
  // TR131 measured throughput, not safety
  'PyTorch Direct caused larger safety degradation',
  // the 2.25× is one N=8 comparison against Ollama, not a gain for both stacks
  "vLLM/TGI's 2.25×",
  // 57/41/2 is a descriptive two-model share, not a decomposition
  'Decomposed the measured safety tax',
  // résumé v8 counts the roster as first-author, not sole-author; the
  // judge paper under review has co-authors
  'sole-author 2026 papers',
  'The program is sole-author',
  // the workshop decisions landed 2026-09-30: one accepted, four rejected
  '5 under double-blind review',
  '5 workshop submissions',
  // six merged upstream fixes since #199075 landed (2026-10-02); PhD v4:
  // twelve reviews, not nine
  'four upstream contributions',
  'five merged upstream fixes',
  'nine paper reviews',
  '22 Hugging Face',
  '23 Hugging Face',
  // the last paper under review was rejected (résumé v9, 2026-10-13), and the
  // FLMSec venue goes by the name its own camera-ready prints
  'under double-blind review',
  '1 under review',
  'Foundation and Large Model Security',
  // GhostEye ran 8 pilots, 5 of them enterprise (résumé v9, 2026-10-05)
  'to 5 enterprise pilots',
  'SCORM/Vanta',
  // Triton #12350 (2026-10-20) and #12462 (2026-10-22) merged
  'six merged upstream fixes',
  // vLLM #70714 merged (2026-12-05)
  'eight merged upstream fixes',
  // the owner confirmed a cumulative score
  'SGPA',
];

describe('work page résumé currency', () => {
  it('sums the two packages’ download floors from tools.ts for the lede, and fails on a count it cannot read', () => {
    expect(downloadFloor('28,000+')).toBe(28_000);
    expect(() => downloadFloor('many')).toThrow();
    const floor = downloadFloor(CHIMERAFORGE_TOOL.downloads!) + downloadFloor(QUANTFIT_TOOL.downloads!);
    expect(COMBINED_PYPI_DOWNLOADS).toBe(`${Math.floor(floor / 1000)}K+`);
    expect(HERO_SUMMARY).toContain(`two PyPI tools with ${COMBINED_PYPI_DOWNLOADS} downloads`);
  });

  it('states the current record: the paper ledger, the models, the fixes, the degree scores', () => {
    const all = text(page);
    for (const fact of [
      '2 workshop-accepted papers (the ICML 2026 Workshop on Hypothesis Testing and the NeurIPS 2026 Workshop on Foundations of Language Model Security), 2 public arXiv preprints',
      '4 public RL/evaluation projects',
      'nine merged upstream fixes',
      '30 Hugging Face models',
      'Hugging Face — 30 model releases',
      '7 Qwen RL-study checkpoints',
      'from about 40s in early benchmarks to 100–450 ms',
      'CGPA: 9.1/10.0',
    ]) {
      expect(all, fact).toContain(fact);
    }
  });

  it('carries none of the claims the later résumé withdrew or rescoped', () => {
    const all = text(page);
    for (const claim of RETIRED_CLAIMS) expect(all, claim).not.toContain(claim);
  });

  it('adds the graduate project to the roles, so the timeline draws it', () => {
    const project = EXPERIENCE.find((job) => job.company === 'New York University');
    expect(project?.dates).toBe('Sep 2024 – Dec 2024');
    const lanes = [...page.querySelectorAll('figure.timeline ol > li .timeline-label')].map(text);
    expect(lanes).toContain('New York University');
  });

  // résumé v8 lists five merged fixes; #199075 landed on 2026-10-02 (0055968),
  // Triton #12350 on 2026-10-20 (29ef3c3) and #12462 on 2026-10-22 (389dd29),
  // vLLM #70714 on 2026-12-05 (1c6a23c)
  it('lists every upstream fix with its true state', () => {
    const entries = Object.fromEntries(RESEARCH.map((item) => [item.label, item.href]));
    for (const [label, href] of [
      ['vLLM PR #45207 — merged', 'https://github.com/vllm-project/vllm/pull/45207'],
      ['vLLM PR #70714 — merged', 'https://github.com/vllm-project/vllm/pull/70714'],
      ['PyTorch PR #175562 — merged', 'https://github.com/pytorch/pytorch/pull/175562'],
      ['PyTorch PR #190555 — merged', 'https://github.com/pytorch/pytorch/pull/190555'],
      ['Ollama PR #16669 — merged', 'https://github.com/ollama/ollama/pull/16669'],
      ['Triton PR #10819 — merged', 'https://github.com/triton-lang/triton/pull/10819'],
      ['PyTorch PR #199075 — merged', 'https://github.com/pytorch/pytorch/pull/199075'],
      ['Triton PR #12350 — merged', 'https://github.com/triton-lang/triton/pull/12350'],
      ['Triton PR #12462 — merged', 'https://github.com/triton-lang/triton/pull/12462'],
    ]) {
      expect(entries[label], label).toBe(href);
    }
    expect(RESEARCH.filter((item) => / — merged$/.test(item.label))).toHaveLength(9);
  });

  // GitHub profile and résumé v9 (2026-10-28): the current role. The owner chose
  // role-only on 2026-11-18, so the résumé's deal, partner and score figures
  // stay off this public page.
  it('leads with the SimpleClosure role, role only, and names it in the lede', () => {
    expect(EXPERIENCE[0]).toMatchObject({
      role: 'Founding Reinforcement Learning Researcher',
      company: 'SimpleClosure',
      href: 'https://simpleclosure.com',
      dates: 'Oct 2026 – Present',
    });
    expect(EXPERIENCE[0].bullets).toHaveLength(1);
    expect(text(page)).not.toMatch(/eight-figure|30TB|5K\+ codebases|0\.86 F1|1,563/);
    expect(HERO_SUMMARY.startsWith('Founding RL Researcher at SimpleClosure since October 2026.')).toBe(true);
  });

  // résumé v9 (2026-10-13). Its latency bullet adds "(80–400×)", which the
  // 2026-09-21 CV withdrew (the 40s was an early benchmark, not a like-for-like
  // endpoint), so the site keeps the qualified wording and no multiplier.
  it('carries the GhostEye role as résumé v9 states it, without the withdrawn multiplier', () => {
    const ghosteye = EXPERIENCE.find((job) => job.company === 'GhostEye Inc. (YC S25)')!;
    expect(ghosteye.bullets).toHaveLength(5);
    const all = ghosteye.bullets.join(' ');
    for (const fact of [
      'Built Beacon',
      '8 pilots (5 enterprise): a top-10 global asset manager, a Fortune-100 cloud platform and 3 of its subsidiaries, Eight Sleep, Fella Health, ZeroPath',
      'cut phishing click rate 58% and tripled reporting within one quarter',
      'from about 40s in early benchmarks to 100–450 ms',
      'shared caching and summarization libraries cut LLM costs 30–80% across all agents',
      '~360 to ~60 ms per node (83% lower)',
    ]) {
      expect(all, fact).toContain(fact);
    }
    expect(all).not.toMatch(/80–400|80-400/);
    expect(HERO_SUMMARY).toContain('at GhostEye (YC S25), shipped Beacon to 8 pilots (5 enterprise), cutting LLM costs 30–80%');
  });

  // résumé v9 (2026-10-08 approved): two RL environments and two evaluation
  // systems, each with public source and a demo on this site
  it('lists the four RL and evaluation projects with their source and their demos', () => {
    const entry = RESEARCH.find((item) => item.label === 'RL Environments & Agent Evaluation')!;
    expect(entry.href).toBe('/projects/reinforcement-learning');
    expect(entry.bullets.map((bullet) => bullet.split(':')[0]).slice(0, 4)).toEqual(['Turncraft', 'Patchglass', 'Gatebound', 'Counterledger']);
    const links = (entry.evidence ?? []).map((link) => link.href);
    for (const slug of ['customer-service', 'code-verification', 'flight-routing', 'offline-policy-evaluation']) {
      expect(links, slug).toContain(`/projects/reinforcement-learning/${slug}`);
    }
    for (const repo of ['turncraft-env', 'patchglass', 'gatebound-rl', 'counterledger-ope']) {
      expect(links, repo).toContain(`https://github.com/Sahil170595/${repo}`);
    }
    // numbers from the original runs say so, as the demo pages do
    expect(entry.bullets.join(' ')).toContain('the public repos are cleaned releases without those run artifacts');
  });

  // PhD v4: NeurIPS 2026 workshops FLMSec (2), JUDGe (3), RTCA (5); ethics
  // main (1) and E&D (1); one journal review. Service had been one bullet
  // inside the research entry.
  it('gives reviewing its own section: the conference, the journal and the hackathons', () => {
    const section = page.querySelector('section#service')!;
    expect([...section.querySelectorAll('h3')].map(text)).toEqual(['NeurIPS 2026 reviewer', 'Journal reviewer', 'Hackathon judge']);
    for (const fact of [
      'Workshops: FLMSec (2), JUDGe (3), RTCA (5).',
      'Ethics: main conference (1), Evaluations & Datasets track (1).',
      'All 12 reviews completed.',
      'Advances in Artificial Intelligence and Machine Learning (AAIML; ISSN 2582-9793)',
      'Build for the Border (May 2026) and AI Healthcare Hack NYC (Jul 2026).',
    ]) {
      expect(text(section), fact).toContain(fact);
    }
    expect(RESEARCH.flatMap((item) => item.bullets).filter((bullet) => bullet.startsWith('Service:'))).toEqual([]);
  });

  // résumé v8 (2026-10-01): five Attunica bullets, not nine. Its finding that
  // the serving role bypassed row-level security stays on the résumé: on a
  // public page it reads as a disclosed hole in a PHI system.
  it('carries the Attunica role as résumé v8 states it, without the row-level-security finding', () => {
    const attunica = EXPERIENCE.find((job) => job.company === 'Attunica, LLC')!;
    expect(attunica.bullets).toHaveLength(5);
    const all = attunica.bullets.join(' ');
    for (const fact of [
      'shipped to 2 pilots (NYU Silver MSW program; a 120-therapist clinic)',
      'three-sample median judging',
      '40-fixture judge-validity benchmark',
      'held-out weighted kappa 0.66 vs 0.05 null',
      'fail-safe restricted-role FORCE-RLS rollout',
      'AI-suggested rubric criteria take effect only after instructor review',
    ]) {
      expect(all, fact).toContain(fact);
    }
    expect(all).not.toMatch(/bypass/i);
    expect(HERO_SUMMARY).toContain("Architected Attunica's AWS clinical platform, live in 2 pilots including a 120-therapist clinic");
  });

  it('cites both workshop papers on arXiv', () => {
    const evidence = RESEARCH.flatMap((item) => item.evidence ?? []).map((link) => link.href);
    for (const arxiv of ['https://arxiv.org/abs/2605.27763', 'https://arxiv.org/abs/2610.01801']) expect(evidence, arxiv).toContain(arxiv);
  });

  it('links the three companies to their sites, in a new tab', () => {
    for (const [company, href] of [
      ['SimpleClosure', 'https://simpleclosure.com'],
      ['GhostEye Inc. (YC S25)', 'https://ghosteye.ai'],
      ['Attunica, LLC', 'https://attunica.ai'],
    ]) {
      const link = [...page.querySelectorAll('a')].find((a) => text(a) === company);
      expect(link, company).toBeDefined();
      expect(link!.getAttribute('href')).toBe(href);
      expect(link!.getAttribute('target')).toBe('_blank');
      expect(link!.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });
});

describe('work page layout', () => {
  it('puts the title across the page, then the call to action first in the rail, the profile links after it, and an index of the six sections', () => {
    expect(page.querySelector('header h1')).not.toBeNull();
    const rail = page.querySelector('.profile-rail')!;
    const links = [...rail.querySelectorAll('a[href]')].filter((a) => !a.getAttribute('href')!.startsWith('#'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([PROFILE_CTA.href, ...PROFILE_LINKS.map((l) => l.href)]);
    // one ember pill; the profile links are quiet text links, with no hairline box
    expect(links[0].className.split(/\s+/)).toContain('bg-primary');
    for (const link of links.slice(1)) {
      expect(link.className.split(/\s+/).filter((c) => BORDER_WIDTH.test(c)), link.getAttribute('href')!).toEqual([]);
      expect(link.getAttribute('target')).toBe('_blank');
    }
    const index = [...rail.querySelectorAll('nav[aria-label="On this page"] a')].map((a) => a.getAttribute('href') ?? '');
    expect(index).toEqual(['#research', '#projects', '#experience', '#service', '#education', '#skills']);
    for (const id of index) expect(page.querySelector(`section${id}`), id).not.toBeNull();
  });

  // R5 design re-judge: /work had no visual. The roles, drawn from their
  // own dates on one axis, under the lede: the page's visual anchor.
  it('draws the roles on one time axis under the lede, oldest first, the ones still running marked', () => {
    // revealed on scroll where it starts below the fold (a phone)
    const figure = page.querySelector('.profile-rail + div > p + [data-reveal] > figure.timeline')!;
    expect(figure, 'a timeline figure right under the lede').not.toBeNull();
    const chronological = [...EXPERIENCE].sort((a, b) => startOf(a.dates) - startOf(b.dates));
    const lanes = [...figure.querySelectorAll('ol > li')];
    expect(lanes.map((li) => text(li.querySelector('.timeline-label')!))).toEqual(chronological.map((job) => job.company));
    expect(lanes.map((li) => text(li.querySelector('.timeline-dates')!))).toEqual(chronological.map((job) => job.dates));
    const running = chronological.map((job) => String(job.dates.endsWith('Present')));
    expect(lanes.map((li) => li.getAttribute('data-ongoing'))).toEqual(running);
  });

  it('sets research and roles as hairline rows, current roles marked live', () => {
    expect(page.querySelectorAll('#research li.list-row')).toHaveLength(RESEARCH.length);
    expect(page.querySelectorAll('#experience li.list-row')).toHaveLength(EXPERIENCE.length);
    const current = EXPERIENCE.filter((job) => job.dates.endsWith('Present')).length;
    expect(page.querySelectorAll('#experience .live-dot')).toHaveLength(current);
  });

  it('opens on the entrance, the first research rows joining it after the rail', () => {
    const groups = new Set([...page.querySelectorAll<HTMLElement>(`.${ENTRANCE_GROUP_CLASS}`)].map((g) => g.style.getPropertyValue('--group')));
    expect([...groups].sort()).toEqual(['0', '1', '2']);
    const items = [...page.querySelectorAll<HTMLElement>(`[${ENTRANCE_ITEM_ATTRIBUTE}]`)];
    expect(items.length).toBeGreaterThanOrEqual(1);
    for (const item of items) {
      expect(item.closest('#research'), 'entrance items are the first research rows').not.toBeNull();
      expect(item.style.getPropertyValue('--entrance-items-after')).toBe(String(PROFILE_ITEMS_AFTER));
    }
  });

  // R4 design re-judge: /work was 9,226px of bullets. Each entry shows its
  // lead bullets and folds the rest into one closed disclosure; every word
  // stays on the page (and in find-in-page), one click away.
  it('shows the lead bullets of each entry and folds the rest, word for word, into one closed disclosure', () => {
    const rowsFor = (section: string) => [...page.querySelectorAll(`#${section} li.list-row`)];
    const entries = [
      ...rowsFor('research').map((row, i) => [row, RESEARCH[i].bullets, RESEARCH_VISIBLE] as const),
      ...rowsFor('experience').map((row, i) => [row, EXPERIENCE[i].bullets, ROLE_VISIBLE] as const),
    ];
    expect(entries).toHaveLength(RESEARCH.length + EXPERIENCE.length);
    for (const [row, bullets, visible] of entries) {
      const shown = [...row.querySelectorAll(':scope ul:not(details ul) > li')].map(text);
      expect(shown).toEqual(bullets.slice(0, visible));
      const folds = row.querySelectorAll('details');
      if (bullets.length <= visible) {
        expect(folds).toHaveLength(0);
        continue;
      }
      expect(folds).toHaveLength(1);
      const fold = folds[0] as HTMLDetailsElement;
      expect(fold.open).toBe(false);
      expect(text(fold.querySelector('summary')!)).toContain(`Show ${bullets.length - visible} more`);
      expect([...fold.querySelectorAll('ul > li')].map(text)).toEqual(bullets.slice(visible));
    }
  });

  // a11y re-judge P2-N1: five of eight summaries read "Show 1 more" with no
  // context. Each names its entry for assistive tech; the line stays quiet.
  it('names every disclosure after its entry, for assistive tech only', () => {
    const named = [
      ...[...page.querySelectorAll('#research li.list-row')].map((row, i) => [row, RESEARCH[i].label] as const),
      ...[...page.querySelectorAll('#experience li.list-row')].map((row, i) => [row, `${EXPERIENCE[i].role}, ${EXPERIENCE[i].company}`] as const),
    ];
    const summaries = named.filter(([row]) => row.querySelector('summary'));
    expect(summaries.length).toBeGreaterThanOrEqual(1);
    const names = summaries.map(([row, entry]) => {
      const context = row.querySelector('summary .sr-only')!;
      expect(context, entry).not.toBeNull();
      expect(text(context), entry).toBe(`about ${entry}`);
      return text(row.querySelector('summary')!);
    });
    expect(new Set(names).size).toBe(names.length);
  });

  // perf re-judge: plain links in view at load prefetched their pages
  it('prefetches every in-site link on intent, not on sight', () => {
    const internal = [...page.querySelectorAll('a[href^="/"]')];
    expect(internal.length).toBeGreaterThanOrEqual(1 + NEXT_LINKS.length + 1);
    for (const link of internal) expect(link.getAttribute('data-prefetch'), link.getAttribute('href')!).toBe('off');
  });

  // re-judge P1-7: "AWQ/GPTQ/SmoothQuant/FP8/RTN/GGUF;" has no break
  // opportunity and ran the page to 353px at 320; folded bullets included
  it('lets a long unbroken token in a bullet break anywhere, so it never widens the page', () => {
    const bullets = [...page.querySelectorAll(':is(#research, #experience) li.list-row ul > li')];
    expect(bullets.length).toBe([...RESEARCH, ...EXPERIENCE].reduce((n, entry) => n + entry.bullets.length, 0));
    for (const bullet of bullets) expect(bullet.className.split(/\s+/)).toContain('[overflow-wrap:anywhere]');
  });

  it('reveals every row as it scrolls in', () => {
    const rows = RESEARCH.length + EXPERIENCE.length;
    expect(page.querySelectorAll('li.list-row[data-reveal]').length).toBeGreaterThanOrEqual(rows);
  });

  it('draws no boxed panels: no signal classes, and only the closing row’s hairline pills', () => {
    expect(markup).not.toMatch(/signal-(panel|pill|divider)/);
    const bordered = [...page.querySelectorAll('*')].filter((el) => [...el.classList].some((c) => BORDER_WIDTH.test(c)));
    expect(bordered.every((el) => el.classList.contains('pressable'))).toBe(true);
    expect(bordered.length).toBeLessThanOrEqual(MAX_BORDERED);
  });
});
