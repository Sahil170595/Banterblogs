import type { NextConfig } from "next";

// Conclusive reports were renamed from TR-range slugs (108-116, 117-122, etc.)
// to integer-clean Phase-N slugs (Phase1, Phase2, ...) in commit 0afab79.
// 15 permanent redirects to preserve external links, Google index entries, and
// bookmarks for /reports/technical-report-conclusive-{108-116,117-122,123-133,
// 134-137,138-143}{,-extended-appendices,-whitepaper}.
const CONCLUSIVE_REDIRECTS = [
  ['108-116', 'phase1'],
  ['117-122', 'phase2'],
  ['123-133', 'phase3'],
  ['134-137', 'phase4'],
  ['138-143', 'phase5'],
].flatMap(([oldRange, newPhase]) =>
  ['', '-extended-appendices', '-whitepaper'].map((suffix) => ({
    source: `/reports/technical-report-conclusive-${oldRange}${suffix}`,
    destination: `/reports/technical-report-conclusive-${newPhase}${suffix}`,
    permanent: true,
  }))
);

// /benchmarks, /roadmap, and /technology were `redirect()` page stubs (307 at
// runtime); they are redirects proper now, so the destination is cacheable.
const STUB_ROUTE_REDIRECTS = [
  { source: '/benchmarks', destination: '/reports', permanent: true },
  { source: '/roadmap', destination: '/platform', permanent: true },
  { source: '/technology', destination: '/platform', permanent: true },
];

// The scrollable overview that predates the galactic landing; the projects'
// first home under /work, which Gatebound's README links; the browser agent
// page's first name, which Parallax's README links.
const RETIRED_ROUTE_REDIRECTS = [
  { source: '/home', destination: '/', permanent: true },
  { source: '/work/projects', destination: '/projects', permanent: true },
  { source: '/work/projects/flight-routing', destination: '/projects/reinforcement-learning/flight-routing', permanent: true },
  {
    source: '/projects/agents-and-evaluation/workflow-observatory',
    destination: '/projects/agents-and-evaluation/browser-agent-completion',
    permanent: true,
  },
];

// The project catalog (lib/projects/catalog.ts) and the report locator
// (lib/reports/locator.ts, meta.ts) walk these folders by name, which
// Turbopack cannot trace; their joins are marked turbopackIgnore so a route
// no longer ships the whole project (e2e snapshots, sources, posts), and the
// files they read are declared here for every route that reaches them.
const PROJECT_FILES = ['./src/app/projects/(demos)/*/*/project.json', './src/app/projects/(demos)/*/*/page.tsx'];
const REPORT_FILES = ['./PublishReady/reports/**/*'];
const CATALOG_ROUTES = [
  '/projects',
  '/projects/*',
  '/projects/*/*',
  '/reports',
  '/reports/*',
  '/reports.json',
  '/rss.xml',
  '/search.json',
  '/sitemap.xml',
  // escaped as the docs show: '/tools/*' also matched the /tools index
  '/tools/\\[slug\\]',
  '/work',
  // the public papers' cards draw their evidence reports' figures
  '/papers',
];

// The landing poster and loop files carry a content hash in their names
// (scripts/render-scene-poster.mjs, render-scene-video.mjs), so a new render
// is a new URL and neither ever needs revalidating on a repeat visit.
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const LANDING_ART_DIRS = ['poster', 'video'];

// Unimported CSS, in bytes, worth one extra stylesheet request (Turbopack's
// default is 20000, which kept a 15 KB demo stylesheet merged into the
// reading chunk shared by every report). Above the three faces' own
// @font-face rules (4,998 bytes with the title face), which otherwise split
// from the global sheet into a second render-blocking request on every page.
const CSS_REQUEST_COST_BYTES = 5500;

