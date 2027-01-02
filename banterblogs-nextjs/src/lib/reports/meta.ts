import fs from 'fs';
import path from 'path';
import { summarizeMarkdown } from '@/lib/episodes';
import { REPORT_CATALOG } from './catalog';
import { findReportLocations, normalizeSlug, toHumanTitle } from './locator';

export interface ReportMeta {
  title?: string;
  description?: string;
  tags?: string[];
  source?: string;
  /** yyyy-mm-dd the report reached this site, for a report whose title block states no date */
  published?: string;
}

/**
 * The reports whose title block states no date the page can read, each dated
 * by the day its file was first committed to PublishReady/reports/ (git log
 * --diff-filter=A). The RSS feed dates every report; a stated date wins where
 * there is one. A new report with no stated date needs an entry here.
 */
const REPORT_PUBLISHED: Record<string, string> = {
  'technical-report-152': '2026-05-24',
  'technical-report-163': '2026-06-06',
  'technical-report-164': '2026-06-06',
  'technical-report-164-v3': '2026-06-15',
  'technical-report-164-v4': '2026-06-17',
  'technical-report-164-v5': '2026-06-25',
  'technical-report-165': '2026-06-15',
  'technical-report-167': '2026-06-15',
  'technical-report-conclusive-phase1-extended-appendices': '2026-05-28',
  'technical-report-conclusive-phase2-extended-appendices': '2026-05-28',
  'technical-report-conclusive-phase3-extended-appendices': '2026-05-28',
  'technical-report-conclusive-phase4-extended-appendices': '2026-05-28',
  'technical-report-conclusive-phase5-extended-appendices': '2026-05-28',
  'technical-report-conclusive-phase6': '2026-05-28',
  'technical-report-conclusive-phase6-extended-appendices': '2026-05-28',
};

/**
 * Build-time assertion: every discovered report slug MUST have a REPORT_CATALOG
 * entry. Without this, missing entries silently fall through to `summarizeMarkdown`
 * which renders junk titles like "**Date:**". Call once from a build-time route
 * (e.g. /reports.json) which already enumerates the full slug set.
 *
 * Keep this separate from `readReportMeta` (which retains the soft fallback for
 * resilience) — we want the contract enforced at build, not on every render.
 */
export function assertCatalogComplete(slugs: ReadonlySet<string>): void {
  const missing: string[] = [];
  for (const slug of slugs) {
    if (!(slug in REPORT_CATALOG)) missing.push(slug);
  }
  if (missing.length > 0) {
    const lines = missing.map((s) => `  - '${s}': { title: '...', description: '...' },`).join('\n');
    throw new Error(
      `[catalog.ts] REPORT_CATALOG is missing entries for ${missing.length} discovered report slug(s):\n${lines}\n` +
        `Add them to REPORT_CATALOG so /reports doesn't render scraped junk titles.`,
    );
  }
}

function summarizeFile(filePath: string, fallbackTitle: string) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const summary = summarizeMarkdown(raw, fallbackTitle);
    return {
      title: summary.title ?? fallbackTitle,
      description: summary.description,
    };
  } catch (error) {
    console.error(`[reports/meta] cannot summarize ${filePath}:`, error);
    return { title: fallbackTitle, description: undefined };
  }
}

export function readReportMeta(rawId: string): ReportMeta | null {
  // Normalize first: catalog keys are normalized slugs, but callers can pass raw
  // URL params (e.g. /reports/Technical_Report_134) — a raw lookup misses the
  // catalog and falls through to scraped junk metadata.
  const id = normalizeSlug(rawId);
  // 1. Check static catalog first — always authoritative, and works for synthetic
  // entries (e.g. 'compendium') whose source markdown lives outside PublishReady/reports/
  // and therefore has no findReportLocations() result.
  const catalogEntry = REPORT_CATALOG[id];
  if (catalogEntry) {
    const locations = findReportLocations(id);
    return {
      title: catalogEntry.title,
      description: catalogEntry.description,
      source: locations[0]?.source,
      ...(REPORT_PUBLISHED[id] ? { published: REPORT_PUBLISHED[id] } : {}),
    };
  }

  const locations = findReportLocations(id);
  if (!locations.length) return null;

  // 2. Look for explicit metadata in directory locations.
  for (const location of locations) {
    if (location.kind !== 'directory') continue;
    const metaPath = path.join(location.path, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    try {
      const raw = fs.readFileSync(metaPath, 'utf8');
      const parsed = JSON.parse(raw) as ReportMeta;
      return { ...parsed, source: location.source };
    } catch (error) {
      console.error(`[reports/meta] invalid meta.json at ${metaPath}, continuing:`, error);
    }
  }

  // 3. Fall back to markdown parsing.
  const markdownCandidates = ['SUMMARY.md', 'README.md', 'index.md'];
  let fallback: ReportMeta | null = null;

  for (const location of locations) {
    if (location.kind === 'file') {
      const summary = summarizeFile(location.path, toHumanTitle(location.label));
      const candidate: ReportMeta = {
        title: summary.title,
        description: summary.description,
        source: location.source,
      };
      if (candidate.description) return candidate;
      if (!fallback) fallback = candidate;
      continue;
    }

    for (const candidateName of markdownCandidates) {
      // traced through next.config's REPORT_FILES; a name-built join traces the whole project
      const candidatePath = path.join(/*turbopackIgnore: true*/ location.path, candidateName);
      if (!fs.existsSync(/*turbopackIgnore: true*/ candidatePath)) continue;
      const summary = summarizeFile(candidatePath, toHumanTitle(location.label));
      const candidate: ReportMeta = {
        title: summary.title,
        description: summary.description,
        source: location.source,
      };
      if (candidate.description) return candidate;
      if (!fallback) fallback = candidate;
    }
  }

  if (fallback) return fallback;

  const first = locations[0];
  return {
    title: toHumanTitle(first.label),
    source: first.source,
  };
}

