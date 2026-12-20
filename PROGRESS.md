# PROGRESS

Memory file for the overnight build. Append after every phase.

## Phase 0 — Bootstrap
- Wrote .gitignore, .editorconfig, PLAN.md, DECISIONS.md, PROGRESS.md.
- Next: Python venv + generator.

## Phase 1 — Generator ✅
- `generator/` = catalog (departments, extensions, users), tree (DFS-ordered nodes, contiguous subtrees),
  activity (churn + attack simulation, numpy-vectorised), store (SQLite writer + content fingerprint), simulate (CLI).
- `pytest generator -q`: 18 passed. `ruff check generator`: clean.
- Timing: 100k files → 109,313 nodes, **5.0 s**, DB **186 MB** (3.1M file_versions rows). 25k → 1.2 s / 45 MB. 5k → 0.3 s / 9 MB.
- Attack (seed 42): first encryption day 19 at 04:12:07 by `dana.k` via `invoice_viewer.exe → cryptor.dll`,
  patient zero deep in `/finance/invoices/...`; ~90% of files encrypted by day 30; last clean = day 18.
- Next: API (Phase 2).

## Phase 2 — API ✅
- FastAPI + Strawberry: `api/main.py`, `api/db.py` (numpy columns per snapshot, lru_cache), `api/schema/{types,queries}.py`,
  `api/services/{forensics,tree_blob,format}.py`, `api/export_schema.py` → `web/schema.graphql`, `api/bench.py`.
- Queries: snapshots, snapshot, datasetInfo, anomalies, treeStructure, tree, diff (Relay files connection), patientZero (+spread),
  lastCleanSnapshot, restorePreview (+reasoning, sample), caseSummary.
- Generator now also writes `processes` + `file_events` (EDR-style log), so the API detects the process from data.
- `pytest -q`: 47 passed (generator + api). `ruff check`: clean.
- Budget at 100k (`python -m api.bench`): tree payload **0.96 MB gzipped** (1.60 MB raw) < 3 MB ✓;
  warm tree query **median 79 ms, max 85 ms** over HTTP incl. gzip < 300 ms ✓ (was 127/290 ms with GZip level 9 → set level 5);
  cold 187 ms. treeStructure 7.1 MB raw / 0.77 MB gzipped, sent once.
- Cache warm-up thread at startup loads all 30 snapshots (~3.5 s) so the first patient-zero query is not 1.3 s.
- Next: web scaffold (Phase 3).

## Phases 3–5 — Web scaffold, treemap, timeline, panels (first pass) ✅ builds
- Vite 8 + React 18 + TS 5.9 strict (+noUncheckedIndexedAccess), ESLint 9 strictTypeChecked + react-hooks 7 + jsx-a11y, Prettier.
- Apollo (typePolicies: Snapshot by id, TreeBlob by snapshotId, singletons, relayStylePagination for diff files), codegen client-preset from `web/schema.graphql`.
- Treemap: treeModel (CSR children, DFS-contiguous subtrees), own squarify over typed arrays, Comlink worker (decode + aggregates + layout, transferables),
  TreemapEngine (3 canvases: main / fade / fx; batched fills by (layer, colour) via counting sort; LOD: leaves < 1.5 px skipped and folder shows aggregate colour,
  folders < 5 px drawn as one block; labels; hit grid 64×64; cross-fade via CSS opacity; ripple wipe for replay; zoom tween + subtree re-layout).
