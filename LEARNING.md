# LEARNING.md: how Patient Zero works, concept by concept

This is a study guide for the code in this repository. Each section explains one idea, points at the exact place it lives (`` `file:line` `symbol` ``), and ends with a one-line version you can say out loud in an interview. `npm run check-docs` verifies that every pointer still lands on its symbol, so the line numbers stay honest as the code changes.

The concepts follow the order the data takes: from the generator to the pixels.

---

## 1. The whole path in one paragraph

The Python **generator** writes 30 daily snapshots of 100k files to SQLite. The **API** loads each snapshot into numpy arrays and answers GraphQL queries. Small, typed queries (case summary, restore, diff) go through **Apollo Client** into React panels. The treemap, which needs every node, gets a compact **columnar payload**. A **Web Worker** decodes it, aggregates it and lays it out. A Canvas **engine** draws the result. React holds only small values (selected day, zoom path, colour mode) in **Zustand** stores; the 100k-element arrays live outside React.

> *"React owns the UI state; a plain controller object owns the big data and the worker; the canvas engine owns the pixels."*

## 2. Columnar payloads and base64 typed arrays

GraphQL objects are great for a few hundred items. For 109k nodes per snapshot they would mean ~15 MB of JSON and 109k Apollo cache entries. So `tree(snapshotId)` returns *parallel arrays*: element *i* of `size`, `status`, `entropy`… all describe node *i*. Each array is a little-endian typed array, base64-encoded so it fits in a JSON string.

- Server side: `api/services/tree_blob.py:55` `def encode_snapshot(`. numpy's `.tobytes()` gives the raw bytes.
- Client side: `web/src/lib/base64.ts:11` `export function decodeFloat32(`. `atob` gives bytes, then a `Float32Array` *view* over them, with no per-element parsing.
- Validation: `web/src/features/treemap/columns.ts:42` `export function decodeBlob(` checks that the lengths match the structure.

The trade-off is that the payload isn't self-describing and Apollo can't normalize it. That's fine for the one view that needs all of it.

> *"For bulk numeric data I send typed arrays, not objects: 1.6 MB instead of ~15 MB, and decoding is a memory view instead of a JSON parse."*

## 3. DFS order: every subtree is a contiguous range

Nodes are numbered in depth-first order. A folder's descendants are therefore exactly the ids `[id, subtreeEnd[id])`. Many operations become simple loops:

- "Is A an ancestor of B?" becomes `A < B && B < subtreeEnd[A]`.
- "Skip this whole folder" becomes `i = subtreeEnd[i]`.
- Summing a subtree becomes one backwards pass.

See `web/src/features/treemap/treeModel.ts:18` `export function buildTreeModel(` and `web/src/features/treemap/treeModel.ts:69` `export function subtreeSums(`. Children are stored in CSR form (one flat `childList` plus a `childStart` offset per node) instead of 100k small JS arrays.

> *"I store the tree as flat typed arrays in DFS order, so subtrees are ranges and skipping a folder is a single assignment."*

## 4. The squarified treemap

A treemap divides a rectangle so that each item's area is proportional to its value. *Squarified* (Bruls, Huijsing & van Wijk) keeps tiles close to square. It lays items out in rows along the shorter side, and adds the next item to the current row only while that improves the row's worst aspect ratio.

- `web/src/features/treemap/layout.ts:57` `export function squarify(`. The inner `while` computes `max(side²·max/sum², sum²/(side²·min))`, which is the worst aspect ratio if the row grows, and stops when it gets worse.
- `web/src/features/treemap/layout.ts:128` `export function layoutTreemap(` recurses through folders, reserving a header strip for labels.
- Children are sorted by size **once** (`web/src/features/treemap/treeModel.ts:86` `export function sortChildrenBySize(`, using day-1 sizes) and that order is reused for every snapshot. Tiles therefore don't jump while you scrub, and the eye can follow the infection.

I wrote it by hand rather than using `d3-hierarchy`, because d3 creates one JS object per node, while this version works on the typed arrays the worker already has. Laying out 100k nodes takes ~4 ms. A unit test checks that every child fits inside its parent and that areas are proportional (`web/src/features/treemap/layout.test.ts`).

