import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LandingPage, { metadata } from '@/app/page';
import { NAV_RECEDE_ATTRIBUTE, NAV_RECEDE_SCOPE_ATTRIBUTE, recedeAround } from '@/components/motion/navRecede';
import { ECOSYSTEM_EDGES } from '@/components/platform/connections';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { CORE_ID, ECOSYSTEM_CORE, ECOSYSTEM_SYSTEMS, nodeById } from '@/lib/ecosystem';
import { ACCEPTED, PUBLIC_PREPRINTS } from '@/lib/papers';
import { CORE_LEDE, FIVE_GATES, GATEWAY_BODY, PICK_LINE, TRUTH_LINES, WAYS_IN, captionBlurb } from '../actCopy';
import { ACTS } from '../acts';
import { landingJsonLd } from '../landingJsonLd';

// The served page is the whole page: crawlers, screen readers, text-only
// agents and no-JS visitors get every system, blurb and destination, the
// core, and the ways into the site. Ported from the old landingSsr,
// landingContract and landingClose tests.

const page = document.createElement('main');
page.innerHTML = renderToStaticMarkup(<LandingPage />);
const section = (id: string) => page.querySelector<HTMLElement>(`section#${id}`)!;
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const hrefs = (el: Element) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
const DESTINATIONS = ['/reports', '/papers', '/platform', '/projects', '/work'];
/** the nine as the film visits them */
const IN_FILM_ORDER = ACTS.flatMap(({ system }) => (system ? [nodeById(system)] : []));

