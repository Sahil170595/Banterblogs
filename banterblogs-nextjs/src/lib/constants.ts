/**
 * Application constants and URLs
 */

export const GITHUB_URLS = {
  // Identity / nav GitHub links should point at the profile README, not this repo
  PROFILE: 'https://github.com/Sahil170595',
  BANTERBLOGS: 'https://github.com/Sahil170595/Banterblogs',
  CHIMERAFORGE: 'https://github.com/Sahil170595/Chimeraforge',
  // Public repo URLs (visibility verified 2026-07-10 via the GitHub API).
  // Banterpacks, Banterhearts, and Chimera Multi-Agent are PRIVATE — surfaces
  // must link their on-site pages instead of promising a repo.
  JARVIS_CONSOLE: 'https://github.com/Sahil170595/JARVIS-Console',
  ECHO: 'https://github.com/Sahil170595/Echo',
  CHIMERADROID: 'https://github.com/Sahil170595/Chimeradroid',
  PROJECT_WYVERN: 'https://github.com/Sahil170595/ProjectWyvern',
} as const;

export const PYPI_URL = 'https://pypi.org/project/chimeraforge/' as const;

export const SITE_URLS = {
  HOME: '/',
  EPISODES: '/episodes',
  ABOUT: '/about',
  TAGS: '/tags',
} as const;

export const EXTERNAL_LINKS = {
  TWITTER: 'https://twitter.com/sahilkadadekar',
  LINKEDIN: 'https://linkedin.com/in/sahilkadadekar',
} as const;

/**
 * Research-program headline counts — single source of truth.
 * Bump these when Banterhearts BANTERHEARTS_MEASUREMENT_COUNT.md changes;
 * every public surface (the landing, /about, /papers, /platform, /reports,
 * /reports/compendium, /work, rss.xml) imports
 * these constants instead of carrying its own literal copy.
 */
const MEASUREMENT_COUNT = 1_463_000;
const MILLION = 1_000_000;
// two decimals of a million, cut and never rounded up: with its "+" the short form is a floor too
const MILLION_STEPS = 100;

export const MEASUREMENTS = {
  /** The number itself, rounded down to a thousand; everything else here is a way of writing it. */
  COUNT: MEASUREMENT_COUNT,
  /** Long-form display, e.g. metadata descriptions and prose. Mirrors Banterhearts canonical exactly. */
  DISPLAY: `${MEASUREMENT_COUNT.toLocaleString('en-US')}+`,
  /** Short-form display for stat tiles and pills. */
  SHORT: `${(Math.floor((MEASUREMENT_COUNT / MILLION) * MILLION_STEPS) / MILLION_STEPS).toFixed(2)}M+`,
} as const;

export const REPORTS = {
  /**
   * Headline technical-report count. Ground-truthed from /reports.json manifest on 2026-06-24
   * after the Banterhearts Phase 8/9 sync + TR164 V4/V5.
   *
   * 55 = 52 TR-numbered reports + 3 Phase 0 pre-TR baselines:
   *   - 52 TR: TR108-TR148 (41) + TR117_multi_agent + TR138_Study_D_Addendum + TR149 + TR152 + TR163 + TR164 + TR164_V3 + TR164_V4 + TR164_V5 + TR165 + TR167
   *   - 3 Phase 0: gemma3 + ollama-benchmark-report + performance-deep-dive (Sep-Oct 2025)
   *
   * History: a prior pass undercounted to 45 by filtering only `Technical_Report_*.md` and
   * missing the 2 reports that lived in PublishReady/docs/ (since moved to /reports/).
   * /reports.json `counts.technical_reports` + `counts.phase0` should sum to this number.
   */
  COUNT: 55,
  DISPLAY: '55',
} as const;

export const SITE_CONFIG = {
  NAME: 'Chimeraforge',
  DESCRIPTION: `Personal AI platform running on your hardware — local inference, constitutional AI governance, and ${MEASUREMENTS.SHORT} research measurements.`,
  AUTHOR: 'Sahil Kadadekar',
  TWITTER_HANDLE: '@sahilkadadekar',
} as const;
