<div align="center">

# Chimeraforge

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-blue?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

[Live Site](https://chimeraforge.vercel.app) | [Issues](https://github.com/Sahil170595/Banterblogs/issues)

</div>

---

## Overview

This is the Next.js application that powers [chimeraforge.vercel.app](https://chimeraforge.vercel.app). It serves as the development log and research archive for the Chimera ecosystem — a constitutional AI enforcement architecture spanning 9 repositories across Python, Rust, TypeScript, C#, and JavaScript.

The site publishes three types of content:

- **Episodes** — narrative write-ups generated from git commits. Each episode is a roundtable discussion between four AI personas (Banterpacks, Claude, ChatGPT, Gemini) covering what changed and why. 268 episodes across Banterpacks (194) and Chimera Engine (74). The per-commit episode stream is now archived — the final episode in each line is a full retrospective; ongoing work is documented through the research reports.
- **Research reports** — technical benchmarks on LLM performance, quantization, inference optimization, constitutional AI, and safety evaluation. Current counts: https://chimeraforge.vercel.app/reports.json
- **Papers** — independent research write-ups. One paper presented at the ICML 2026 Workshop on Hypothesis Testing, a second workshop paper, two public arXiv preprints, and more in preparation. Current roster: https://chimeraforge.vercel.app/papers

Headline counts (episodes / reports / measurements) are single-sourced from `src/lib/constants.ts` — update there, not in this README.

---

## Architecture

### Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19 Server Components, static generation with on-demand revalidation |
| Language | TypeScript 6.0 (strict mode) |
| Styling | Tailwind CSS 3.4, Framer Motion 14, Radix UI primitives |
| Markdown | remark, rehype, highlight.js |
| Search | Fuse.js |
| Fonts | Manrope (titles and copy), JetBrains Mono (labels and code) |
| Testing | Vitest + Testing Library |
| Analytics | Vercel Analytics + Speed Insights |
| Hosting | Vercel |

### Design System

The site uses a custom dark theme called "Obsidian & Ember" — defined through CSS variables in `globals.css`. Key characteristics:

- High-contrast near-black palette with a single hot-copper ember accent (the cyan accent was dropped — "torch in a cave")
- Backdrop blur on panels and cards
- Framer Motion transitions throughout

### Report Pipeline

Reports flow through a multi-stage pipeline:

1. **Discovery** (`lib/reports/locator.ts`) — scans `PublishReady/reports/` for markdown files and directory-based reports with `meta.json` metadata.
2. **Rendering** (`app/reports/[id]/page.tsx`) — renders markdown with syntax highlighting, once, at build time.

Reports can be standalone markdown files or directories containing `meta.json`, a markdown body, and optional chart data.

---

## Pages

| Route | Description |
|---|---|
| `/` | Landing page: twelve scrolled acts (an opening, one for each of the nine repositories, the Chimera core, and the gateway that joins them), drawn live with three.js where the device can carry it, on rendered stills and short clips elsewhere ([how the film works](src/components/landing/film/README.md)) |
| `/episodes` | Archived episode index — searchable and filterable (detail pages are noindex) |
| `/episodes/[slug]` | Individual archived episode with reading progress, social sharing |
| `/banterpacks` | Banterpacks-only episode timeline (production monorepo) |
| `/chimera` | Chimera Engine episode timeline (constitutional AI debate engine) |
| `/reports` | Research report archive |
| `/reports/[id]` | Individual report with prev/next navigation |
| `/reports/compendium` | Full research compendium reader |
| `/reports.json` | Machine-readable manifest of every report (build-time generated) |
| `/papers` | Independent research papers — workshop papers, public preprints, papers in preparation |
| `/work` | CV-style page — experience, education, skills, open-source |
| `/tools` | Both shipped PyPI CLIs — chimeraforge and quantfit |
| `/tools/[slug]` | Individual tool page — install, commands, evidence, limits |
| `/projects` | Interactive builds, each running live on its own page, filed in collections |
| `/show` | Interactive scenes from the Chimera ecosystem (BFT, ZK, cognitive agents, provenance, streaming ladder) |
| `/show/[slug]` | Individual interactive scene |
| `/platform` | Overview of the nine Chimera ecosystem repositories |
| `/about` | Project background and character introductions |
| `/tags` | Browse episodes by tag |
| `/roadmap` · `/benchmarks` · `/technology` | Legacy routes — permanent redirects to `/platform`, `/reports`, and `/platform` (no route directories) |
| `/sitemap.xml` | XML sitemap with XSLT stylesheet |
| `/rss.xml` | RSS feed with XSLT stylesheet |
| `/api/webhook` | Revalidation endpoint, authenticated by a bearer token |

---

## Development

### Prerequisites

- Node.js 20.9+ (22.18+ for the three render scripts below)
- npm

### Setup

```bash
git clone https://github.com/Sahil170595/Banterblogs.git
cd Banterblogs/banterblogs-nextjs
npm install
cp env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000).

### Environment Variables

| Variable | Purpose |
|---|---|
| `WEBHOOK_SECRET_TOKEN` | Authenticates the `/api/webhook` revalidation endpoint |
| `REPORTS_ENABLED` | The research hub is on unless this is `false` |
| `GITHUB_TOKEN` | Optional, for GitHub API integration |

### Commands

| Command | Description |
|---|---|
| `npm run dev` | Start development server |
| `npm run build` | Production build (also validates all markdown and report data) |
| `npm run lint` | ESLint check |
| `node scripts/render-landing-stills.mjs` | Render the landing's stills again from its film, after the film's look changes (needs a GPU) |
| `node scripts/render-landing-clips.mjs` | Render the short loops touch devices play over those stills, after the stills (needs a GPU and ffmpeg) |
| `node scripts/render-share-card.mjs` | Draw the card a shared link shows again, after its counts change (needs a production build running) |
| `npm run test` | Run Vitest test suites |

---

## Adding Content

### New Episode

Create a markdown file in `posts/banterpacks/` named `episode-XXX.md`:

```markdown
---
title: "Episode 100: Title Here"
subtitle: "Brief description"
date: "2025-11-25"
tags: ["ai", "architecture"]
---

**Banterpacks:** Opening line.
**Claude:** Response.
```

### New Report

Create a directory in `PublishReady/reports/your-report/`:

```
your-report/
  meta.json          # { "title": "...", "description": "...", "tags": [...] }
  SUMMARY.md         # Report content in markdown
  charts/            # Optional JSON data for interactive charts
```

Generic filenames (`README.md`, `SUMMARY.md`, `index.md`) are disambiguated by their parent directory. Use unique filenames for specific slugs.

---

## License

MIT. See [LICENSE](../LICENSE).