describe('the document', () => {
  it('is twelve sections in film order, each named by its own heading', () => {
    const sections = [...page.querySelectorAll('section')];
    expect(sections.map(({ id }) => id)).toEqual(ACTS.map(({ id }) => id));
    for (const el of sections) {
      const heading = page.querySelector(`#${el.getAttribute('aria-labelledby')}`);
      expect(el.contains(heading), el.id).toBe(true);
      expect(heading?.tagName, el.id).toBe(el.id === 'open' ? 'H1' : 'H2');
    }
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelectorAll('h1, h2, h3, h4')).toHaveLength(ACTS.length);
  });

  it('opens on the headline, the counts and the two first ways in', () => {
    const open = section('open');
    expect(text(open.querySelector('h1'))).toBe('Nine systems. One constitutional core.');
    expect(text(open)).toContain(`${REPORTS.DISPLAY} technical reports and ${MEASUREMENTS.DISPLAY} measurements in orbit.`);
    expect(hrefs(open)).toEqual(['/reports', '/papers']);
    expect([...open.querySelectorAll('a')].map(text)).toEqual(['Research archive', 'Papers']);
  });

  it('says whose site it is in one quiet line over the headline, which stays the heading', () => {
    const [name, headline] = section('open').querySelector('.act-copy')!.children;
    expect(text(name)).toBe('Sahil Kadadekar. AI systems and the research behind them.');
    expect(name.tagName).toBe('P');
    expect(name.className).not.toMatch(/uppercase|font-mono|label-/);
    expect(headline.tagName).toBe('H1');
  });

  it('gives every system its name, its blurb and its destination, in its own words', () => {
    for (const { id, name, href, ctaLabel } of ECOSYSTEM_SYSTEMS) {
      const act = section(id);
      // the last act is about the archive: the line under its heading says what the blurb does
      if (id === 'this-site') expect(text(act).toLowerCase()).toContain(name.toLowerCase());
      else {
        expect(text(act.querySelector('h2')), id).toBe(name);
        expect(text(act), id).toContain(captionBlurb(id));
      }
      const link = [...act.querySelectorAll('a')].find((a) => a.getAttribute('href') === href);
      expect(text(link ?? null), id).toBe(ctaLabel);
    }
  });

  it('adds each true line to its act, and the five gates to the planner', () => {
    for (const [id, line] of Object.entries(TRUTH_LINES)) expect(text(section(id)), id).toContain(line);
    const gates = section('chimeraforge').querySelector('ol')!;
    expect([...gates.children].map(text)).toEqual(FIVE_GATES.map(({ label, optIn }) => (optIn ? `${label} (opt-in)` : label)));
    expect(gates.getAttribute('aria-label')).toBeTruthy();
  });

  it('puts the core in the shadow with its link', () => {
    const core = section('chimera');
    expect(text(core.querySelector('h2'))).toBe(ECOSYSTEM_CORE.name);
    expect(text(core)).toContain(CORE_LEDE);
    expect(hrefs(core)).toEqual(['/platform']);
  });

  it('calls the roll: all nine by name, linked, and says only what is true of the gateway', () => {
    const gateway = section('gateway');
    expect(text(gateway)).toContain(GATEWAY_BODY);
    const roll = gateway.querySelector('ul')!;
    // in the order they came by
    expect([...roll.querySelectorAll('a')].map(text)).toEqual(IN_FILM_ORDER.map(({ name }) => name));
    expect(hrefs(roll)).toEqual(ECOSYSTEM_SYSTEMS.map(({ href }) => href));
    // a name alone would not say which of them leave the site, and for where
    expect([...roll.querySelectorAll('a')].map((link) => link.getAttribute('title'))).toEqual(ECOSYSTEM_SYSTEMS.map(({ ctaLabel }) => ctaLabel));
    // some of them call the gateway; not nine
    expect(text(page)).not.toMatch(/\b(all|the) nine\b[^.]*\b(call|connect|reach|run through)\b/i);
  });

  it('writes the story over the upright still for the eye alone: who takes part is linked there, and in the list for everybody else', () => {
    const gateway = section('gateway');
    const over = gateway.querySelector('.still-names')!;
    expect(over.closest('[aria-hidden="true"]')).not.toBeNull();
    const names = [...over.querySelectorAll('a')];
    for (const name of names) expect(name.tabIndex, text(name)).toBe(-1);
    const listed = [...gateway.querySelectorAll('li[data-in-still]')].map((row) => row.querySelector('a')!);
    const ways = (links: HTMLAnchorElement[]) => new Set(links.map((a) => `${a.getAttribute('href')} ${a.getAttribute('target')}`));
    expect(listed).toHaveLength(names.length);
    expect(ways(names)).toEqual(ways(listed));
    expect(text(over)).toContain(ECOSYSTEM_CORE.name);
  });

  it('claims of the gateway only calls the platform map knows to be live', () => {
    expect(GATEWAY_BODY).toBe('The web console, the Android client and five messaging channels all call one gateway, and the gateway calls the core.');
    const calls = (from: string, to: string) => ECOSYSTEM_EDGES.some((edge) => edge.from === from && edge.to === to && edge.kind === 'call' && edge.status === 'live');
    for (const caller of ['jarvis-console', 'chimeradroid', 'echo']) expect(calls(caller, 'banterpacks'), caller).toBe(true);
    expect(calls('banterpacks', CORE_ID)).toBe(true);
    // the channels it counts are the ones Echo's own blurb lists
    expect(nodeById('echo').blurb).toContain('Slack, Discord, Telegram, WhatsApp, and email');
  });

  it('says once that Wyvern is a simulation', () => {
    expect(text(section('project-wyvern')).match(/sim(?:ulation|-only)/gi)).toHaveLength(1);
    expect(text(section('project-wyvern'))).toContain('Simulation only, and still being built.');
  });

  it('closes on what the archive is, the number of plates from the data', () => {
    const close = section('this-site');
    expect(text(close.querySelector('h2'))).toBe('The research is written down.');
    expect(text(close.querySelector('h2 + p'))).toBe(`${REPORTS.DISPLAY} plates, one for each report. ${PICK_LINE}`);
    // a promise only the film keeps: the stylesheet shows it, and it is not read out
    const pick = close.querySelector('.pick-line')!;
    expect(text(pick)).toBe('Pick one to read it.');
    expect(pick.getAttribute('aria-hidden')).toBe('true');
  });

  it('gives the close one main action, the archive, and the other ways in as plain links', () => {
    const [main, ...others] = section('this-site').querySelectorAll('nav a');
    expect(main.className).toMatch(/\bbg-primary\b/);
    expect(main.className).toMatch(/\bmin-h-12\b/);
    for (const link of [...others, section('this-site').querySelector('.act-ways > a')!]) {
      expect(link.className, text(link)).not.toMatch(/\bbg-|\btext-primary\b(?<!hover:text-primary)/);
      expect(link.className, text(link)).toMatch(/\bmin-h-11\b/);
    }
  });

  it('closes on the five ways into the site, in order, with live counts', () => {
    const nav = section('this-site').querySelector('nav')!;
    expect(hrefs(nav)).toEqual(DESTINATIONS);
    expect(nav.getAttribute('aria-label')).toBe('Into the site');
    for (const { title, blurb } of WAYS_IN) {
      expect(text(nav)).toContain(title);
      expect(text(nav)).toContain(blurb);
      expect(blurb, title).not.toMatch(/[—!]/);
    }
    expect(text(nav)).toContain(`${REPORTS.DISPLAY} technical reports and ${MEASUREMENTS.DISPLAY} measurements`);
    expect(text(nav)).toContain(`${ACCEPTED.length} workshop papers accepted and ${PUBLIC_PREPRINTS.length} public preprints`);
  });

  it('prints no figure among the ways in that is not a live count', () => {
    // longest first, so a short count never eats part of a long one
    const counts = [MEASUREMENTS.DISPLAY, REPORTS.DISPLAY, String(ACCEPTED.length), String(PUBLIC_PREPRINTS.length), String(ECOSYSTEM_SYSTEMS.length)];
    let rest = text(section('this-site').querySelector('nav'));
    for (const count of new Set(counts)) {
      expect(rest).toContain(count);
      rest = rest.replaceAll(count, '');
    }
    expect(rest).not.toMatch(/\d/);
  });

  it('titles the ways in, and the acts that are not a name, in sentence case', () => {
    const titles = [...WAYS_IN.map(({ title }) => title), text(section('open').querySelector('h1')).split('. ')[0], text(section('gateway').querySelector('h2')), text(section('this-site').querySelector('h2'))];
    for (const title of titles) expect(title.slice(1), title).toBe(title.slice(1).toLowerCase());
  });

  it('uses none of the names this page has outgrown', () => {
    expect(text(page)).not.toMatch(/\batlas\b|observatory|tracking/i);
  });

  it('opens repositories in a new tab and stays in this one for the site', () => {
    for (const link of page.querySelectorAll('section a')) {
      const external = /^https?:/.test(link.getAttribute('href')!);
      expect(link.getAttribute('target'), link.outerHTML).toBe(external ? '_blank' : null);
      if (external) expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('keeps tab order in document order, the rail after the acts', () => {
    expect(page.querySelector('[tabindex]:not([tabindex="-1"])')).toBeNull();
    const links = [...page.querySelectorAll('a')];
    const lastCopy = links.findLastIndex((a) => a.closest('section'));
    const firstRail = links.findIndex((a) => a.closest('nav[aria-label="Acts"]'));
    expect(firstRail).toBe(lastCopy + 1);
  });

  it('needs no script to read: no act is served hidden', () => {
    for (const el of page.querySelectorAll('section, .act-text, .act-copy')) {
      expect(el.hasAttribute('hidden') || el.hasAttribute('inert') || el.hasAttribute('aria-hidden')).toBe(false);
    }
    expect(page.querySelector('canvas, video')).toBeNull();
  });
});

describe('leaving the page', () => {
  it('recedes the copy of the act it leaves from, and nothing of the picture', () => {
    const act = section('echo');
    const link = act.querySelector('a')!;
    expect(link.closest(`[${NAV_RECEDE_SCOPE_ATTRIBUTE}]`)).not.toBeNull();
    const undo = recedeAround(link);
    const marked = [...page.querySelectorAll(`[${NAV_RECEDE_ATTRIBUTE}]`)];
    expect(marked.length).toBeGreaterThan(0);
    for (const el of marked) {
      expect(act.contains(el)).toBe(true);
      expect(el.closest('.act-still')).toBeNull();
      expect(el.querySelector('img')).toBeNull();
    }
    undo();
  });

  it('links through IntentLink, which prefetches on intent and never on sight', () => {
    const DIR = path.join(process.cwd(), 'src', 'components', 'landing');
    for (const file of fs.readdirSync(DIR).filter((name) => name.endsWith('.tsx'))) {
      expect(fs.readFileSync(path.join(DIR, file), 'utf8'), file).not.toMatch(/from ['"]next\/link['"]/);
    }
  });
});

describe('structured data', () => {
  const data = landingJsonLd();

  it('names the page to a search and in a shared link as it does here', () => {
    const { name, description } = data;
    expect(metadata.title).toEqual({ absolute: name });
    expect(metadata.description).toBe(description);
    for (const shared of [metadata.openGraph, metadata.twitter]) expect(shared).toMatchObject({ title: name, description });
    // named here, the card would lose the size and the alt text that come with its file
    expect(metadata.openGraph).not.toHaveProperty('images');
  });

  it('is on the page, describing the core and the nine systems from the same data', () => {
    const script = page.querySelector('script[type="application/ld+json"]')!;
    expect(JSON.parse(script.textContent!)).toEqual(JSON.parse(JSON.stringify(data)));
    expect(data.about.name).toBe(ECOSYSTEM_CORE.name);
    expect(data.about.description).toBe(ECOSYSTEM_CORE.blurb);
    expect(data.mainEntity.numberOfItems).toBe(9);
    expect(data.mainEntity.itemListElement.map(({ position, item }) => [position, item.name, item.description])).toEqual(
      IN_FILM_ORDER.map(({ name, blurb }, index) => [index + 1, name, blurb]),
    );
  });

  it('says whose it is, and loses nothing on the way out', () => {
    expect(data.author.name).toBe('Sahil Kadadekar');
    expect(data.publisher.name).toBe('Chimeraforge');
    // JSON.stringify drops what is undefined instead of saying so
    const served = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!) as Record<string, unknown>;
    for (const key of ['name', 'description', 'url', 'about', 'author', 'publisher', 'mainEntity']) expect(served[key], key).toBeTruthy();
  });

  it('uses absolute addresses only', () => {
    for (const url of [data.url, data.about.url, ...data.mainEntity.itemListElement.map(({ item }) => item.url)]) expect(url).toMatch(/^https:\/\//);
  });
});