> *"Squarify greedily grows a row while the worst aspect ratio improves; I run it over typed arrays in a worker, so 100k nodes take about 4 ms."*

## 5. Web Workers, Comlink and transferables

A Web Worker is a second JavaScript thread with no DOM. It talks to the page through `postMessage`. **Comlink** wraps that in a proxy, so you `await api.layout(...)` as if it were a normal async function.

- The service: `web/src/features/treemap/layoutApi.ts:14` `export function createLayoutApi(`.
- The worker just exposes it: `web/src/features/treemap/layout.worker.ts:5` `Comlink.expose(createLayoutApi());`.
- **Transferables:** normally `postMessage` *copies* data (structured clone). `Comlink.transfer(value, [buffer])` *moves* the `ArrayBuffer` instead: zero-copy, and the sender can no longer use it. See `web/src/features/treemap/layoutApi.ts:63` `Comlink.transfer({ rects, layoutMs }`.
- Because the API is a plain factory, the perf lab can run *the same code* on the main thread over a `MessageChannel`: `web/src/features/treemap/layoutApi.ts:76` `export function mainThreadEndpoint(`.

What the lab measured: on a fast CPU the worker barely changes anything at 100k, because decode (12 ms) and layout (4 ms) already fit in a frame. On a 4× slower CPU the main-thread version produces long tasks; the worker version produces none and halves latency.

> *"The worker isn't magic; I measured it. On a fast machine it's nearly free; on a slow one it's the difference between jank and none."*

## 6. Race conditions: latest-wins tokens

Scrubbing fires many "show day N" requests, and they can finish out of order. Without care, a slow day-5 response could paint *over* day 9.

`web/src/features/treemap/TreemapController.ts:197` `async showSnapshot(` increments a counter before awaiting (`web/src/features/treemap/TreemapController.ts:199` `const token = ++this.requestToken`). When the work finishes, it only paints if its token is still the latest. Older results are simply dropped.

> *"Every async request takes a ticket; only the newest ticket may touch the screen."*

## 7. Keeping 100k items out of React state

Putting a 100k array in `useState` would mean React compares and re-renders on every change. It would also tempt you to render 100k elements. Instead:

- **A plain object owns the data.** `TreemapController` is a class, created once per provider with `useState(() => new TreemapController(...))` (`web/src/features/treemap/TreemapContext.tsx:23` `const [controller] = useState(`). The lazy initializer runs once; the setter is never used. It's a stable instance, not state that changes.
- **React renders the canvases once.** Everything after that (draw, hover, zoom tween) happens inside `TreemapEngine`, without re-rendering.
- **Small UI state lives in Zustand** (`web/src/stores/timeline.ts:26` `export const useTimelineStore = create`). Components subscribe with selectors such as `useTimelineStore((s) => s.selectedSnapshotId)`, so they re-render only when *that* value changes.
- **Reading without subscribing.** Inside an effect, `useReplayStore.getState().active` reads the current value without making the effect depend on it (`web/src/features/treemap/TreemapView.tsx:101` `const transition = useReplayStore.getState().active`).

> *"React holds IDs and selections; the controller holds typed arrays in refs and a worker; React never sees the 100k items."*

## 8. `useEffect`, its dependency array, and cleanup

An effect runs *after* React has updated the DOM. The dependency array says when to re-run it: `[]` means once after mount, `[a, b]` means whenever `a` or `b` changes. The function it returns is the **cleanup**, which runs before the next run and on unmount.

- `web/src/features/treemap/TreemapView.tsx:51` `// Create the engine once per mounted canvas set.` The engine needs real `<canvas>` elements, which only exist after render, so it is created in an effect. The cleanup disconnects the `ResizeObserver` and destroys the engine. Without cleanup you would leak observers and animation frames.
- `web/src/features/treemap/TreemapView.tsx:111` `engineRef.current?.setColourMode(colourMode);` is a tiny effect that syncs one value to the engine. Changing the colour mode recolours without re-running layout (CLAUDE.md §8).
- **StrictMode** in development mounts, unmounts and mounts again, to catch missing cleanups. `dispose()` therefore resets the controller completely, and the worker starts lazily on next use: `web/src/features/treemap/TreemapContext.tsx:42` `useEffect(() => () => controller.dispose(), [controller]);`.

