# Patient Zero

> **Find where the ransomware started. Rewind to the moment before it did.**

![Patient Zero mid-attack: the treemap of 100,000 files turning vermilion folder by folder](docs/screenshots/mid-attack-light.png)

<!-- TODO(demo GIF): 30 s capture — scrub day 1 → 30, Patient zero → Replay spread, Restore → "Last clean: Day 18".
     The build machine has no ffmpeg, so record it with any screen recorder and drop it in docs/demo.gif. -->

Patient Zero is a forensics console for ransomware in backup snapshots. It loads 30 daily snapshots of a synthetic company file system (100,000 files). You drag the evidence strip and watch encryption spread through a live treemap. The app traces the outbreak back to the first encrypted file, names the account and process that wrote it, recommends the **last clean snapshot**, and explains in plain sentences what a restore would recover and what legitimate work it would roll back. It is a portfolio piece for front-end / Core UI roles. It covers React + strict TypeScript, GraphQL with Apollo, Canvas rendering of 100k nodes at 60 fps with a Web Worker, an accessible keyboard UI, a token-based design system, and Vitest + Playwright tests.

All data is synthetic. No real malware, no real backups.

## The demo in five steps

| | |
|---|---|
| ![Day 1](docs/screenshots/day1-light.png) | **1. Day 1 — healthy.** Every department is quiet; the case summary reads *No encryption detected across 8 departments*. Area is bytes; shades are file types. |
| ![Mid-attack](docs/screenshots/mid-attack-dark.png) | **2. Scrub forward.** From day 19 the infection spreads folder by folder: finance first, then shared, HR and sales. The anomaly chart spikes and the red stain creeps along the evidence strip. |
| ![Patient zero](docs/screenshots/patient-zero-light.png) | **3. Patient zero.** The index case is `/finance/invoices/2025/Q1/feb/…xlsx.locked`, written on Nov 30 at 04:12 UTC by `dana.k` through `invoice_viewer.exe → cryptor.dll`. **Locate** zooms to it; **Replay spread** rewinds to the last clean snapshot and animates the outbreak as ripples from patient zero. |
| ![Restore](docs/screenshots/restore-light.png) | **4. Restore.** *Recommended: Day 18*, with the reasons as sentences: when the first encrypted file appeared, how many files a restore recovers, the 606 files created later that it cannot recover, and the 1,364 legitimate edits it would roll back. Pick an infected day and it warns you. |
| ![Diff](docs/screenshots/diff-dark.png) | **5. Diff.** Compare any two snapshots: a stacked bar plus a virtualized, cursor-paginated list of every added, modified, deleted and encrypted file. |
| ![Blast radius](docs/screenshots/blast-radius-dark.png) | **Bonus: blast radius.** Switch *View* to see the outbreak as rings around patient zero: one ring per day, one sector per department. |
| ![Performance lab](docs/screenshots/lab-light.png) | **Bonus: `/lab`.** The same 100k-file snapshots rendered as SVG, Canvas, and Canvas + Worker, with a live FPS counter and a benchmark button. |

Also try:

- **Blast radius** (the *View* switch above the map): patient zero at the centre, one ring per day since the first encryption, one sector per department. It follows the timeline.
- **`/lab`**: the same data drawn as SVG, as Canvas, and as Canvas + Worker, with a live FPS counter and a one-click benchmark.
- **Dark mode** (the "lightbox" theme): the moon button, top right.
- **Keyboard only:** ←/→/PageUp/PageDown/Home/End on the timeline, arrows in the case-file tabs, and a folder list (the list icon) as the accessible alternative to the treemap.

## How to run

