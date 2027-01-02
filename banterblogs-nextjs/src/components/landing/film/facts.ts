// What the site knows and the film shows. The page takes these from the report
// catalog and from the site's constants and passes them in, so no number is
// ever typed into the picture.

export interface ReportFact {
  /** as it is cut into the plate: "164 V3"; "0" for the pilot phase */
  number: string;
  title: string;
}

export interface FilmFacts {
  /** every published report, in the order of the plates */
  reports: readonly ReportFact[];
  /** measurements across the research program */
  measurements: number;
}

/** The two numbers that shape geometry, small enough for every worker job. */
export interface FilmCounts {
  reports: number;
  measurements: number;
}

export const countsOf = (facts: FilmFacts): FilmCounts => ({
  reports: facts.reports.length,
  measurements: facts.measurements,
});