> *"Effects synchronize React with things outside React (canvases, workers, observers); the dependency array says when to re-sync and the cleanup undoes the previous sync."*

## 9. Memoization: `useMemo` and `useCallback`

`useMemo(fn, deps)` caches a computed value until `deps` change. `useCallback(fn, deps)` caches a function identity, which matters when that function is a dependency of an effect or a prop of a memoized child.

- `web/src/features/lab/SvgTreemap.tsx` uses `useMemo` so the expensive decode + layout runs only when the snapshot or size changes, not on unrelated re-renders.
- `web/src/features/lab/LabPage.tsx` uses `useCallback` for `onSvgPainted`, because it's a dependency of the child's `useEffect`. A new function every render would re-fire that effect.

I mostly *don't* memoize: most components are cheap and only re-render when their store selector changes. Memoize when you've measured a cost, or when identity matters.

> *"I memoize when I can name the cost or the identity problem, not by default."*

## 10. Canvas rendering: device pixels, batching, level of detail

- **Device pixel ratio.** On a 2× screen, a 1000-px-wide canvas needs 2000 real pixels, or it looks blurry. The engine sizes the backing store by `devicePixelRatio` and scales the context (`web/src/features/treemap/TreemapEngine.ts:168` `const dpr = Math.min(window.devicePixelRatio || 1, 2);`).
- **Batching by colour.** Changing `fillStyle` is costly, so the draw loop first *collects* rectangles with a (layer, colour) key. `web/src/features/treemap/TreemapEngine.ts:541` `private flushBatches(` then sorts them with a **counting sort** (O(n + k): 40 layers × 28 colours = 1,120 possible keys) and fills each colour group in one run. Layers keep parents under children.
- **Level of detail.** Leaves under 2 px aren't drawn individually; their folder is filled once with an aggregate colour (the share of encrypted files, for example). Folders under 5 px become a single block. Threshold: `web/src/features/treemap/TreemapEngine.ts:53` `export const MIN_LEAF_PX = 2;`. Going from 1.5 to 2 px took the 100k draw from 18.9 ms to 8.2 ms.
- **Measure, don't guess:** batching into `Path2D` per colour sounds faster but measured 2–3× *slower* than `fillRect` in Chromium.
- **Three stacked canvases:** main, fade (cross-fade between snapshots via CSS opacity) and fx (pulse, hover outline). Animations never force a full treemap redraw.

> *"Canvas draws only what's visible, batched by colour, and anything smaller than two pixels is drawn as its folder's aggregate."*

## 11. Hit-testing with a uniform grid

The canvas has no DOM elements to hover, so the engine must answer "which rectangle is under the pointer?" A linear scan of 14k rectangles on every mouse move is wasteful.

`web/src/features/treemap/hitGrid.ts:53` `export function buildHitGrid(` divides the canvas into 64×64 buckets and lists each rectangle in every bucket it overlaps. `web/src/features/treemap/hitGrid.ts:110` `export function hitTest(grid: HitGrid` looks only at the pointer's bucket, scanning backwards so the last-drawn (top-most) item wins. The p95 is 0.1 ms. A test compares it with a brute-force scan on 5,000 random points (`web/src/features/treemap/hitGrid.test.ts:23` `hitTestBruteForce(items, px, py)`).

A uniform grid beats a quadtree here, because treemap rectangles are spread evenly across the canvas.

> *"Spatial index: bucket the rectangles once per frame, then each hover checks one bucket instead of everything."*

## 12. Imperative escape hatches: refs and `useImperativeHandle`

The tooltip moves on every pointer move. Re-rendering React 60 times a second for that would be wasteful. `web/src/features/treemap/TreemapTooltip.tsx:36` `useImperativeHandle(` gives the parent a `show(id, x, y)` method, and the tooltip updates its own DOM (text and `transform`) directly. The lab's FPS counter does the same (`web/src/features/lab/FpsCounter.tsx:16` `valueRef.current.textContent`).

Use this sparingly: it's for high-frequency visual updates, not for app state.

> *"For 60 Hz visual updates I write to the DOM through a ref; React state is for things that should re-render."*

## 13. Apollo Client cache normalization

Apollo stores query results in a normalized cache. Each object with an identity is stored once under a key like `Snapshot:18`, and queries hold references to it. Update one place, and every query showing it updates.

