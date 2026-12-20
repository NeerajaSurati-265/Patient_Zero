/**
 * Uniform-grid spatial index for hover hit-testing.
 *
 * The canvas is split into cols × rows buckets. Each drawn item is listed in
 * every bucket it overlaps (stored CSR-style). A hit test only scans the one
 * bucket under the pointer instead of every rectangle on screen.
 */
export interface HitItems {
  count: number;
  ids: Int32Array;
  rects: Float32Array; // x, y, w, h in CSS pixels
}

export interface HitGrid {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  start: Int32Array;
  items: Int32Array;
  source: HitItems;
}

export function createHitItems(capacity: number): HitItems {
  return { count: 0, ids: new Int32Array(capacity), rects: new Float32Array(capacity * 4) };
}

export function pushHitItem(
  items: HitItems,
  id: number,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  if (items.count >= items.ids.length) return;
  const i = items.count;
  items.ids[i] = id;
  const o = i * 4;
  items.rects[o] = x;
  items.rects[o + 1] = y;
  items.rects[o + 2] = w;
  items.rects[o + 3] = h;
  items.count = i + 1;
}

function cellRange(v0: number, v1: number, size: number, n: number): [number, number] {
  const a = Math.max(0, Math.min(n - 1, Math.floor(v0 / size)));
  const b = Math.max(0, Math.min(n - 1, Math.floor(Math.max(v0, v1 - 1e-6) / size)));
  return [a, b];
}

export function buildHitGrid(
  source: HitItems,
  width: number,
  height: number,
  cols = 64,
  rows = 64,
): HitGrid {
  const cellW = Math.max(1, width / cols);
  const cellH = Math.max(1, height / rows);
  const cells = cols * rows;
  const counts = new Int32Array(cells + 1);
  const { rects } = source;

  for (let i = 0; i < source.count; i += 1) {
    const o = i * 4;
    const x = rects[o] ?? 0;
    const y = rects[o + 1] ?? 0;
    const [c0, c1] = cellRange(x, x + (rects[o + 2] ?? 0), cellW, cols);
    const [r0, r1] = cellRange(y, y + (rects[o + 3] ?? 0), cellH, rows);
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const cell = r * cols + c + 1;
        counts[cell] = (counts[cell] ?? 0) + 1;
      }
    }
  }
  for (let i = 1; i <= cells; i += 1) counts[i] = (counts[i] ?? 0) + (counts[i - 1] ?? 0);
  const start = counts.slice();
  const items = new Int32Array(counts[cells] ?? 0);
  const fill = counts.slice(0, cells);

  for (let i = 0; i < source.count; i += 1) {
    const o = i * 4;
    const x = rects[o] ?? 0;
    const y = rects[o + 1] ?? 0;
    const [c0, c1] = cellRange(x, x + (rects[o + 2] ?? 0), cellW, cols);
    const [r0, r1] = cellRange(y, y + (rects[o + 3] ?? 0), cellH, rows);
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const cell = r * cols + c;
        const slot = fill[cell] ?? 0;
        items[slot] = i;
        fill[cell] = slot + 1;
      }
    }
  }
  return { cols, rows, cellW, cellH, start, items, source };
}

function contains(rects: Float32Array, i: number, px: number, py: number): boolean {
  const o = i * 4;
  const x = rects[o] ?? 0;
  const y = rects[o + 1] ?? 0;
  return px >= x && py >= y && px < x + (rects[o + 2] ?? 0) && py < y + (rects[o + 3] ?? 0);
}

/** Returns the node id under (px, py), or -1. The last-drawn (topmost) item wins. */
export function hitTest(grid: HitGrid, px: number, py: number): number {
  const c = Math.floor(px / grid.cellW);
  const r = Math.floor(py / grid.cellH);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  const cell = r * grid.cols + c;
  const from = grid.start[cell] ?? 0;
  const to = grid.start[cell + 1] ?? 0;
  for (let k = to - 1; k >= from; k -= 1) {
    const i = grid.items[k] ?? 0;
    if (contains(grid.source.rects, i, px, py)) return grid.source.ids[i] ?? -1;
  }
  return -1;
}

/** Reference implementation used by tests: scan every item. */
export function hitTestBruteForce(source: HitItems, px: number, py: number): number {
  for (let i = source.count - 1; i >= 0; i -= 1) {
    if (contains(source.rects, i, px, py)) return source.ids[i] ?? -1;
  }
  return -1;
}
