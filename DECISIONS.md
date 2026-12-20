# DECISIONS

One line each: decision — reason.

## Process
- CLAUDE.md §10 "ask before adding deps" is overridden by the overnight prompt; every extra dependency is logged here instead — owner is asleep.
- Concept explanations go in `LEARNING.md` rather than code comments — CLAUDE.md §10 says not to put teaching in code comments.

## Environment
- Python via `uv` with `python3.12` — system python3 is 3.10; uv is fast and installed.
- `PYTHONPATH` is unset in dev.sh/Makefile/CI commands — the machine's profile puts ROS python3.10 packages on it, which breaks pytest plugin loading.
- Python deps installed with `uv pip install -r pyproject.toml --extra dev` (no package build) — repo has several top-level packages; not worth packaging.

## Data model
- `file_versions` stores a full row per file per snapshot (3.1M rows at 100k) — simplest to query and explain; 5 s to generate, 186 MB on disk, acceptable for a local demo.
- Status stored as an integer code (0 clean, 1 modified, 2 added, 3 deleted, 4 encrypted) — same codes as the tree payload's Uint8 status array, so no mapping layer.
- `modified_by` stores a `users.id` foreign key — smaller rows; the API maps ids to names.
- A file keeps its id when it is encrypted; the `.locked` suffix is added to the displayed path by the API when status is ENCRYPTED — keeps the tree structure static so it is fetched once per session.
- "Encrypted" is a persistent state (status 4 in every later snapshot); modified/added/deleted describe the change since the previous snapshot.
- Day 1 is a baseline (all files clean, no changes) — gives the calm first screen of the demo.
- Infection order: BFS over the folder graph from patient zero's folder inside /finance, then department by department (shared, hr, sales, engineering, marketing, legal, it) — reads as folder-by-folder creep instead of every department lighting up at once; `spread_cap` 0.9 leaves /it untouched, so the case summary has a real "N of 8 departments" verdict.
- Spread curve: logistic `spread_cap / (1 + e^(-rate·(k − midpoint)))`, rescaled so day 0 is ~1% — small first day, most of the tree within 4–6 days.
- After the attack starts, legitimate edits and new files only happen in folders with no encrypted files — users cannot work in encrypted folders; makes restore trade-offs real.
- DB determinism test hashes table contents in a fixed order rather than file bytes — SQLite page layout is not part of the contract.
- Users: 25 humans + 3 service accounts (`svc-backup`, `svc-ci`, `svc-scanner`); the compromised account is phished finance user `dana.k`.
- Dataset dates: day 1 = 2026-11-12, snapshots at 23:00 UTC; attack day 19 = 2026-11-30.

## API
- GraphQL `FileNode` has `nodeId: Int!` but no `id` — the same file differs per snapshot, so Apollo stores it embedded instead of normalising it under a misleading id.
- Added `caseSummary(snapshotId)` and `datasetInfo` queries — the case-summary numbers and verdict are computed server-side next to the other forensics.
- `TreeBlob` also carries `modifiedAt` (Uint32) and `modifiedBy` (Uint8 user index) — the hover tooltip needs them and a per-hover request would be slower and chattier; adds ~0.5 MB raw.
- Entropy quantised as Uint8 ×32 and clamped to 255 (max 7.97) — 4× smaller than Float32; the UI only needs ~0.03 bit precision.
- Diff cursors are opaque base64 `offset:N` strings over the path-ordered result — simple and stable because the dataset is immutable.
- Patient-zero process is looked up in `file_events` (an EDR-style log the generator writes) rather than `attack_meta` — detection must come from the data.
- GZip compresslevel 5 instead of Starlette's default 9 — warm tree latency 127 → 79 ms for ~1% larger payload.
- Snapshot state loaded lazily per snapshot and pre-warmed on a background thread at startup — first patient-zero query needs every snapshot.
- `/ready` endpoint returns 503 until the cache warm-up finishes; dev.sh and Playwright wait on it — a request racing the warm-up thread took 9.5 s to first frame at 100k, 0.76 s once warm.
- Warm-up order: structure → day 1 blob → forensics → remaining snapshots — what the first screen needs is ready first.

## Web
- Dependencies beyond CLAUDE.md §5 (prompt allows them): `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono` (self-hosted fonts, no network); `@graphql-codegen/*` (typed documents); `eslint-plugin-jsx-a11y`, `eslint-plugin-react-refresh`, `typescript-eslint`, `prettier` (tooling); `@testing-library/user-event` (keyboard tests).
- Squarified layout written by hand over typed arrays instead of d3-hierarchy — d3 builds one JS object per node (100k objects); the typed-array version lays out 100k nodes in ~4 ms in the worker and keeps the arrays transferable.
- Children are sorted once by day-1 size and that order is kept for every snapshot — tiles do not jump around while scrubbing, so the eye tracks the spread.
- Main-thread Canvas 2D, not OffscreenCanvas — the worker does decoding and layout (the expensive parts); drawing 14k rects takes ~8 ms; OffscreenCanvas would complicate hit-testing and tooltips for little gain.
- Three stacked canvases (main / fade / fx) — cross-fade and pulse animations never force a full treemap redraw.
- Leaf level-of-detail threshold 2 px (measured A/B against 1.5 px at 100k: 19.1k → 14.0k rects, draw p50 18.9 → 8.2 ms); smaller leaves fold into their folder's aggregate colour, so infection is still visible.
- `fillRect` per rect, grouped by colour, instead of one `Path2D` per colour — measured 2–3× faster in Chromium (60k rects: 30 ms vs 88 ms).
- Uniform 64×64 hit grid instead of a quadtree — treemap rectangles are evenly spread; simpler, and p95 hit-test is 0.1 ms.
- No react-router — two routes (`/`, `/lab`) handled by a pathname check and `React.lazy`; one fewer dependency to explain.
- Treemap controller lives outside React state (a class owned by context, created with `useState(() => …)`); it starts its worker lazily and `dispose()` resets it so React StrictMode's mount → unmount → mount works.
- Generated GraphQL types are committed (`src/graphql/generated`) — `npm run typecheck` works without a running API. Run `npm run codegen` after Prettier touches documents.
- Panel tests use `MockedProvider` with the real `createCache()` and `__typename` in mocks — tests exercise the production type policies; `addTypename={false}` is deprecated.
- Perf numbers recorded from the production build (`vite preview`) in headless Chromium — dev mode adds React dev-only overhead that users never see.
- E2E visual tests use `?motion=off` and a 2% pixel tolerance — font antialiasing differs slightly between runs.