// Two years, the length the HSTS preload list asks for.
const HSTS_MAX_AGE_S = 63_072_000;
const IN_DEVELOPMENT = process.env.NODE_ENV === 'development';
const ON_VERCEL_PREVIEW = process.env.VERCEL_ENV === 'preview';
// In development, analytics and speed insights load their debug builds from
// here; a deployment serves them from its own origin (/_vercel/).
const VERCEL_DEBUG_SCRIPTS = 'https://va.vercel-scripts.com';
// A preview deployment loads Vercel's comment toolbar from these origins.
const VERCEL_TOOLBAR = 'https://vercel.live';
const VERCEL_TOOLBAR_SOCKET = 'wss://ws-us3.pusher.com';
const VERCEL_TOOLBAR_ASSETS = 'https://assets.vercel.com';

// The pages are static, so scripts cannot carry a per-request nonce: Next's
// inline bootstrap and the pre-paint scripts need 'unsafe-inline'. What the
// policy does hold: no script, frame, form post or connection to another
// origin, no plugins, no <base> rewrite, and no framing of the site.
const CONTENT_SECURITY_POLICY = [
  ["default-src", "'self'"],
  ["script-src", "'self'", "'unsafe-inline'", ...(IN_DEVELOPMENT ? ["'unsafe-eval'", VERCEL_DEBUG_SCRIPTS] : []), ...(ON_VERCEL_PREVIEW ? [VERCEL_TOOLBAR] : [])],
  ["style-src", "'self'", "'unsafe-inline'", ...(ON_VERCEL_PREVIEW ? [VERCEL_TOOLBAR] : [])],
  ["img-src", "'self'", 'data:', 'blob:', ...(ON_VERCEL_PREVIEW ? [VERCEL_TOOLBAR, 'https://vercel.com'] : [])],
  ["font-src", "'self'", ...(ON_VERCEL_PREVIEW ? [VERCEL_TOOLBAR, VERCEL_TOOLBAR_ASSETS] : [])],
  ["media-src", "'self'"],
  ["connect-src", "'self'", ...(IN_DEVELOPMENT ? ['ws:'] : []), ...(ON_VERCEL_PREVIEW ? [VERCEL_TOOLBAR, VERCEL_TOOLBAR_SOCKET] : [])],
  ["worker-src", "'self'", 'blob:'],
  ["frame-src", ...(ON_VERCEL_PREVIEW ? [VERCEL_TOOLBAR] : ["'none'"])],
  ["object-src", "'none'"],
  ["base-uri", "'self'"],
  ["form-action", "'self'"],
  ["frame-ancestors", "'none'"],
]
  .map((directive) => directive.join(' '))
  .join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // for browsers that predate frame-ancestors
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Strict-Transport-Security', value: `max-age=${HSTS_MAX_AGE_S}; includeSubDomains; preload` },
];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: Object.fromEntries(CATALOG_ROUTES.map((route) => [route, [...PROJECT_FILES, ...REPORT_FILES]])),
  experimental: {
    optimizePackageImports: ['lucide-react'],
    // inlineCss stays off (measured in R4): it sends the global sheet twice
    // per HTML response (<style> and the RSC payload, about +57 KB gzip on
    // every page, uncached), slowed a warm navigation (88 -> 109 ms), and
    // scored no better in local Lighthouse mobile (medians 84/92/91/90 against
    // 92/93/92/91 on /papers, /platform, /episodes and TR138).
    // The default CSS chunking merged a project demo's stylesheet into the
    // reading chunk every report page loads; graph chunking prices that
    // trade, and this cost splits a demo's own CSS out once it outweighs a
    // request, so a page downloads only the CSS it imports.
    cssChunking: { type: 'graph', requestCost: CSS_REQUEST_COST_BYTES },
  },
  async redirects() {
    return [...CONCLUSIVE_REDIRECTS, ...STUB_ROUTE_REDIRECTS, ...RETIRED_ROUTE_REDIRECTS];
  },
  async headers() {
    return [
      { source: '/(.*)', headers: SECURITY_HEADERS },
      ...LANDING_ART_DIRS.map((dir) => ({
        source: `/landing/${dir}/:file`,
        headers: [{ key: 'Cache-Control', value: IMMUTABLE_CACHE }],
      })),
    ];
  },
};

export default nextConfig;
