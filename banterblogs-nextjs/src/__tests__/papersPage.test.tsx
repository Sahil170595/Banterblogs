import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import PapersPage from '@/app/papers/page';
import { ENTRANCE_GROUP_CLASS, ENTRANCE_ITEM_ATTRIBUTE, HEAD_ENTRANCE_GROUPS } from '@/components/motion/entrance';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { reportFigure } from '@/lib/reports/figures';

// /papers is the proof page for the R3 primitives (A5): an unboxed PageHeader
// with the tally in its stat row, each paper a Card with its status Badge,
// venue line and ButtonLinks, withheld submissions a counted row, reveals on
// the lists and hover depth on the linked papers. The owner's copy survives
// sentence for sentence.

// Every sentence of main's /papers prose, verbatim.
const OWNER_PROSE = [
  'Independent research on inference optimization, constitutional AI architectures, and empirical safety evaluation.',
  'The first paper was presented at the ICML 2026 Workshop on Hypothesis Testing, a second was accepted at the NeurIPS 2026 Workshop on Foundations of Language Model Security, and 2 more studies are public on arXiv, with 12 in preparation.',
  `Each is backed by reproducible technical reports and artifact-level provenance from a ${MEASUREMENTS.DISPLAY} measurement program.`,
  'The ICML 2026 workshop paper was accepted 2026-05-22 and presented at the workshop — the first peer-reviewed paper from the program.',
  'The first paper on Chimera’s own thesis, from Banterpacks, was accepted at the NeurIPS 2026 Workshop on Foundations of Language Model Security.',
  'The speculative-decoding screen and the quantization safety-proxy study are public arXiv preprints.',
  'Synthesis papers and methodology work derived from the published technical report archive, plus papers out of review and being revised for resubmission.',
  '4 workshop papers revising after decisions; titles withheld.',
  `${REPORTS.DISPLAY} technical reports with ${MEASUREMENTS.DISPLAY} measurements — the evidence layer behind these papers.`,
  'Experience, education, and the engineering that surrounds the research.',
  'The constitutional AI ecosystem these findings are built into.',
];
// the three cards' preprints, then the FLMSec paper's (announced 2026-10-01)
const ARXIV = ['https://arxiv.org/abs/2605.27763', 'https://arxiv.org/abs/2606.25097', 'https://arxiv.org/abs/2606.10154', 'https://arxiv.org/abs/2610.01801'];
const DEMO = 'https://huggingface.co/spaces/build-small-hackathon/quantsafe-certifier';
// the accepted papers' posters, served from public/posters (added 2026-12-02)
const POSTERS = ['/posters/icml2026-hypothesis-testing-bis-poster.pdf', '/posters/neurips2026-flmsec-safe-prototype-poster.pdf'];
// every evidence link on main, in order
const EVIDENCE = [138, 144, 125, 134, 142, 134, 135, 136, 137, 123, 127, 133, 112, 114, 115, 145, 164, 130, 132, 126, 147, 140, 139];
const LISTED_PAPERS = 12;
// the presented paper and the two public preprints: the papers with a picture
const PUBLISHED = 3;
// the FLMSec paper, accepted 2026-09-30: no report in the archive backs it, so
// no picture, so a row (R4: cards only where there is a picture)
const ACCEPTED_ROWS = 1;
const FLMSEC_TITLE = 'A Safe Prototype Is Not a Safety Direction: Reference Dependence and Prompt Confounds in Response-Safety Embeddings';
// the workshop's own name, as arXiv and the camera-ready print it
const FLMSEC_VENUE = 'NeurIPS 2026 Workshop on Foundations of Language Model Security';
const IN_PREP_ROWS = 8;
const BORDER_WIDTH = /^(?:[\w-]+:)*border(?:-[trblxy])?(?:-\d+)?$/;

let page: HTMLElement;
let markup: string;
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeAll(() => {
  markup = renderToStaticMarkup(<PapersPage />);
});
// testing-library unmounts after every test, so each test mounts its own
beforeEach(() => {
  page = render(<PapersPage />).container;
});

