import { useEffect, type RefObject } from 'react';
import type { FilmFacts } from './film/facts';
import { FILM_LAYOUT_QUERY, allowsFilm, readFilmSignals } from './filmGate';
import { createFilmPage } from './filmPage';
import type { Place } from './filmPath';
import { startFilm, type FilmRun } from './filmRun';
import { restoreMotionPaused } from './landingMotion';

/** Wires the landing around the stage: scroll, focus, the stills' dissolve and the film. */
export function useFilm(stage: RefObject<HTMLElement | null>, facts: FilmFacts): void {
  useEffect(() => {
    const el = stage.current;
    const root = el?.closest<HTMLElement>('[data-landing]');
    if (!el || !root) return;
    const page = createFilmPage(root, el);
    const layout = window.matchMedia(FILM_LAYOUT_QUERY);
    let run: FilmRun | null = null;
    let refused = false;
    let undoStills: (() => void) | undefined;
    let measuring = 0;
    let revealing = 0;
    let size = page.size();
    let place = page.readPlace();
    let printedAt: Place | null = null;
    restoreMotionPaused();

    /** Notes where the reader is; after a change of layout puts them back there, and says so. */
    const keepPlace = (): boolean => {
      const now = page.size();
      const changed = now !== size;
      if (changed) page.relayout(place);
      size = now;
      place = page.readPlace();
      return changed;
    };
    const follow = () => {
      const moved = keepPlace();
      page.markAct();
      page.followScroll();
      // the camera is sent, not eased, to where it already was
      if (moved) run?.jump(page.readU());
      else run?.setTarget(page.readU());
    };
    const arrange = () => {
      run?.stop();
      run = null;
      undoStills?.();
      keepPlace();
      undoStills = page.dissolveStills();
      page.holdWords(false);
      const mayCome = !refused && allowsFilm(readFilmSignals());
      page.goWithoutFilm(layout.matches && !mayCome);
      page.markAct();
      if (!mayCome) return;
      const next = startFilm(page, facts, () => {
        refused = true;
        // a film that was replaced says nothing about the one that replaced it
        if (run !== next) return;
        run = null;
        page.goWithoutFilm(true);
      });
      run = next;
    };
    const onScroll = () => {
      if (measuring) return;
      measuring = requestAnimationFrame(() => {
        measuring = 0;
        follow();
      });
    };
    // a resized window, a turned phone, larger type: before the new layout is painted
    const relayout = new ResizeObserver(() => {
      if (page.size() !== size) follow();
    });
    // On paper the page is a few sheets long. The browser cuts the scroll to that, and leaves it there.
    const onBeforePrint = () => {
      printedAt = page.readPlace();
    };
    const onAfterPrint = () => {
      if (!printedAt) return;
      place = printedAt;
      printedAt = null;
      // no size the page can have, so the reader is put back as after any change of layout
      size = '';
      follow();
    };
    // words that have faded are still in the tab order: focus brings their act back
    const onFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
      const actId = target.closest<HTMLElement>('[data-act]')?.dataset.act;
      if (!actId) return;
      cancelAnimationFrame(revealing);
      // after the browser's own scroll into view
      revealing = requestAnimationFrame(() => {
        const u = page.reveal(actId);
        if (u !== null) run?.jump(u);
      });
    };

    arrange();
    relayout.observe(root);
    layout.addEventListener('change', arrange);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    root.addEventListener('focusin', onFocus);
    return () => {
      relayout.disconnect();
      layout.removeEventListener('change', arrange);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      root.removeEventListener('focusin', onFocus);
      cancelAnimationFrame(measuring);
      cancelAnimationFrame(revealing);
      undoStills?.();
      run?.stop();
      page.dispose();
    };
  }, [stage, facts]);
}