`web/src/app/apollo.ts:15` `typePolicies: {` covers several cases:

- `Snapshot: { keyFields: ['id'] }` is the default identity, made explicit.
- `TreeBlob: { keyFields: ['snapshotId'] }`: blobs have no `id`, so another field is the key.
- `keyFields: []` makes **singletons** (`TreeStructure`, `PatientZero`): there's exactly one.
- `FileNode` has *no* id on purpose: the same file differs per snapshot, so it's stored inside its parent instead of being merged wrongly.
- **Cache redirect:** `web/src/app/apollo.ts:31` `toReference({ __typename: 'TreeBlob'`. If `tree(snapshotId: "5")` isn't in the cache under that query, the read function points it at `TreeBlob:5`, which may already be there from a prefetch.
- **Pagination:** `web/src/app/apollo.ts:23` `relayStylePagination(['status'])` merges pages of `files` into one list. `['status']` means "a different status filter is a different list".

> *"Normalization stores each entity once; type policies tell Apollo how to identify things that don't have an `id`, and how to merge pages."*

## 14. GraphQL codegen and typed documents

`npm run codegen` reads `web/schema.graphql` (exported from Strawberry by `python -m api.export_schema`) and the documents in `web/src/graphql/documents.ts`, and generates TypeScript types. `useQuery(RESTORE_PREVIEW_QUERY)` is then fully typed: if the schema renames a field, `npm run typecheck` fails. The generated files are committed, so type-checking works without a running API.

One gotcha found the hard way: Prettier reformatted the GraphQL strings, which changed codegen's string keys and turned the result types into `any`. Run codegen *after* formatting (`make format` does both).

> *"The schema is the contract: codegen turns it into TypeScript types, so a breaking API change is a compile error, not a runtime surprise."*

## 15. Cursor pagination (server side)

`SnapshotDiff.files(status, first, after)` follows the Relay connection shape: `edges { cursor node }` plus `pageInfo { hasNextPage endCursor }`. Cursors are opaque base64 strings of `offset:N` (`api/schema/queries.py:43` `def encode_cursor(`). Offsets are safe here because snapshots are immutable. On live data you'd encode a stable sort key instead. The client asks for more on scroll (`web/src/features/diff/DiffPanel.tsx:102` `fetchMore({`).

> *"The cursor is opaque to the client, so the server can change how it pages without breaking anyone."*

## 16. Accessibility patterns

- **Slider:** the timeline is a single `role="slider"` with `aria-valuemin/max/now` and a readable `aria-valuetext` such as "Day 22, Dec 3: 45,109 files encrypted" (`web/src/features/timeline/Timeline.tsx:175` `role="slider"`). The keys (arrows, PageUp/Down, Home/End) live in `web/src/features/timeline/Timeline.tsx:75` `const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {`. Pointer capture keeps a drag working outside the element (`web/src/features/timeline/Timeline.tsx:61` `setPointerCapture`).
- **Tabs with roving focus:** only the active tab is in the Tab order, and arrows move between tabs (`web/src/design-system/Tabs.tsx:37` `if (e.key === 'ArrowRight')`).
- **Tree with `aria-activedescendant`:** the folder list keeps focus on the container and tells screen readers which row is active, which works with virtualization because off-screen rows don't exist (`web/src/features/treemap/FolderTree.tsx:174` `aria-activedescendant=`).
- **Virtualization:** `react-window` renders only the visible rows of a long list (`web/src/features/treemap/FolderTree.tsx:34` `<FixedSizeList`).
- **Contrast** is computed by `web/scripts/contrast.mjs` and checked in CI. It caught vermilion count text at 4.00:1, now 5.27:1.

> *"The canvas is the picture; the folder list is the accessible equivalent, and everything works from the keyboard."*

## 17. Design tokens and theming

Every colour, space, radius and font is a CSS custom property in `web/src/design-system/tokens.css`. Components use `var(--ink)`, never hex. The dark theme simply redefines the same names under `[data-theme='dark']` (`web/src/design-system/tokens.css:125` `[data-theme='dark'] {`). The canvas reads tokens with `getComputedStyle` when the theme changes, so it follows the same system. Motion respects `prefers-reduced-motion` (`web/src/design-system/global.css:57` `prefers-reduced-motion`).