## Performance lab (/lab)
- Layout service is a plain factory (`layoutApi.ts`); the worker only exposes it — the lab serves the *same* code on the main thread over a `MessageChannel` with Comlink, so main-thread vs worker is a like-for-like comparison.
- SVG baseline renders one React `<rect>` per visible file with no level of detail — it is the naive version a first attempt would write; capped at 5 snapshots per run because each takes ~0.6 s at 100k.
- Lab runs turn snapshot prefetching off (`<TreemapView prefetch={false}>`) — otherwise idle-time prefetch would hide the decode cost being compared.
- Lab benchmark also runs with Chrome DevTools CPU throttling (`PZ_CPU_THROTTLE=4`) — on a fast desktop the worker barely changes the numbers; on a 4× slower CPU it removes the long tasks and halves per-snapshot latency.

## Stretch features
- Blast radius is a radial heat-ring (rings = days since first encryption, sectors = departments, shade = folders newly infected), not a force graph — ~2,400 infected folders as force-directed nodes would be a hairball; per-day, per-department aggregation answers "how did it spread?" at a glance.
- Blast radius reuses the patient-zero and case-summary queries already in the Apollo cache — no new API field; departments come from the case summary, so untouched ones (/it, /legal) still get a sector.
- Blast radius is an overlay on the treemap stage (the canvas stays mounted underneath), so switching views keeps zoom, the layout cache and the worker; a visually hidden table carries the same numbers for screen readers.
- `MainScreen` composes the overlay (`<TreemapView overlay={<BlastRadius />}>`) — features don't import each other.
- Static demo mode exports only the diff pairs the demo uses (each day vs the last clean day and vs the previous day, every filter, first page) — every pair × filter × page would be over 100 MB. Other requests fail with a visible error.
- `VITE_STATIC=1` is set in the npm script rather than in a Vite env file — `.gitignore` excludes env files (they hold secrets), so a committed one would silently go missing.
- The export script loads the app's own documents through Vite (`ssrLoadModule`) and adds `__typename` with Apollo's `addTypenameToDocument`, so exported responses match the app's requests exactly; `staticFileName` lives in a dependency-free module shared by the link and the script.
- A failed "load more" in the diff list is stored with the query it belongs to and derived per render, instead of being reset in an effect.
- **Cut: "Ask Patient Zero" (natural language → GraphQL).** `ANTHROPIC_API_KEY` is not set in the build environment, and the brief allows the feature only when the key is present.
- Doc pointers (`` `path:line` `symbol` ``) are verified by `npm run check-docs` in CI; `--fix` moves a pointer only when its symbol occurs exactly once in the file.

## Accessibility — WCAG 2.1 contrast (generated by `npm run contrast`, checked in CI)
| Pair | Use | Light | Dark | Minimum |
|---|---|---|---|---|
| `--ink` on `--paper` | body text | 15.17 | 15.32 | 4.5:1 |
| `--ink-2` on `--paper` | secondary text | 8.46 | 9.48 | 4.5:1 |
| `--ink-3` on `--paper` | tertiary labels | 5.29 | 5.99 | 4.5:1 |
| `--ink` on `--paper-raised` | text on panels | 15.98 | 14.24 | 4.5:1 |
| `--ink-2` on `--paper-sunk` | secondary text on sunk areas | 7.60 | 9.90 | 4.5:1 |
| `--infection-ink` on `--paper` | vermilion text (counts, verdict) | 5.77 | 7.32 | 4.5:1 |
| `--on-infection` on `--infection` | text on vermilion tags | 4.83 | 5.95 | 4.5:1 |
| `--ok-ink` on `--paper` | "ok" counts | 6.76 | 9.42 | 4.5:1 |
| `--paper` on `--ink` | primary button text | 15.17 | 15.32 | 4.5:1 |
| `--tm-label` on `--tm-header` | treemap folder labels | 11.11 | 11.16 | 4.5:1 |
| `--infection-ink` on `--tm-header` | treemap encrypted counts (canvas text) | 5.27 | 6.45 | 4.5:1 |
| `--stamp` on `--paper` | LAST CLEAN stamp | 5.77 | 6.62 | 3:1 |
| `--focus` on `--paper` | focus ring (non-text) | 15.17 | 6.62 | 3:1 |
| `--tm-encrypted` on `--tm-header` | encrypted tile vs folder frame (non-text) | 4.00 | 4.93 | 3:1 |
- Text pairs need 4.5:1 (AA); the stamp is large display text and the focus ring and encrypted tiles are non-text graphics, so they need 3:1.
- `--infection` (#D7261E) is never used for small text: on paper it is only 4.37:1. Small vermilion text uses `--infection-ink` (#B51F18).
- The check found one real failure: the canvas drew encrypted counts in folder headers in `--tm-encrypted` (4.00:1 on `--tm-header`). Counts now use `--infection-ink` (5.27:1); the square swatch stays bright vermilion.