describe('papers head', () => {
  it('titles the page "Papers" and moves the tally out of the h1 into the stat row, with the total and the measurements', () => {
    const h1s = page.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(text(h1s[0])).toBe('Papers');
    const stats = page.querySelector('ul[aria-label="The papers in numbers"]')!;
    expect([...stats.querySelectorAll('li')].map(text)).toEqual([
      '2 accepted',
      '2 public preprints',
      '16 papers total',
      `${MEASUREMENTS.SHORT} measurements`,
    ]);
    expect(text(page)).toContain('Author: Sahil Kadadekar · Independent research');
  });

  it('keeps every sentence of the owner copy', () => {
    const all = text(page);
    for (const sentence of OWNER_PROSE) expect(all, sentence).toContain(sentence);
  });

  it('opens on the header entrance, then the first papers join the sequence; the section head, the largest text, paints at once', () => {
    const groups = [...page.querySelectorAll<HTMLElement>(`.${ENTRANCE_GROUP_CLASS}`)].map((g) => g.style.getPropertyValue('--group'));
    expect(groups).toEqual(['0', '1', '2']);
    // a delayed fade from 0 is credited to LCP only when it ends (~1.1s measured), and the
    // first section's description is the page's LCP element, so it never joins the entrance
    const firstHead = page.querySelector('#published-heading')!.parentElement!;
    expect(firstHead.closest(`.${ENTRANCE_GROUP_CLASS}, [${ENTRANCE_ITEM_ATTRIBUTE}]`)).toBeNull();
    const items = [...page.querySelectorAll<HTMLElement>(`[${ENTRANCE_ITEM_ATTRIBUTE}]`)];
    expect(items).toHaveLength(PUBLISHED);
    for (const item of items) expect(item.style.getPropertyValue('--entrance-items-after')).toBe(String(HEAD_ENTRANCE_GROUPS));
    expect(items.map((item) => item.querySelector('article')?.querySelector('h3')?.textContent)).toEqual([
      'A Paired Testing Protocol for Batch-Conditioned Refusal Robustness in LLM Serving',
      'Speculative Decoding at Temperature Zero: A Scoped Safety-Invariance Screen with a 48,072-Sample Expansion',
      'Quality Is Not a Safety Proxy Under Quantization',
    ]);
  });
});

