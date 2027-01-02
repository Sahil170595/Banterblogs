'use client';

import { useSyncExternalStore, type MouseEvent } from 'react';
import { IntentLink } from '@/components/ui/IntentLink';
import type { ReportFact } from './film/facts';
import { plateLayout } from './film/layouts';
import { followedPlate, pickedPlate } from './filmPlates';

const MIDDLE_BUTTON = 1;
/** the pilot phase had no numbers */
const nameOf = (number: string) => (number === '0' ? 'Phase 0' : `TR${number}`);

/** Someone stands on the nearest row: a label under a plate of the row behind it would be over them. */
const BEHIND_THE_PERSON = 1;
const isOverSomeone = (index: number, reports: number) => plateLayout(reports).plates[index].row === BEHIND_THE_PERSON;

// Pressed with a mouse a link takes the focus, and here that would be focus in
// a place that is hidden from who reads by it. The middle button is left alone:
// it opens the tab.
const keepFocus = (event: MouseEvent) => {
  if (event.button !== MIDDLE_BUTTON) event.preventDefault();
};

export interface PlateLinkProps {
  reports: readonly ReportFact[];
  /** where each of them is read, in the same order */
  addresses: readonly string[];
}

/**
 * One link for all of the archive's plates: filmPlates.ts moves it over the plate that is picked, with that report's
 * name beside it. It is for a pointer only. The same reports are a list in the archive, a link away in the words, so this
 * one is no stop for the keyboard and is not read out.
 */
export function PlateLink({ reports, addresses }: PlateLinkProps) {
  const index = useSyncExternalStore(
    pickedPlate.subscribe,
    () => pickedPlate.value,
    () => null,
  );
  const report = index === null ? undefined : reports[index];
  return (
    <>
      <div
        className="plate-layer plate-link"
        data-plate-link=""
        // the picture stays as it is while the next page comes: the camera flies at the plate
        data-nav-scope=""
        aria-hidden="true"
        onClickCapture={() => followedPlate.set(index)}
        onClick={() => followedPlate.set(null)}
      >
        {index !== null && report && (
          <IntentLink key={index} href={addresses[index]} tabIndex={-1} draggable={false} onMouseDown={keepFocus}>
            <span className="plate-face" />
            <span className="plate-point" />
          </IntentLink>
        )}
      </div>
      {/* apart from its link: that lies under every word of the page, and this is read over their shade */}
      <div className="plate-layer plate-names" data-plate-names="" aria-hidden="true">
        {index !== null && report && (
          <p key={index} className="plate-label" data-plate={index} data-below={isOverSomeone(index, reports.length) ? 'taken' : undefined}>
            <span className="block text-label-12-mono text-primary">{nameOf(report.number)}</span>
            <span className="mt-1 block text-copy-16 text-foreground">{report.title}</span>
          </p>
        )}
      </div>
    </>
  );
}
