import { MEASUREMENTS } from '@/lib/constants';
import { REPORT_CATALOG } from '@/lib/reports/catalog';
import { classifyReportSlug, reportSortRank } from '@/lib/reports/phases';
import type { FilmFacts, ReportFact } from './film/facts';

// What the film draws of the site's data. Read on the server, from the catalog
// /reports.json is built from, and handed to the film as a prop.

/** "TR164 V3: The title" */
const NUMBERED_TITLE = /^TR(\d+(?: V\d+)?):?\s+(.+)$/;
/** the pilot phase had no numbers */
const UNNUMBERED = '0';

const plateOf = (title: string): ReportFact => {
  const [, number = UNNUMBERED, rest = title] = NUMBERED_TITLE.exec(title) ?? [];
  return { number, title: rest };
};

/** The technical reports, without the papers that sum them up, in the order they are read. */
const reportSlugs = (): string[] =>
  Object.keys(REPORT_CATALOG)
    .filter((slug) => classifyReportSlug(slug).startsWith('phase'))
    .sort((a, b) => reportSortRank(a) - reportSortRank(b) || a.localeCompare(b));

export function filmFacts(): FilmFacts {
  const reports = reportSlugs().map((slug) => plateOf(REPORT_CATALOG[slug].title));
  return { reports, measurements: MEASUREMENTS.COUNT };
}

/** Where each of `filmFacts().reports` is read, in the same order. The film has no use for it: it knows a plate by its place. */
export const reportAddresses = (): string[] => reportSlugs().map((slug) => `/reports/${slug}`);