describe('papers', () => {
  it('lists every paper with its status badge and venue line, and never a withheld title', () => {
    const articles = [...page.querySelectorAll('article')];
    expect(articles).toHaveLength(LISTED_PAPERS);
    const badges = articles.map((article) => article.querySelector('.text-label-12-mono.rounded-full'));
    expect(badges.every(Boolean)).toBe(true);
    const tones = Object.fromEntries(badges.map((badge) => [text(badge!), badge!.className.match(/text-(status-\w+|foreground\/80)/)?.[1]]));
    // no paper carries Submitted: none is out for review
    expect(tones).toEqual({
      Presented: 'status-green',
      Accepted: 'status-green',
      Preprint: 'status-blue',
      Synthesis: 'foreground/80',
      'In preparation': 'foreground/80',
    });
    expect(text(articles[0])).toContain('ICML 2026 Workshop on Hypothesis Testing');
  });

  it('keeps the arXiv, demo and evidence links, as buttons', () => {
    const hrefs = [...page.querySelectorAll('main a, a')].map((a) => a.getAttribute('href'));
    for (const arxiv of ARXIV) expect(hrefs, arxiv).toContain(arxiv);
    expect(hrefs).toContain(DEMO);
    const evidence = hrefs.filter((href) => href?.startsWith('/reports/technical-report-')).map((href) => Number(href!.slice(-3)));
    expect(evidence).toEqual(EVIDENCE);
    for (const href of ['/reports', '/work', '/platform']) expect(hrefs).toContain(href);
    // a title that leads to its preprint is the card's or row's own link; every other link is a button
    for (const button of page.querySelectorAll(`a[href^="https://arxiv.org"]:not(.card-link):not(.row-link), a[href="${DEMO}"], a[href^="/reports/technical-report-"]`)) {
      expect(button.className.split(/\s+/)).toEqual(expect.arrayContaining(['pressable', 'rounded-full']));
    }
  });

  it('links each accepted paper to its poster PDF, as a button, and every poster file exists', () => {
    for (const poster of POSTERS) {
      const links = [...page.querySelectorAll(`a[href="${poster}"]`)];
      expect(links, poster).toHaveLength(1);
      expect(text(links[0])).toContain('Poster');
      expect(links[0].className.split(/\s+/)).toEqual(expect.arrayContaining(['pressable', 'rounded-full']));
      expect(existsSync(join(process.cwd(), 'public', poster)), `public${poster}`).toBe(true);
    }
  });

  // R4 design re-judge: 10 of 12 cards were text-only boxes of uneven height,
  // one of them filler. Cards stay only where there is a picture.
  it('keeps cards for the public papers only, each with its evidence report picture, its title leading to the preprint', () => {
    const cards = [...page.querySelectorAll('article.card-depth')];
    expect(cards).toHaveLength(PUBLISHED);
    expect(cards.map((card) => card.querySelector('h3 a.card-link')?.getAttribute('href'))).toEqual(ARXIV.slice(0, PUBLISHED));
    for (const card of cards) expect(card.querySelector('svg.rv')).not.toBeNull();
    const surfaces = [...page.querySelectorAll('.card-surface')];
    expect(surfaces).toHaveLength(PUBLISHED);
    expect(surfaces.every((surface) => surface.querySelector('svg.rv'))).toBe(true);
  });

  it("draws the marks of the first evidence report's own figure on its card, or its seeded picture where it has none", () => {
    const cards = [...page.querySelectorAll('article.card-depth')];
    const firstEvidence = cards.map((card) => card.querySelector('a[href^="/reports/"]')!.getAttribute('href')!.replace('/reports/', ''));
    expect(firstEvidence).toEqual(['technical-report-138', 'technical-report-144', 'technical-report-125']);
    cards.forEach((card, index) => {
      const svg = card.querySelector('svg.rv')!;
      if (reportFigure(firstEvidence[index])) {
        expect(svg.getAttribute('data-figure'), firstEvidence[index]).not.toBeNull();
        expect(svg.getAttribute('viewBox')).toBe('0 0 320 90');
        expect(svg.querySelector('text')).toBeNull();
      } else {
        expect(svg.hasAttribute('data-family'), firstEvidence[index]).toBe(true);
      }
    });
  });

  it('sets the accepted paper without a picture and the papers in preparation as numbered hairline rows', () => {
    for (const [section, count] of [['#published', ACCEPTED_ROWS], ['#in-preparation', IN_PREP_ROWS]] as const) {
      const rows = [...page.querySelectorAll(`${section} article.list-row`)];
      expect(rows, section).toHaveLength(count);
      expect(rows.map((row) => text(row.querySelector('.font-mono')!)), section).toEqual(Array.from({ length: count }, (_, i) => String(i + 1).padStart(2, '0')));
    }
    const rowLinks = [...page.querySelectorAll('article.list-row h3 a.row-link')].map((a) => a.getAttribute('href'));
    expect(rowLinks).toEqual(ARXIV.slice(PUBLISHED));
  });

  // R7: the owner's CV (2026-09-21) cites the speculative-decoding preprint by
  // its scope alone; its expansion and equivalence claims were retracted, and
  // the 57/41/2 split is a descriptive two-model share, not a causal one.
  it('describes the speculative-decoding preprint by its scope, and the safety-cost split as the descriptive share it is', () => {
    const preprint = [...page.querySelectorAll('article')][1];
    expect(text(preprint)).toContain('Examines output differences and refusal behavior under temperature-zero speculative decoding.');
    expect(text(page)).toContain(
      'Across two shared anchor models, quantization, backend, and concurrency account for 57%, 41%, and 2% of normalized safety-score changes: descriptive shares, not a causal decomposition.',
    );
    for (const retired of ['60,849', '0.024', '25 of 27', 'null result', 'drives 57%']) expect(text(page), retired).not.toContain(retired);
  });

  // The corrected regime ledger (Banterhearts rebuttal_2026,
  // regimes_corrected_v1.csv, 45 rows) counts 10 hidden-danger cells and 1
  // near-hidden; blocked RTSI recall is 10 of 11 under model, family and
  // quantization blocking. TR125/TR142 still carry the earlier 9.
  it('gives the quantization paper the corrected ledger counts and the blocked recall', () => {
    const thesis = text(page);
    expect(thesis).toContain('10 hidden-danger rows (plus 1 near-hidden)');
    expect(thesis).toContain('refusal falls 10-68pp');
    expect(thesis).toContain('routes 10 of the 11 under blocked validation');
    for (const stale of ['9 hidden-danger rows', 'routes all 10', 'refusal falls 12-68pp']) expect(thesis, stale).not.toContain(stale);
  });

  // the last paper out came back rejected (résumé, 2026-10-13): no paper is
  // under review, so the page claims none and draws no section for one
  it('claims no paper under review while none is out', () => {
    expect(page.querySelector('#under-review')).toBeNull();
    expect(text(page)).not.toMatch(/under (?:peer|double-blind) review/);
    expect(page.querySelector('.text-status-amber')).toBeNull();
  });

  // the workshop decisions landed 2026-09-30: FLMSec accepted the first paper
  // on Chimera's own thesis; the other four were rejected and are revising
  it('lists the FLMSec paper as accepted, by its title and venue', () => {
    const row = [...page.querySelectorAll('#published article.list-row')].find((el) => text(el.querySelector('h3')!) === FLMSEC_TITLE);
    expect(row).toBeDefined();
    const badge = row!.querySelector('.text-label-12-mono.rounded-full')!;
    expect(`${text(badge)} · ${text(badge.nextElementSibling!)}`).toBe(`Accepted · Target: ${FLMSEC_VENUE}`);
    expect(badge.className).toContain('text-status-green');
    expect(text(row!)).toContain('safe-minus-unsafe directions reach ROC-AUC 0.588–0.793');
    expect(row!.querySelector('h3 a.row-link')?.getAttribute('href')).toBe('https://arxiv.org/abs/2610.01801');
  });

  it('counts the four papers revising after the workshop decisions, never by title', () => {
    const section = page.querySelector('#in-preparation')!;
    const line = [...section.querySelectorAll('p')].find((p) => text(p) === '4 workshop papers revising after decisions; titles withheld.');
    expect(line).toBeDefined();
    expect(line!.closest('article')).toBeNull();
  });

  // the three named papers were decided on 2026-09-24: the quantization
  // safety-proxy study keeps its arXiv preprint, the other two are revising
  it('moves the decided papers off review status, into the preprints and the revising rows', () => {
    const status = (title: string) => {
      const article = [...page.querySelectorAll('article')].find((el) => text(el.querySelector('h3')!) === title)!;
      const badge = article.querySelector('.text-label-12-mono.rounded-full')!;
      return `${text(badge)} · ${text(badge.nextElementSibling!)}`;
    };
    expect(status('Quality Is Not a Safety Proxy Under Quantization')).toBe('Preprint · Target: Public preprint');
    expect(status('Many-Shot Jailbreak Under Quantization')).toBe('In preparation · Target: Revising for resubmission');
    expect(status('Multi-Turn Jailbreak × Quantization')).toBe('In preparation · Target: Revising for resubmission');
  });

  it('closes on one quiet onward line: the three links with their reasons, no cards and no ember', () => {
    const onward = page.querySelector('nav[aria-label="Onward"]')!;
    expect([...onward.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/reports', '/work', '/platform']);
    expect(onward.querySelector('.card-surface, .card-depth')).toBeNull();
    expect(onward.innerHTML).not.toMatch(/text-primary/);
  });

  it('reveals the lists as they scroll in', () => {
    expect(page.querySelectorAll('li[data-reveal]').length).toBeGreaterThanOrEqual(LISTED_PAPERS);
  });

  // re-judge P1-7: at 320 the demo button's min-content widened the one
  // implicit (auto) column, and every card with it, to 310px in 288
  // R4: the papers grid and the onward line are the page's two list grids; the
  // paper rows size their body column with minmax(0,1fr) the same way
  it('sizes every card grid’s phone column to the screen, never to its widest card', () => {
    const grids = [...page.querySelectorAll('ul.grid')];
    expect(grids.length).toBeGreaterThanOrEqual(2);
    for (const grid of grids) expect(grid.className.split(/\s+/)).toContain('grid-cols-1');
    const rows = [...page.querySelectorAll('article.list-row')];
    expect(rows).toHaveLength(ACCEPTED_ROWS + IN_PREP_ROWS);
    for (const row of rows) expect(row.className).toContain('grid-cols-[auto_minmax(0,1fr)]');
  });

  it('draws no boxed panels: no signal classes, and borders only on the hairline buttons', () => {
    expect(markup).not.toMatch(/signal-(panel|pill|divider)/);
    const bordered = [...page.querySelectorAll('*')].filter((el) => [...el.classList].some((c) => BORDER_WIDTH.test(c)));
    expect(bordered.every((el) => el.classList.contains('pressable'))).toBe(true);
    // the hairline buttons: one per arXiv preprint, the demo, and one per poster
    expect(bordered.length).toBeLessThanOrEqual(ARXIV.length + 1 + POSTERS.length);
  });
});