> *"Tokens make the design system visible: themes are just a second set of values for the same names."*

## 18. Testing strategy

- **Pure logic first (Vitest):** layout invariants, hit-grid vs brute force, base64 round-trips (including the exact bytes Python produces), colour scales, stores.
- **Components with `MockedProvider`:** panels are tested in loading, error, empty and data states with the *real* cache (`createCache()`), so type policies are exercised too (`web/src/features/casefile/CaseSummary.test.tsx:11` `<MockedProvider`).
- **E2E (Playwright):** the demo story from day 1 to 30, keyboard-only use, every tab, replay and pagination.
- **Visual regression:** `web/e2e/visual.spec.ts:8` `toHaveScreenshot(` compares pixels against a committed baseline, with animations off.
- **Python:** pytest checks the generator (determinism, no encryption before the attack, monotonic spread) and that the forensics **find** what the generator planted.

> *"I test the risky logic directly, components through their states, and the whole story end to end, plus screenshots so a CSS change can't silently break the look."*

## 19. Measuring performance

- **Frame timing:** record the gaps between `requestAnimationFrame` callbacks while scrubbing (`web/src/lib/perf.ts:66` `export async function measureFrames(`). 16.7 ms means 60 fps.
- **Long tasks:** `PerformanceObserver` with type `longtask` reports any main-thread task over 50 ms (`web/src/lib/perf.ts:133` `obs.observe({ type: 'longtask'`).
- **CPU profiles** (via the Chrome DevTools Protocol) showed that the draw was rasterization, not JavaScript.
- **CPU throttling** (`PZ_CPU_THROTTLE=4`) emulates a slower laptop.
- Always measure the **production build**: development React adds checks users never pay for.

> *"Before optimizing I profile; three of my 'obvious' fixes turned out wrong or unnecessary once measured."*

## 20. The forensics (API)

- **Patient zero:** find the first snapshot with any encrypted file, take the files that became encrypted in it, and pick the earliest `modified_at`. The process comes from the EDR-style `file_events` log, not from the generator's answer key (`api/services/forensics.py:120` `def patient_zero(`).
- **Last clean snapshot:** the latest snapshot before that one (`api/services/forensics.py:100` `def last_clean_snapshot(`).
- **Restore preview:** recovered = encrypted now ∧ present then ∧ not encrypted then. Lost = files modified or added after the target that are still healthy. *Created-after-and-encrypted* = encrypted now but absent then. A test proves recovered + created-after = encrypted now (`api/services/forensics.py:181` `def restore_preview(`).
- **Spread** (in the generator) is a logistic curve over a breadth-first ranking of folders (`generator/activity.py:52` `def spread_fraction(`, `generator/activity.py:150` `def _folder_ranks(`).

---

## 20 interview questions, with answers

**1. Why Canvas and not SVG for the treemap?**
SVG creates a DOM node per rectangle. The browser must lay out, style and hit-test 100k nodes, and React must reconcile them. In my lab, SVG took ~0.6 s per snapshot with 10 long tasks; Canvas took 26 ms with none. Canvas is just pixels, so I add my own hit-testing and an accessible folder list.

**2. Why put layout in a Web Worker if it only takes 4 ms?**
On my desktop, the worker barely matters, and I measured that. With the CPU throttled 4×, the main-thread version shows long tasks and doubles per-snapshot latency, while the worker version stays free of long tasks. Users' laptops are slower than mine, so it's cheap insurance.

**3. How do you avoid copying 100k-element arrays between threads?**
Transferables. `Comlink.transfer(value, [buffer])` moves the `ArrayBuffer` to the other thread in constant time, and the sender's copy becomes unusable. Structured clone would copy every byte.

**4. Where does the 100k data live if not in React state?**
In a `TreemapController` instance (created once via `useState(() => new …)`) and in the worker. React state holds only the selected day, zoom path and colour mode. React renders the canvases once; the engine redraws without React.

**5. What happens if you scrub faster than snapshots load?**
Each `showSnapshot` takes a token; only the newest may paint, and stale results are dropped. A 16-entry layout cache and idle-time prefetch of neighbouring days make going back and forth instant.

