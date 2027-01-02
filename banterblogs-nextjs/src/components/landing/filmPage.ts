import type { SystemId } from '@/lib/ecosystem';
import { ACTS, CAPTION_FADE, type ActId } from './acts';
import type { FilmFrame } from './film/types';
import { FILM_LAYOUT_QUERY } from './filmGate';
import { actIndexAt, captionAt, currentAct, placeAtU, scrollForU, uAtPlace, uAtScroll, type CaptionPose, type Place } from './filmPath';
import { createRollCall } from './filmRollCall';

// The page's side of the film: where it is scrolled to, the words it shows
// at a position, and the stills' dissolve where the browser has no scroll
// timelines. Written to the DOM directly: nothing here renders React.
// Everything is a function of the scroll position alone, so a jump over any
// number of acts leaves the page as scrolling there would have.

export const STILL_TIMELINES = 'animation-timeline: scroll()';
// A still dissolves in once its section has come this far up the view. Under
// scrolling words that is where the last act's heading goes under the header
// and the next one's comes up from the bottom, so neither is read over the
// other's picture. The archive's words are at the top of their section, right
// behind the roll call's: there it is half way between the two. In the film
// layout it is exactly at the act's start.
const STILL_ARRIVES_AT = 0.3;
const ARCHIVE_ARRIVES_AT = 0.5;
const STILL_ARRIVES_AT_ACT = 0;
// fewer than half of the words' strength: a click there is meant for nothing
const AWAY_BELOW = 0.5;
// the act the static layout is on is the one across the middle of the view
const READING_LINE = 0.5;
// faded words go back to the head of their track once they are safely unseen
const PAST_AFTER = 2 * CAPTION_FADE;

export interface FilmPage {
  readonly root: HTMLElement;
  readonly stage: HTMLElement;
  /** the position in the film that the page is scrolled to (film layout only) */
  readU(): number;
  /** where the reader is, in terms that outlast a change of layout */
  readPlace(): Place;
  /** the layout has changed: forgets what was measured in the old one and puts the reader back at `place` */
  relayout(place: Place): void;
  /** changes with the layout: nothing a script or a phone's toolbar does changes it */
  size(): string;
  /** publishes the act on screen for the rail */
  markAct(): void;
  /** puts the words, and the roll call's names, where one frame of the film has them */
  show(frame: Pick<FilmFrame, 'u' | 'labels' | 'told'>): void;
  /** tells `light` which machine of the roll call the reader points at; returns the undo */
  followPointing(light: (id: SystemId | null) => void): () => void;
  /** gives the words to the film, or back to the scroll */
  holdWords(film: boolean): void;
  /** tells the stylesheet, and the words, whether the film layout has to do without a film on this visit */
  goWithoutFilm(isFilmless: boolean): void;
  /** places the words and the stills by the scroll, where neither the film nor the stylesheet does */
  followScroll(): void;
  /** brings an act's words up at once; returns where the page is then, or null if they were up already */
  reveal(actId: string): number | null;
  /** has the script dissolve the stills, unless the stylesheet already does; returns the undo */
  dissolveStills(): () => void;
  dispose(): void;
}

const inFilmLayout = () => window.matchMedia(FILM_LAYOUT_QUERY).matches;
/** the film layout in a browser whose stylesheet cannot read the scroll */
const scriptScrolls = () => inFilmLayout() && !CSS.supports(STILL_TIMELINES);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function byAttribute(root: HTMLElement, attribute: string): Map<string, HTMLElement> {
  const found = [...root.querySelectorAll<HTMLElement>(`[${attribute}]`)];
  return new Map(found.map((el) => [el.getAttribute(attribute) ?? '', el]));
}

