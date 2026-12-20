# PLAN — Patient Zero overnight build

Each task has a **verified by** command. A phase is done only when those pass.
Spec: `CLAUDE.md` + the overnight prompt (prompt wins on conflicts).

## Phase 0 — Bootstrap
- [x] `.gitignore`, `.editorconfig`, PLAN/PROGRESS/DECISIONS — verified by: `ls`
- [x] Python venv (uv, 3.12) + `pyproject.toml` (ruff, pytest) — verified by: `.venv/bin/python -V`

## Phase 1 — Generator (`generator/`)
- [x] `config.yaml` + CLI overrides (`--files --days --seed --out --attack-day`) — verified by: `python -m generator.simulate --help`
- [x] Tree builder (departments, repos 3–6 deep, extensions, log-normal sizes, entropy bands) — verified by: `pytest generator -q`
- [x] Users (≈25 + service accounts), daily churn — verified by: tests
- [x] Attack + BFS spread + continued legit edits — verified by: tests
- [x] SQLite writer with indexes, aggregates, attack_meta — verified by: tests
- [x] 100k files in < 60 s — verified by: `time python -m generator.simulate --files 100000`

## Phase 2 — API (`api/`)
- [x] `db.py` columnar loading + lru_cache — verified by: `pytest api -q`
- [x] `services/forensics.py` (patient zero, last clean, spread, restore, diff) — verified by: unit tests
- [x] Strawberry schema: snapshots, snapshot, anomalies, treeStructure, tree, diff (Relay), patientZero, lastCleanSnapshot, restorePreview — verified by: resolver tests
- [x] GZip, CORS, /health, `export_schema` — verified by: curl + tests
- [x] tree payload < 3 MB gzipped, warm < 300 ms — verified by: `pytest api -q -k budget`

## Phase 3 — Web scaffold (`web/`)
- [x] Vite + React 18 + TS strict + noUncheckedIndexedAccess — verified by: `npm run typecheck`
- [x] ESLint (ts-eslint, react-hooks, jsx-a11y) + Prettier — verified by: `npm run lint`
- [x] Apollo + codegen (client-preset, offline schema) — verified by: `npm run codegen`
- [x] Zustand stores — verified by: `npm test`
- [x] Build — verified by: `npm run build`

## Phase 4 — Treemap + timeline
- [x] decode.ts, layout (squarify) in Comlink worker, transferables — verified by: unit tests (invariants)
- [x] hitGrid.ts — verified by: brute-force comparison test
- [x] Canvas renderer: DPR, colour buckets, LOD aggregates, labels, cross-fade — verified by: e2e
- [x] Zoom tween, breadcrumb, Escape, tooltip — verified by: e2e
- [x] FolderTree a11y fallback — verified by: e2e
- [x] TreemapSvg baseline — verified by: lab page
- [x] Timeline slider + anomaly chart + play + prefetch — verified by: e2e keyboard test
- [x] perf.ts + `?perf=1` overlay; 5k/25k/100k numbers — verified by: `npx playwright test perf`

## Phase 5 — Case-file panels
- [x] Case summary — verified by: e2e
- [x] Patient zero + locate + replay — verified by: e2e
- [x] Restore preview — verified by: e2e (recommended = attack day − 1)
- [x] Diff with cursor pagination — verified by: e2e
- [x] Loading/empty/error states — verified by: vitest MockedProvider tests

## Phase 6 — Design
- [x] tokens.css both themes + primitives — verified by: lint (no raw hex rule check script)
- [x] Casebook details (stamp, annotation, stain, header strip) — verified by: screenshots
- [x] WCAG AA ratios — verified by: `node web/scripts/contrast.mjs`
- [x] Self-critique loop ×2 — verified by: PROGRESS.md entries

## Phase 7 — Tests + docs
- [x] Vitest suite complete — verified by: `npm test`
- [x] Playwright story + keyboard + screenshots — verified by: `npx playwright test`
- [x] CI workflow — verified by: file review
- [x] README, LEARNING, DECISIONS — verified by: review

## Phase 8 — Stretch
- [x] /lab performance page
- [x] Blast-radius view
- [x] Static demo mode
- [ ] ~~Ask Patient Zero (env key only)~~ — cut: `ANTHROPIC_API_KEY` not set (see DECISIONS.md)

## Final
- [x] Clean `./dev.sh` → full test suite → screenshots → PROGRESS.md final sections
