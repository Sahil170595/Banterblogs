# Route and visual checks (Playwright)

`routes.spec.ts` visits every route the site redesign touches, plus a missing page, at 1440×900 (`desktop`) and 390×844 (`phone`, touch), against a production build. For each one it checks:

- the page is exactly as wide as the viewport (`scrollWidth === innerWidth`);
- the console shows no errors and nothing throws (the `/_vercel/*` analytics scripts 404 everywhere except Vercel, so those are ignored, as is the missing page's own 404);
- the page has an `h1`;
- the fold matches its screenshot baseline, with reduced motion, animations disabled, the canvas masked and 1% of pixels allowed to differ. This check only runs when `VISUAL_SCREENSHOTS=on`.

Those routes, plus `/banterpacks`, `/chimera` and the five `/show/*` scenes, also load once at 320×640 on the `phone` project and must not scroll sideways (WCAG 1.4.10 reflow) or log errors. That check has no screenshot.

`landingContrast.spec.ts` measures every line of the landing's twelve acts, and the header over them, against the rendered pixels of the stills under the text, at twenty screen shapes from 320×568 to 1440×900, among them a laptop at 150% zoom, a desktop without motion, a phone at 150% and 200% text and a tablet at 150%: 95% of those pixels must give the line its WCAG AA ratio (4.5:1, or 3:1 for large text). In the film layout, where the words stand still, that is at both ends of their window and at rest; elsewhere it is every quarter of a screen while they scroll over the picture, and a line that was never whole in view fails. The rail is measured closed (its ticks, 3:1 against the dark rim each has of its own) and open, and so are the names that lie on the roll call's upright still where their type fits on it, under the header's shade where it reaches them. The film's own frames are not measured here: CI has no GPU.

`landingScroll.spec.ts` checks the landing's two layouts: a screen per act under reduced motion and touch, and on desktop acts as long as the film takes for them (`src/components/landing/pace.ts` turns its position into screens of scroll and back, for the page and for these tests), with no layout shift, one act's words and, on a phone, one act's clip at a time, every link the keyboard comes to in view with its words up, rail jumps landing on the right act, in a low laptop window, on an upright monitor and with neither scripts nor scroll timelines too, the words of both long flights up with their stills where no film comes, the roll call's names apart and whole on the narrowest phones and in larger type, a name on the upright still taking a tap only while it can be seen, and the reader's place kept through a reload, a resize and a turned phone. `landingLookUp.spec.ts` looks words up on the page and checks that each is found on the right act, whole and in view. `landingArchive.spec.ts` checks that every act stands whole under the header, in the smallest windows of the film layout and in larger type, that the last one's links stay apart and large enough to touch, and that the dark behind them is the same while one is followed. `landingFilm.spec.ts` checks the page with a film running over it, for which `fakeFilm.ts` swaps the engine's chunk for a plain 2D canvas: the names on their machines, the words over the picture, and nothing moving as the film comes, hands back or fails. `landingPointing.spec.ts` uses the same stand-in to check what can be pressed there: a name or its machine opens its own link and no other, a row whose name has left it opens nothing, a plate opens its own report, with the film flying at it on the way, and all of it goes with the graphics context and comes back with it. `landingBack.spec.ts` goes Back to a landing that the browser put away in the middle of such a flight; only the full Chromium keeps pages that way, not the headless shell, so that spec asks for it by its channel. `landingReader.spec.ts` opens the page as its reader may have set it up: with the browser's text at twice its size, in forced colours, light and dark, and on paper. All of them run on every build, like the route checks, and none needs a GPU.

The suite is not part of `npm run verify` or vitest (it needs a server and a browser), and it sits outside the app's `tsconfig.json`, so `next build` never type-checks it; `e2e/tsconfig.json` does, in CI. CI runs it in the `visual` job of `.github/workflows/ci.yml`, inside `mcr.microsoft.com/playwright:v1.65.1-noble`, next to the `build` job. The image tag and the exact `@playwright/test` version in `package.json` move together.

## Run it locally

```bash
npm run build
npx playwright install chromium   # once per Playwright version
npm run test:e2e                  # starts `next start` on :3100 itself
```

Use `E2E_PORT=<port>` for another port, or `E2E_BASE_URL=<url>` to test a server that is already running. Locally the screenshot check stays off: baselines are Linux renders from the CI image, and the snapshot names carry the platform, so a Windows or macOS render is never compared with them.

## Screenshot baselines

Baselines must be rendered by the same container image that compares them, so they are generated in CI:

1. Run the workflow by hand with `update_snapshots` set, from the repository root. GitHub dispatches a workflow only once `main` has the `workflow_dispatch` trigger; the ref can be any branch.

   ```bash
   gh workflow run ci.yml --ref <branch> -f update_snapshots=true
   gh run list --workflow ci.yml --event workflow_dispatch --limit 1   # note the run id
   gh run watch <run-id>
   ```

2. Replace this folder's `__snapshots__` with the `visual-snapshots` artifact:

   ```bash
   rm -rf banterblogs-nextjs/e2e/__snapshots__
   gh run download <run-id> -n visual-snapshots -D banterblogs-nextjs/e2e/__snapshots__
   ```

3. Commit `e2e/__snapshots__/`. The first time, also set `VISUAL_SCREENSHOTS: "on"` in the `visual` job's `env` in `ci.yml`, in the same commit.

Regenerate the same way whenever a page changes on purpose, and review the new images before committing them.