export function createFilmPage(root: HTMLElement, stage: HTMLElement): FilmPage {
  const sections = byAttribute(root, 'data-act');
  const texts = byAttribute(root, 'data-act-text');
  const stills = byAttribute(root, 'data-still');
  const rollCall = createRollCall(root, stage);
  const poses = new Map<string, CaptionPose>();
  let filmHasWords = false;
  let isFilmless = false;
  // how far up the view a section brings its still in; null: the stylesheet dissolves them
  let arrivesAt: ((id: ActId) => number) | null = null;
  // the stage is exactly one screen tall in the film layout, which can end between two pixels
  const screen = () => stage.getBoundingClientRect().height;
  const readU = () => uAtScroll(root.getBoundingClientRect().top, screen());
  const sectionAt = (index: number) => sections.get(ACTS[index].id);
  const scrollTo = (top: number) => window.scrollTo({ top, behavior: 'instant' });
  const scrollToU = (u: number) => scrollTo(scrollForU(u, root.getBoundingClientRect().top + window.scrollY, screen()));

  const actAcross = (line: number) => {
    let index = 0;
    ACTS.forEach((_, at) => {
      const top = sectionAt(at)?.getBoundingClientRect().top;
      if (top !== undefined && top <= line) index = at;
    });
    return index;
  };

  const show: FilmPage['show'] = ({ u, labels, told }) => {
    for (const act of ACTS) {
      const text = texts.get(act.id);
      const pose = captionAt(act, u, isFilmless);
      const last = poses.get(act.id);
      if (!text || (last?.opacity === pose.opacity && last.shift === pose.shift)) continue;
      poses.set(act.id, pose);
      text.style.setProperty('--shown', String(pose.opacity));
      text.style.setProperty('--shift', String(pose.shift));
      text.toggleAttribute('data-away', pose.opacity < AWAY_BELOW);
      if (pose.opacity === 0) text.removeAttribute('data-up');
      // pinned to the view while any of it shows; unless it is taller than the view, to be scrolled through.
      // Both in whole pixels: words as tall as the view are not taller for being rounded up.
      else if (!text.hasAttribute('data-up')) text.dataset.up = text.offsetHeight > stage.offsetHeight ? 'tall' : 'whole';
    }
    rollCall?.show({ labels, told }, poses.get('gateway')?.shift ?? 0);
  };

  const markStills = () => {
    if (arrivesAt === null) return;
    const lineOf = arrivesAt;
    // read together, then written: no layout per still
    const arrived = ACTS.map(({ id }, index) => {
      const top = sections.get(id)?.getBoundingClientRect().top ?? Infinity;
      return { id, shown: index === 0 || top <= window.innerHeight * lineOf(id) };
    });
    for (const { id, shown } of arrived) {
      const still = stills.get(id);
      const mark = String(shown);
      // one that has not been on screen keeps no mark, so it has nothing to fade from
      if (!still || still.dataset.shown === mark || (!shown && still.dataset.shown === undefined)) continue;
      // one the reader has gone past stays, under the next
      still.dataset.shown = mark;
    }
  };

  // A search or a screen reader scrolls to words where they are laid out.
  // Words left at the end of their track would be found too late for their
  // caption, so past ones wait at its head, as ones still to come do.
  const markPast = () => {
    if (!inFilmLayout()) return;
    const u = readU();
    for (const { id, caption } of ACTS) texts.get(id)?.toggleAttribute('data-past', u > caption[1] + PAST_AFTER);
  };

  const followScroll = () => {
    markStills();
    markPast();
    if (!filmHasWords && scriptScrolls()) show({ u: readU(), labels: [] });
  };

  return {
    root,
    stage,
    readU,
    show,
    followScroll,

    readPlace() {
      if (inFilmLayout()) return placeAtU(readU());
      const act = actAcross(window.innerHeight * READING_LINE);
      const box = sectionAt(act)?.getBoundingClientRect();
      return { act, past: box && box.height > 0 ? -box.top / box.height : 0, layout: 'sections' };
    },

    relayout(place) {
      poses.clear();
      texts.forEach((text) => text.removeAttribute('data-up'));
      if (inFilmLayout()) {
        scrollToU(uAtPlace(place));
        return;
      }
      const box = sectionAt(place.act)?.getBoundingClientRect();
      if (!box) return;
      const line = window.innerHeight * READING_LINE;
      const past = place.layout === 'sections' ? place.past * box.height : 0;
      // the act stays the one across the reading line, whatever its new height
      scrollTo(box.top + window.scrollY + clamp(past, -line, box.height - line - 1));
    },

    size: () => `${root.offsetWidth}x${root.offsetHeight}`,

    holdWords(film) {
      filmHasWords = film;
      if (!film) rollCall?.clear();
      // placed before they are handed over, so they never flash at an old position
      followScroll();
      if (film) root.dataset.words = 'film';
      else if (scriptScrolls()) root.dataset.words = 'scroll';
      else delete root.dataset.words;
    },

    goWithoutFilm(without) {
      isFilmless = without;
      if (without) root.dataset.film = 'none';
      else delete root.dataset.film;
      followScroll();
    },

    markAct() {
      currentAct.set(inFilmLayout() ? actIndexAt(readU()) : actAcross(window.innerHeight * READING_LINE));
    },

    reveal(actId) {
      const act = ACTS.find(({ id }) => id === actId);
      // outside the film layout the words are in the flow, and the browser scrolls to them
      if (!act || !inFilmLayout()) return null;
      const byScroll = captionAt(act, readU(), isFilmless).opacity;
      const shown = filmHasWords ? poses.get(act.id)?.opacity : byScroll;
      if (shown === 1) return null;
      // at once: a smooth scroll would leave the focus unseen on its way through other acts
      if (byScroll !== 1) scrollToU(act.rest);
      return readU();
    },

    dissolveStills() {
      if (inFilmLayout() && !scriptScrolls()) return () => undefined;
      const overWords = (id: ActId) => (id === 'this-site' ? ARCHIVE_ARRIVES_AT : STILL_ARRIVES_AT);
      arrivesAt = inFilmLayout() ? () => STILL_ARRIVES_AT_ACT : overWords;
      markStills();
      root.dataset.stills = 'scripted';
      return () => {
        arrivesAt = null;
        delete root.dataset.stills;
        stills.forEach((still) => still.removeAttribute('data-shown'));
      };
    },

    followPointing: (light) => rollCall?.follow(light) ?? (() => undefined),

    dispose: () => rollCall?.dispose(),
  };
}