Prerequisites: Node 20+, and Python 3.12 (ideally via [uv](https://docs.astral.sh/uv/)).

```bash
./dev.sh                 # 100k files; first run installs everything and generates data (~10 s)
PZ_FILES=5000 ./dev.sh   # smaller dataset
```

`dev.sh` does the following:

1. Creates `.venv` and installs the Python and npm dependencies.
2. Generates `data/patient_zero.db` if it is missing.
3. Starts the API on **:8000** and the web app on **:5173**.
4. Waits until the API's caches are warm, then prints the URLs.

Ctrl-C stops both servers.

| Task | Command |
|---|---|
| All checks CI runs | `make check` |
| Python tests | `make test-py` (pytest: 50 tests) |
| Unit and component tests | `cd web && npm test` (Vitest: 70 tests) |
| E2E and visual tests | `cd web && npx playwright test --project=chromium` (18 tests) |
| Type-check / lint | `cd web && npm run typecheck && npm run lint` |
| Contrast + doc pointers | `cd web && npm run contrast && npm run check-docs` |
| Performance matrix | `make perf` (5k / 25k / 100k, production build) |
| Renderer comparison | `cd web && npx playwright test e2e/lab.spec.ts --project=perf` (add `PZ_CPU_THROTTLE=4`) |
| Static demo (no API) | `cd web && npm run build:static` (the API must be running for the export), then `npm run test:static` |
| Regenerate data | `make data` (deterministic: same seed, same bytes) |

## Static demo build (for hosting without Python)

`npm run build:static` runs every GraphQL operation the app needs against the local API (`scripts/export-static.mjs`). It uses the app's own documents, so the requests match exactly, and writes the responses to `public/static-data/` as JSON. It then builds with `VITE_STATIC=1`, which swaps Apollo's HTTP link for a link that reads those files. The output in `web/dist-static/` is 64 MB, mostly the 30 tree payloads; static hosts serve them gzipped.

Everything works offline except the diff panel, which has the pairs the demo uses: each day against the last clean day and against the day before, every filter, first 100 files. Other pairs show an error that says to run `./dev.sh`. For a sub-path host such as GitHub Pages, set `PZ_BASE=/repo-name/`. A Playwright smoke test (`npm run test:static`) runs the story against the static build and asserts that **no request reaches `/graphql`**.

## Architecture

```mermaid
flowchart LR
  G["generator/<br/>Python + numpy<br/>deterministic attack sim"] -->|SQLite| DB[("data/patient_zero.db<br/>3.1M file versions")]
  DB --> API["api/<br/>FastAPI + Strawberry GraphQL<br/>forensics in numpy"]
  API -->|"GraphQL over HTTP (gzip)"| AP["Apollo Client<br/>normalized cache"]
  AP -->|"base64 columns"| W["Web Worker (Comlink)<br/>decode · aggregate · squarify"]
  W -->|"transferable Float32Array"| E["TreemapEngine<br/>Canvas 2D · hit grid"]
  AP --> R["React panels<br/>case file · restore · diff"]
  Z["Zustand<br/>selected day · zoom · mode"] --> R
  Z --> E
```

- **`generator/`** builds a company tree with eight departments and log-normal file sizes per extension. It simulates 18 quiet days of normal edits, then a phished account encrypts files along a logistic curve, folder by folder. Legitimate work continues in folders that aren't yet encrypted, which makes the restore trade-off real.
- **`api/`** loads each snapshot into numpy arrays once. Patient zero, the last clean snapshot, the spread, restore previews and diffs are all **detected from the data**. Ground truth (`attack_meta`) is used only by the tests that check the detection.
- **`web/`** holds no 100k-element arrays in React. React keeps IDs and selections. A plain `TreemapController` object owns the worker, the typed arrays and a 16-entry layout cache. `TreemapEngine` draws. React renders the canvases once.

### Why the treemap does not use normal GraphQL objects

A treemap needs every node of every snapshot. As GraphQL objects, 109k `FileNode`s would be about 15 MB of JSON per snapshot, plus 109k cache entries in Apollo. Instead, `tree(snapshotId)` returns **parallel typed arrays, base64-encoded**:

| Column | Type | 100k nodes |
|---|---|---|
| size | Float32 | 437 KB |
| entropy (bits × 32) | Uint8 | 109 KB |
| status | Uint8 | 109 KB |
| modifiedAt | Uint32 | 437 KB |
| modifiedBy (user index) | Uint8 | 109 KB |

The result is **1.60 MB raw, 0.96 MB gzipped** per snapshot, served warm in a 78 ms median. Paths and the parent array never change, so they come once from `treeStructure` (7.1 MB raw, 0.78 MB gzipped). The worker decodes the columns straight into `Float32Array` / `Uint8Array` views and hands them back as *transferables*: zero-copy, no JSON parse.

The trade-off: the payload is not self-describing, is not cached per field by Apollo, and can't be queried selectively. That's acceptable for the one view that needs everything. Every other screen (case summary, patient zero, restore, diff) uses ordinary typed GraphQL with normalized caching and Relay-style cursor pagination.

## Performance

Measured in headless Chromium at 1440×900 against the **production build** (`vite preview`) with warm API caches. Raw numbers are in `web/perf-out/` and `web/test-results/` after running `make perf` and the lab benchmark.

### Scrubbing (`make perf`: 5 s scripted scrub, one new day every 100 ms)

| Dataset | First frame | Draw p50 / p95 | Rects drawn | Layout p50 (worker) | Decode p50 (worker) | Frame interval p50 / p95 / max | Long tasks | Hit-test p95 |
|---|---|---|---|---|---|---|---|---|
| 5k | 259 ms | 2.9 / 4.2 ms | 3,116 | 0.6 ms | 0.6 ms | 16.7 / 16.7 / 16.8 ms | 0 | 0.1 ms |
| 25k | 366 ms | 5.8 / 8.0 ms | 8,709 | 1.2 ms | 3.6 ms | 16.7 / 16.7 / 16.8 ms | 0 | 0.1 ms |
| **100k** | **760 ms** | **8.2 / 10.5 ms** | 13,995 | **3.8 ms** | 11.8 ms | **16.7 / 16.8 / 16.8 ms** | **0** | **0.1 ms** |

All of the budgets in [CLAUDE.md §8](CLAUDE.md) are met at 100k:

| Budget | Target | Measured |
|---|---|---|
| Frame time | ≤ 16 ms | 16.8 ms max interval (60 fps, no dropped frames) |
| Layout | ≤ 150 ms | 3.8 ms |
| Hit-test | ≤ 1 ms | 0.1 ms |
| Load | ≤ 2 s | 0.76 s |
| Long tasks over 50 ms | none | 0 |

### SVG vs Canvas vs Canvas + Worker (`/lab`, 100k files)

Each renderer is remounted, then shows every snapshot from scratch (decode + layout + draw) and waits for it to be painted. Each SVG run is capped at 5 snapshots.

| Renderer | First frame | Per snapshot p50 / max | Worst frame | Long tasks |
|---|---|---|---|---|
| SVG (React, one `<rect>` per file, main thread) | 511 ms | 595 / 681 ms | 667 ms | 10 (longest 480 ms) |
| Canvas, decode + layout on main thread | 94 ms | 28 / 51 ms | 16.8 ms | 0 |
| Canvas + Worker | 113 ms | 26 / 42 ms | 16.8 ms | 0 |
| *4× CPU slowdown (DevTools emulation):* | | | | |
| SVG | 2,167 ms | 2,383 / 2,508 ms | 2,450 ms | 15 (longest 1,673 ms) |
| Canvas, main thread | 335 ms | 113 / 205 ms | 100 ms | 1 (107 ms) |
| Canvas + Worker | 236 ms | 67 / 94 ms | 83 ms | 0 |

### What changed between versions, and what I learned

1. **SVG → Canvas is the big win (~20×).** React reconciling ~100k `<rect>` elements costs about 0.6 s per snapshot and freezes the page. Canvas draws only what is visible: about 14k batched `fillRect` calls.
2. **The worker is insurance, not magic.** On a fast desktop, decode (12 ms) and layout (4 ms) are already separate tasks under a frame each, so moving them off the main thread barely changes anything. On a 4× slower CPU, the main-thread version starts producing long tasks and doubles per-snapshot latency; the worker version produces none.
3. **Level of detail fixed the last budget miss.** At a 1.5 px leaf threshold the 100k draw took 18.9 ms p50 (over budget) for 19.1k rects. A CPU profile showed the JS loop at about 3 ms; the rest was rasterizing tiny rectangles. At 2 px the draw drops to 8.2 ms with 14.0k rects. Smaller files fold into their folder's aggregate colour, so the infection is still visible.
4. **I measured the "obvious" optimization and it was wrong.** One `Path2D` per colour instead of many `fillRect` calls was 2–3× *slower* in Chromium (60k rects: 88 ms vs 30 ms), so the engine keeps `fillRect`, batched by colour with a counting sort.
5. **Cold start was a race, not slowness.** The first 100k measurement showed a 9.5 s first frame because the page loaded while the API's cache warm-up thread was still running. Adding `/ready` (503 until warm) and gating `dev.sh` and Playwright on it brought it to 0.76 s.

*Caveat:* headless Chromium rasterizes Canvas in software (SwiftShader). A GPU-backed browser draws faster, so treat these as upper bounds.

## Accessibility

- The timeline is one ARIA `slider` with arrows, PageUp/PageDown, Home/End and drag. `aria-valuetext` reads like *"Day 22, Dec 3: 45,109 files encrypted"*.
- The case-file tabs follow the WAI-ARIA tabs pattern (roving focus, arrow keys).
- The treemap has a keyboard-navigable **folder list** (`role="tree"`, `aria-activedescendant`, virtualized) that zooms the canvas.
- Colour is never the only signal: encrypted counts are written next to folder names, and the legend uses swatches *and* labels.
- `prefers-reduced-motion` and `?motion=off` disable the animations. Contrast ratios are in [DECISIONS.md](DECISIONS.md).

## Repository map

```
generator/  synthetic snapshots + attack simulator (Python, numpy) + pytest
api/        FastAPI + Strawberry GraphQL; services/forensics.py does the detection
web/        React 18 + TypeScript (strict) + Vite
  src/features/treemap/    TreemapEngine (Canvas), layout.ts (squarify), layoutApi.ts (worker), hitGrid.ts
  src/features/timeline/   evidence strip + anomaly chart
  src/features/{casefile,patient-zero,restore,diff,blast-radius,lab}/
  src/design-system/       tokens.css + primitives (Button, Tabs, Stat, Panel, Badge, …)
  e2e/                     Playwright: story, keyboard, visual, blast, lab, static, perf
  scripts/                 perf-matrix.sh, export-static.mjs, contrast.mjs, check-doc-refs.mjs, shoot.mjs
PLAN.md · PROGRESS.md · DECISIONS.md · LEARNING.md
```

## How I used AI tools

<!-- TODO(Neeraja): write this section in your own words. Suggested points:
     - What you asked Claude Code to do, and what you specified up front (CLAUDE.md, the design brief).
     - What you reviewed or verified by hand (e.g. walked through squarify, re-ran the perf numbers, read the forensics).
     - Something it got wrong that you caught, and how.
     - What you would do differently. -->

*To be written by the author.*
