# Patient Zero

> **Find where the ransomware started. Rewind to the moment before it did.**

Patient Zero is a visual ransomware-forensics console for backup snapshots. It loads 30 days of snapshots of a simulated company file system (100k+ files). You scrub a timeline and watch the attack spread through a live treemap. The app traces the infection back to the first encrypted file ("patient zero"), finds the **last clean snapshot**, and previews exactly what a restore would recover and what it would lose.

This file is the project context for Claude Code. Read it fully before making changes.

---

## 1. Why this project exists

The project is built as a portfolio piece for **front-end / Core UI engineering roles** (target: Rubrik's Software Engineer Intern, Core UI). It deliberately covers:

| Skill being shown | Where it shows up |
|---|---|
| React + TypeScript | The entire frontend |
| GraphQL | API layer: queries, pagination, caching with Apollo Client |
| Data visualization | Treemap, timeline and anomaly chart, blast-radius view |
| Peak performance | 100k+ nodes rendered at 60fps (Canvas, Web Workers, virtualization) |
| AI-driven UI | Natural-language search turned into GraphQL queries |
| Automated testing | Vitest unit tests, Playwright E2E and visual regression tests |
| Design systems | A small token-based component library with light and dark themes |

**The owner (Neeraja) is learning React/TypeScript/GraphQL through this project.** That shapes how Claude should work (see §10).

---

## 2. Core features (MVP)

1. **Snapshot timeline scrubber**
   - A horizontal timeline of 30 daily snapshots (stretch goal: hourly).
   - An anomaly spike chart sits above it (files changed per snapshot, average entropy).
   - Dragging the scrubber updates every other view.

2. **File-system treemap (the hero view)**
   - A squarified treemap of the whole file tree; area is proportional to file size.
   - Colour modes: `change` (unchanged/modified/added/deleted), `entropy` (cool to hot), `infection` (clean/encrypted).
   - Supports zooming into folders, a breadcrumb, and a hover tooltip (path, size, entropy, last modified).
   - **Must run at 60fps with 100k+ nodes.** Rendered on Canvas, never as one DOM/SVG node per file.

3. **Patient zero trace**
   - Finds the earliest encrypted file and the process or user that touched it.
   - Plays the spread: an animated replay of folders being infected, snapshot by snapshot.

4. **Diff panel**
   - Compares any two snapshots: counts and a virtualized file list of added, modified, deleted and encrypted files.

5. **Restore preview**
   - Pick a snapshot and see: files recovered, legitimate changes lost (edits made after that snapshot), and infected files still present (if the snapshot is not clean).
   - A clear "Last clean snapshot" recommendation, with the reasoning shown.

## 3. Stretch features

- **AI search bar ("Ask Patient Zero").** For example: "what changed in /finance on Dec 14?" or "show encrypted files over 10 MB". The LLM receives the GraphQL schema and returns a query. The query is validated against the schema before it runs, and the UI shows the generated query for transparency.
- **Blast-radius view.** A radial or force graph of affected folders, centred on patient zero.
- **Design tokens and theming** with a dark mode, plus a mini component library (Button, Badge, Panel, Tooltip, Stat).
- **Performance lab page.** A switch between SVG, Canvas and Canvas+Worker renderers with a live FPS counter.

## 4. Non-goals

- No real backup integration and no real malware. **All data is synthetic.**
- No authentication or multi-tenancy.
- No mobile layout beyond "it doesn't break". Target desktop at 1440px and above.

---

## 5. Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18, TypeScript (strict), Vite |
| State | Apollo Client cache for server state; Zustand for UI state (selected snapshot, colour mode, zoom path) |
| Visualization | d3-hierarchy (layout maths only), HTML Canvas 2D (rendering), visx or hand-rolled SVG for small charts |
| Performance | Web Worker for treemap layout and diffing (Comlink), OffscreenCanvas where supported, react-window for long lists |
| Styling | CSS Modules plus CSS custom properties (design tokens). No Tailwind, so the token system stays visible |
| API | Python 3.12, FastAPI, Strawberry GraphQL |
| Data | Synthetic data generator (Python) writing to SQLite; dataset size is configurable |
| AI | Claude API (stretch: NL to GraphQL) |
| Testing | Vitest and React Testing Library, Playwright (E2E and screenshot tests), pytest (API and generator) |
| Tooling | ESLint, Prettier, Ruff, GitHub Actions CI |

---

## 6. Repository layout

```
patient-zero/
├── CLAUDE.md
├── README.md                 # demo GIF, architecture, performance write-up
├── generator/                # synthetic snapshot + attack simulator (Python)
│   ├── simulate.py
│   ├── config.yaml           # n_files, n_days, attack_day, spread_rate, seed
│   └── tests/
├── api/                      # FastAPI + Strawberry GraphQL
│   ├── main.py
│   ├── schema/               # types, queries, resolvers
│   ├── db.py
│   └── tests/
└── web/                      # React + TS (Vite)
    ├── src/
    │   ├── app/              # routes, providers (Apollo, theme)
    │   ├── graphql/          # .graphql documents + generated types
    │   ├── features/
    │   │   ├── timeline/
    │   │   ├── treemap/      # TreemapCanvas.tsx, layout.worker.ts, hitTest.ts
    │   │   ├── diff/
    │   │   ├── restore/
    │   │   └── ask/          # AI search (stretch)
    │   ├── design-system/    # tokens.css, primitives
    │   ├── lib/              # formatters, colour scales
    │   └── stores/           # Zustand stores
    └── e2e/                  # Playwright
```

---

## 7. Data model

### Synthetic data generator (`generator/simulate.py`)
- Builds a realistic company tree: `/finance`, `/hr`, `/engineering/{repos}`, `/sales`, `/shared`, and so on, with log-normal file sizes and realistic extensions.
- **Days 1 to N:** normal activity, meaning a small percentage of files modified, added or deleted each day by named users.
- **Attack day:** a compromised user account starts encrypting. Infection spreads folder to folder at `spread_rate`. Encrypted files get a `.locked` extension, entropy near 7.9–8.0 bits/byte, and a size change.
- Legitimate edits **keep happening after the attack**, so restore trade-offs are real (restoring early loses genuine work).
- Must be deterministic, given `seed`.

### Tables (SQLite)
```
snapshots(id, taken_at, file_count, total_bytes, changed_count, avg_entropy, is_clean)
files(id, path, parent_path, ext, is_dir)
file_versions(file_id, snapshot_id, size, entropy, modified_at, modified_by, status)
  -- status: clean | modified | added | deleted | encrypted
```

### GraphQL schema (starting point)
```graphql
type Snapshot {
  id: ID!
  takenAt: DateTime!
  fileCount: Int!
  totalBytes: Float!
  changedCount: Int!
  avgEntropy: Float!
  isClean: Boolean!
}

type FileNode {
  path: String!
  size: Float!
  entropy: Float!
  status: FileStatus!
  modifiedAt: DateTime
  modifiedBy: String
}

enum FileStatus { CLEAN MODIFIED ADDED DELETED ENCRYPTED }

type SnapshotDiff {
  added: Int!
  modified: Int!
  deleted: Int!
  encrypted: Int!
  files(status: FileStatus, first: Int, after: String): FileConnection!
}

type PatientZero {
  file: FileNode!
  firstSeenSnapshot: Snapshot!
  actor: String!
  spread: [SpreadStep!]!   # per snapshot: newly infected folders + counts
}

type RestorePreview {
  snapshot: Snapshot!
  filesRecovered: Int!
  legitChangesLost: Int!
  infectedRemaining: Int!
}

type Query {
  snapshots: [Snapshot!]!
  tree(snapshotId: ID!): TreeBlob!          # compact binary/array payload for the treemap
  diff(fromId: ID!, toId: ID!): SnapshotDiff!
  patientZero: PatientZero
  lastCleanSnapshot: Snapshot
  restorePreview(snapshotId: ID!): RestorePreview!
}
```

**Important:** the treemap needs all 100k+ nodes, which is too many for normal GraphQL objects. `tree` returns a compact columnar payload (parallel arrays of parent index, size, status and entropy, ideally base64-encoded typed arrays). The page decodes it in the worker. Document this trade-off in the README; it is a good interview talking point.

---

## 8. Performance budgets

These are hard requirements. Measure before and after any rendering change.

| Metric | Budget |
|---|---|
| Treemap frame time while scrubbing (100k nodes) | ≤ 16 ms (60fps) |
| Treemap layout for a new snapshot (in worker) | ≤ 150 ms |
| Hover hit-test | ≤ 1 ms (spatial index, not a linear scan) |
| Initial load to interactive (local) | ≤ 2 s |
| Main thread long tasks while scrubbing | none over 50 ms |

Rules:
- Never put a 100k-element array in React state. Keep it in refs or the worker, and let React hold only IDs and selections.
- Compute layout once per snapshot; when only the colour mode changes, recolour without re-running layout.
- Draw small rectangles (under 1px) as aggregated folder blocks.
- Record benchmark numbers in `README.md` → "Performance" (SVG baseline vs Canvas vs Canvas+Worker).

---

## 9. Conventions

- TypeScript `strict: true`, no `any`. Use generated GraphQL types (graphql-codegen).
- Function components and hooks only. Each feature folder exports one public component from `index.ts`.
- Colours, spacing, radii and fonts come from design tokens in `design-system/tokens.css`, never hard-coded hex values in components.
- Accessibility: the treemap has a keyboard-navigable fallback (a folder list), every control has a label, and the timeline is operable by keyboard.
- Python: type hints, Ruff, and pytest for every resolver and for the generator.
- Every feature ships with at least one test (unit or E2E).

---

## 10. How Claude should work in this repo

- **Never `git commit` or `git push`.** Make local file changes only; Neeraja reviews in VS Code and commits herself.
- **Teach as you build.** The owner is new to React, TypeScript and GraphQL and must be able to defend every line in interviews. Whenever you introduce a non-obvious concept (useEffect dependencies, memoization, Apollo cache normalization, worker messaging, Canvas hit-testing), add a short explanation in your reply. Don't put the explanation in code comments.
- **Work in small, reviewable steps.** One feature or sub-feature at a time, each ending in a runnable state.
- **Before any performance work, measure** (DevTools Performance panel, or a `performance.now()` harness) and report the before and after numbers.
- **Prefer simple first.** Build the SVG treemap first at a small dataset (5k files), then migrate to Canvas. Keep the SVG version for the performance lab comparison.
- Ask before adding a new dependency that isn't in §5.

---

## 11. Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Scaffold | Vite + TS app, FastAPI + Strawberry, CI running lint and tests |
| M1 | Generator | Deterministic 5k-file dataset with an attack; pytest checks spread and entropy |
| M2 | API | All MVP queries resolved; Apollo Client wired up; codegen types |
| M3 | Timeline + SVG treemap | Scrubbing changes the treemap at 5k files |
| M4 | Canvas + worker | 100k files at 60fps; hit-test tooltip; performance numbers recorded |
| M5 | Diff + restore preview | Last clean snapshot recommended with its reasoning |
| M6 | Patient zero replay | Animated spread replay |
| M7 | Polish | Tokens, dark mode, a11y pass, Playwright suite, README with demo GIF |
| M8 | Stretch | AI search, blast-radius view, performance lab page |

---

## 12. README must include (for recruiters)

1. A 30-second demo GIF at the top: scrubbing into the attack, the treemap turning red, and the "Last clean snapshot" recommendation.
2. One-paragraph pitch.
3. Architecture diagram (generator → SQLite → GraphQL → Apollo → worker → Canvas).
4. **Performance section** with real measured numbers and what changed between versions.
5. "How I used AI tools": how Claude Code was used in the workflow, and what was verified by hand.