- Timeline: one ARIA slider over chart + strip, sqrt-scaled anomaly bars + entropy line, LAST CLEAN stamp (SVG turbulence filter), wobbly stain, playback 700 ms.
- Panels: case summary, patient zero (+ locate/pulse, replay with speed, chain of infection, hand-drawn annotation), restore, diff (react-window + cursor pagination).
- `npm run typecheck` ✅, `npm run lint` ✅ (after fixing Prettier breaking codegen's string-matched documents → always run codegen after formatting).
- Screenshots load with no console errors in both themes.

### Design critique — round 1 (screenshots 1440×900)
- day1: (1) treemap dominated by marketing video/IT backups, finance (patient zero) tiny → rebalanced extension sizes in generator; (2) timeline chart SVG overflowed its row (intrinsic aspect height) → absolute-positioned svg; (3) case-summary department bars look empty on calm days (acceptable — reads "0 locked").
- mid-attack: (1) red stain covered day tick labels → thinner 7 px stain; (2) "Dec 3 · 23:00 UTC · 45k locked" wrapped awkwardly → separate vermilion tag; (3) LAST CLEAN stamp overlaps the entropy line (kept: deliberate rubber-stamp-on-paper look).
- patient-zero: (1) annotation label sits mid-map over folder labels; (2) PZ cell too small to see at root zoom — locate button is the fix, marker drawn; (3) chain of infection list needs scrolling (fine; sheet scrolls).
- restore: (1) strong; (2) reasoning numbers in serif read well; (3) sample of lost edits below the fold.
- diff: (1) "To" select overflowed the column → selects now width 100%.

## Phase 7 (part 1) — tests ✅
- Vitest: 16 files / 61 tests (formatters, base64 incl. Python byte layout, perf percentiles, tree model, squarify + layout invariants + 100k layout < 150 ms, hit grid vs brute force + < 1 ms, palette/colour scales, decodeBlob/aggregates, stores, chart scales, annotation path, Tabs keyboard, CaseSummary/Restore/Diff states with MockedProvider).
- Playwright: 16 tests (`--project=chromium`) — demo story, keyboard-only, visual baselines (2 states × 2 themes). `--project=perf` runs the scripted scrub.
- pytest: 48 passed (added `/ready`). ruff clean.

### Performance (production build, headless Chromium, 1440×900, `scripts/perf-matrix.sh`)
| Dataset | First frame | Draw p50 / p95 | Rects drawn | Layout p50 (worker) | Decode p50 (worker) | Scrub frame p50 / p95 / max | Long tasks | Hit-test p95 |
|---|---|---|---|---|---|---|---|---|
| 5k | 259 ms | 2.9 / 4.2 ms | 3,116 | 0.6 ms | 0.6 ms | 16.7 / 16.7 / 16.8 ms | 0 | 0.1 ms |
| 25k | 366 ms | 5.8 / 8.0 ms | 8,709 | 1.2 ms | 3.6 ms | 16.7 / 16.7 / 16.8 ms | 0 | 0.1 ms |
| 100k | 760 ms | 8.2 / 10.5 ms | 13,995 | 3.8 ms | 11.8 ms | 16.7 / 16.8 / 16.8 ms | 0 | 0.1 ms |
- Before the LOD change (1.5 px) 100k draw was 18.9 / 24.3 ms (over budget) with 19.1k rects. CPU profile showed the JS loop at ~3 ms/draw; the rest was rasterising (SwiftShader in headless) — fewer sub-2px rects fixed it.
- Cold-start race: 100k first frame 9.5 s when the page loaded while the API warm-up thread was running → added `/ready`; warm-up takes 3.5 s at 100k.
- Bug found by the perf probe: `recordSample('rects')` crashed the first draw because Vite dev does not type-check — `npm run typecheck` caught nothing because I had not run it; now part of every check.

### Design critique — round 2
- day1: (1) calm and readable; (2) department meters read "35,972 ok" — fine; (3) LOD 1.5 → 2 px change is visually indistinguishable (compared side by side).
- mid-attack: (1) "45k files locked" vermilion tag now reads as a label, not a wrapped sentence ✅; (2) day tick labels no longer covered by the stain ✅; (3) none further.
- patient-zero: (1) path `/finance/invoices/2025/Q1/feb/apr/` was implausible (month inside month) → generator now rejects month-in-month, wrong-quarter months, region-in-region and repeated ancestor names, with a pytest; (2) annotation label hard to read over tiles → thicker paper halo; (3) chain-of-infection list still needs a scroll on 900 px (acceptable).
- restore: (1) header "infected now 91,938" vs "files recovered 91,330" was unexplained → new `createdAfterAndEncrypted` field + reasoning sentence ("606 encrypted files were created after this snapshot…"), pytest checks recovered + created-after = encrypted now; (2) reasoning said "61.3 GB" while stat said "61 GB" → Python formatter now rounds like the web one; (3) putting the 606 under the stat wrapped to 3 lines → kept it in reasoning only.
- diff: (1) "To" select overflow fixed in round 1 ✅; (2) list rows legible; (3) filter chips wrap to two rows at 1440 (acceptable).

## Phase 8: Stretch ✅ (3 of 4)
- `/lab`: SVG vs Canvas vs Canvas+Worker, with an FPS counter and a one-click benchmark. Numbers are in the README.
- Blast-radius view (radial rings × departments) with a screen-reader table and E2E test.
- Static demo build (`npm run build:static` + `npm run test:static`, no `/graphql` requests).
- **Cut:** Ask Patient Zero. `ANTHROPIC_API_KEY` was not set.

## Final check (2026-12-11) ✅
Starting from a clean tree (`.venv`, `web/node_modules` and `data/patient_zero.db` deleted), `./dev.sh` created the venv, installed everything, generated the 100k dataset in 5.2 s, started both servers and printed the URLs. Against those servers:
- pytest **50 passed**; ruff check + format clean
- `npm run typecheck`, `npm run lint` (ESLint + Prettier + no-raw-hex), `npm run contrast`, `npm run check-docs`: clean
- Vitest **70 passed**; Playwright chromium **19 passed**; static smoke test **1 passed**
- Screenshots retaken into `docs/screenshots/` (7 states × 2 themes), with no console errors

---

# How to run
```bash
./dev.sh                      # http://localhost:5173 (app), /lab, API at :8000/graphql
PZ_FILES=5000 ./dev.sh        # small dataset
make check                    # every check CI runs
cd web && npx playwright test --project=chromium   # with dev.sh running, or it starts its own servers
```

# Done
Phases 0–7 complete. Phase 8: /lab, blast radius, static demo. See PLAN.md (all ticked except the cut item).

# Cut
- **Ask Patient Zero** (NL → GraphQL): no `ANTHROPIC_API_KEY` in the environment, and the brief allows it only with one.
- **Demo GIF**: no ffmpeg on the build machine. The README has a TODO with the shot list; record it with any screen recorder.
- **"How I used AI tools"** in the README is a placeholder for Neeraja to write in her own words.

# Known issues / caveats
- Perf numbers were measured in headless Chromium (SwiftShader GPU) on a fast desktop. Re-measure on your own laptop before quoting them (`make perf`).
- Static demo mode only has the diff pairs the demo uses (each day vs the last clean day and vs the previous day, first page). Other pairs show an error.
- `web/dist-static/` is 64 MB, mostly the 30 tree payloads, so host it somewhere that serves gzip.
- Fixed in the final check: `dev.sh` launched vite through `npx`, so stopping it left vite running. It now `exec`s the local binary, and stopping dev.sh stops both servers.
- Vite 8 refuses a second dev server for the same project. For parallel runs use `PZ_WEB_MODE=preview` (see `scripts/perf-matrix.sh`).
- Hourly snapshots (a CLAUDE.md stretch goal) were not attempted.