**6. How does hover work on a canvas?**
During each draw, I record the screen rectangles of what's drawn and bucket them into a 64×64 grid. On pointer move, I check only the pointer's bucket, top-most first. That's 0.1 ms at p95, and a test compares it with brute force.

**7. Explain the squarified algorithm.**
Lay items, largest first, in rows along the shorter side of the remaining rectangle. Keep adding to the row while the worst aspect ratio in the row improves. When it would get worse, fix the row and continue in the leftover rectangle.

**8. Why did you write squarify yourself instead of using d3?**
d3-hierarchy builds one JS object per node, but I already have typed arrays in the worker. My version works on them directly, takes ~4 ms for 100k nodes, and its output is a transferable `Float32Array`. I still unit-test it against the treemap invariants.

**9. Why not return the treemap as normal GraphQL objects?**
109k objects would be roughly 15 MB of JSON per snapshot and 109k normalized cache entries. Base64 typed columns are 0.96 MB gzipped and decode as memory views. The cost is a non-self-describing payload, which is acceptable for one bulk view. Everything else uses normal typed GraphQL.

**10. What is Apollo cache normalization, and where did it matter?**
Each entity is stored once under a key such as `Snapshot:18`, and queries reference it. I set `keyFields` for types without `id` (`TreeBlob` by `snapshotId`), made singletons with `keyFields: []`, deliberately left `FileNode` unnormalized, and used `relayStylePagination` to merge diff pages per status filter.

**11. What does the dependency array of `useEffect` do? Give an example where getting it wrong would be a bug.**
It lists the values the effect reads that should re-run it. In `TreemapView`, the snapshot effect depends on `selectedSnapshotId`. If I added `replayActive` too, toggling replay would reload the snapshot. So I read replay with `getState()` instead of subscribing to it.

**12. Why does `dispose()` reset everything instead of just terminating the worker?**
React StrictMode mounts, unmounts and remounts in development. If dispose only killed the worker, the second mount would use a dead controller. Now the worker starts lazily on the next call, so the remount works.

**13. How did you make the treemap accessible?**
There's a keyboard folder list (`role="tree"`, `aria-activedescendant`, virtualized) that zooms the canvas. The timeline is an ARIA slider with readable value text. Colour is never the only signal: counts are written next to folder names. Contrast is checked in CI.

**14. What's level of detail, and how did you choose 2 px?**
Don't draw what the eye can't resolve. Leaves under the threshold are folded into their folder's aggregate colour. I A/B tested 1.5 vs 2 px at 100k: draw time went from 18.9 to 8.2 ms, and screenshots looked the same.

**15. How do you measure "60 fps"?**
I record `requestAnimationFrame` intervals during a scripted 5-second scrub of the production build, and report p50/p95/max. I also count `longtask` entries over 50 ms. At 100k: 16.7 / 16.8 / 16.8 ms, and zero long tasks.

**16. Tell me about a performance assumption that turned out to be wrong.**
Three of them. `Path2D` per colour was slower than `fillRect`. The worker barely mattered on a fast CPU. A "9.5 s load" was really a race with the API's cache warm-up, which I fixed by adding a `/ready` endpoint.

**17. How do you know the forensics are correct?**
The generator plants a known attack and records the truth in `attack_meta`. The API ignores that table and detects from the data. pytest then checks the detected patient zero, actor, time and last clean snapshot against the truth. It also checks that recovered + created-after = encrypted now.

**18. Why is the restore recommendation day 18 and not day 19?**
Day 19's snapshot (taken at 23:00) already contains 1,153 encrypted files; the first one was written at 04:12 that morning. Day 18 is the latest snapshot with zero encrypted files. Restoring an earlier clean day would only lose more legitimate work.

**19. How do your tests handle the GraphQL layer?**
Panels are rendered with `MockedProvider` and the real cache factory. Mocks include `__typename`, so the type policies run as in production. E2E tests run against the real API.

**20. What would you change for real production data?**
- Stream tree columns as binary (`application/octet-stream`) instead of base64, to save 33%.
- Use keyset cursors instead of offsets, since live data changes.
- Make OffscreenCanvas rendering in the worker an option.
- Add a server-side tile pyramid for millions of files.
- Add auth and per-tenant isolation.
