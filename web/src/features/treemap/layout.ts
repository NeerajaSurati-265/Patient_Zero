/**
 * Squarified treemap layout (Bruls, Huizing & van Wijk, 2000) over typed arrays.
 *
 * Output: Float32Array of [x, y, w, h] per node id. Nodes outside the laid-out
 * subtree, or with zero size, get w = h = 0.
 */
import type { TreeModel } from './treeModel';

export const HEADER_H = 16;
export const HEADER_MIN_W = 64;
export const HEADER_MIN_H = 44;

export interface Inset {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Padding and label strip inside a folder, in layout pixels. Shared by layout and renderer. */
export function contentInset(relDepth: number, w: number, h: number, out: Inset): Inset {
  if (relDepth === 0) {
    out.x = 0;
    out.y = 0;
    out.w = w;
    out.h = h;
    return out;
  }
  const pad = relDepth === 1 ? 3 : w > 24 && h > 24 ? 2 : 1;
  const header = w >= HEADER_MIN_W && h >= HEADER_MIN_H ? HEADER_H : 0;
  out.x = pad;
  out.y = header > 0 ? header : pad;
  out.w = Math.max(0, w - pad * 2);
  out.h = Math.max(0, h - out.y - pad);
  return out;
}

export function hasHeader(relDepth: number, w: number, h: number): boolean {
  return relDepth > 0 && w >= HEADER_MIN_W && h >= HEADER_MIN_H;
}

interface Scratch {
  ids: Int32Array;
  areas: Float64Array;
}

function makeScratch(model: TreeModel): Scratch {
  let max = 1;
  for (let p = 0; p < model.count; p += 1) {
    const n = (model.childStart[p + 1] ?? 0) - (model.childStart[p] ?? 0);
    if (n > max) max = n;
  }
  return { ids: new Int32Array(max), areas: new Float64Array(max) };
}

/** Lay out `n` items with the given areas into rect (x, y, w, h), writing into `out`. */
export function squarify(
  ids: Int32Array,
  areas: Float64Array,
  n: number,
  x0: number,
  y0: number,
  w0: number,
  h0: number,
  out: Float32Array,
): void {
  let x = x0;
  let y = y0;
  let w = w0;
  let h = h0;
  let i = 0;
  while (i < n) {
    const short = Math.min(w, h);
    const side2 = short * short;
    let rowSum = 0;
    let rowMin = Infinity;
    let rowMax = 0;
    let worst = Infinity;
    let j = i;
    while (j < n) {
      const a = areas[j] ?? 0;
      const sum = rowSum + a;
      const mn = Math.min(rowMin, a);
      const mx = Math.max(rowMax, a);
      const s2 = sum * sum;
      const ratio = Math.max((side2 * mx) / s2, s2 / (side2 * mn));
      if (j > i && ratio > worst) break;
      rowSum = sum;
      rowMin = mn;
      rowMax = mx;
      worst = ratio;
      j += 1;
    }
    const last = j === n;
    if (w >= h) {
      const colW = last ? w : h > 0 ? rowSum / h : 0;
      let yy = y;
      for (let k = i; k < j; k += 1) {
        const hk = k === j - 1 ? y + h - yy : colW > 0 ? (areas[k] ?? 0) / colW : 0;
        const o = (ids[k] ?? 0) * 4;
        out[o] = x;
        out[o + 1] = yy;
        out[o + 2] = colW;
        out[o + 3] = hk;
        yy += hk;
      }
      x += colW;
      w -= colW;
    } else {
      const rowH = last ? h : w > 0 ? rowSum / w : 0;
      let xx = x;
      for (let k = i; k < j; k += 1) {
        const wk = k === j - 1 ? x + w - xx : rowH > 0 ? (areas[k] ?? 0) / rowH : 0;
        const o = (ids[k] ?? 0) * 4;
        out[o] = xx;
        out[o + 1] = y;
        out[o + 2] = wk;
        out[o + 3] = rowH;
        xx += wk;
      }
      y += rowH;
      h -= rowH;
    }
    i = j;
  }
}

export function layoutTreemap(
  model: TreeModel,
  sums: Float64Array,
  rootId: number,
  width: number,
  height: number,
  out: Float32Array = new Float32Array(model.count * 4),
): Float32Array {
  out.fill(0);
  const scratch = makeScratch(model);
  const inset: Inset = { x: 0, y: 0, w: 0, h: 0 };
  const rootDepth = model.depth[rootId] ?? 0;
  const ro = rootId * 4;
  out[ro] = 0;
  out[ro + 1] = 0;
  out[ro + 2] = width;
  out[ro + 3] = height;

  const end = model.subtreeEnd[rootId] ?? rootId + 1;
  // DFS order guarantees a folder's rect is written before its children are visited.
  for (let node = rootId; node < end; node += 1) {
    if (!model.isDir[node]) continue;
    const o = node * 4;
    const w = out[o + 2] ?? 0;
    const h = out[o + 3] ?? 0;
    const total = sums[node] ?? 0;
    if (w <= 0 || h <= 0 || total <= 0) continue;
    contentInset((model.depth[node] ?? 0) - rootDepth, w, h, inset);
    if (inset.w <= 0 || inset.h <= 0) continue;
    const start = model.childStart[node] ?? 0;
    const stop = model.childStart[node + 1] ?? 0;
    let n = 0;
    for (let c = start; c < stop; c += 1) {
      const child = model.childList[c] ?? 0;
      const s = sums[child] ?? 0;
      if (s > 0) {
        scratch.ids[n] = child;
        scratch.areas[n] = s;
        n += 1;
      }
    }
    if (n === 0) continue;
    const scale = (inset.w * inset.h) / total;
    for (let k = 0; k < n; k += 1) scratch.areas[k] = (scratch.areas[k] ?? 0) * scale;
    squarify(
      scratch.ids,
      scratch.areas,
      n,
      (out[o] ?? 0) + inset.x,
      (out[o + 1] ?? 0) + inset.y,
      inset.w,
      inset.h,
      out,
    );
  }
  return out;
}
