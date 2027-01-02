'use client';

import { useRef } from 'react';
import type { FilmFacts } from './film/facts';
import { PlateLink } from './PlateLink';
import { useFilm } from './useFilm';

export interface FilmStageProps {
  facts: FilmFacts;
  /** where each of `facts.reports` is read */
  addresses: readonly string[];
}

/**
 * The screen the film is drawn on, pinned between the stills and the words, and the link that lies over its archive.
 * Empty until there is a film.
 */
export function FilmStage({ facts, addresses }: FilmStageProps) {
  const stage = useRef<HTMLDivElement>(null);
  useFilm(stage, facts);
  return (
    <>
      <div ref={stage} className="landing-stage" aria-hidden="true" />
      <PlateLink reports={facts.reports} addresses={addresses} />
    </>
  );
}
