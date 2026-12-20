import { randomTree } from '../../test/fixtures';
import { contentInset, layoutTreemap, squarify } from './layout';
import type { Inset } from './layout';
import { sortChildrenBySize, subtreeSums } from './treeModel';

const EPS = 0.01;

describe('squarify', () => {
  it('fills the rectangle exactly with areas proportional to values', () => {
    const areas = Float64Array.from([6, 6, 4, 3, 2, 2, 1]);
    const total = areas.reduce((a, b) => a + b, 0);
    const W = 6;
    const H = 4;
    const scaled = areas.map((a) => (a * W * H) / total);
    const ids = Int32Array.from(areas.map((_, i) => i));
    const out = new Float32Array(areas.length * 4);
    squarify(ids, scaled, areas.length, 0, 0, W, H, out);
    let sum = 0;
    for (let i = 0; i < areas.length; i += 1) {
      const w = out[i * 4 + 2] ?? 0;
      const h = out[i * 4 + 3] ?? 0;
      sum += w * h;
      expect(w * h).toBeCloseTo(scaled[i] ?? 0, 3);
    }
    expect(sum).toBeCloseTo(W * H, 3);
  });
});

describe('layoutTreemap invariants', () => {
  const tree = randomTree(120, 3000, 7);
  const { model } = tree;
  const sums = subtreeSums(model, tree.size);
  sortChildrenBySize(model, sums);
  const W = 1200;
  const H = 700;
  const rects = layoutTreemap(model, sums, 0, W, H);
  const inset: Inset = { x: 0, y: 0, w: 0, h: 0 };

  it('places every child inside its parent content rectangle', () => {
    for (let i = 1; i < model.count; i += 1) {
      const w = rects[i * 4 + 2] ?? 0;
      if (w <= 0) continue;
      const p = model.parent[i] ?? 0;
      const po = p * 4;
      contentInset(model.depth[p] ?? 0, rects[po + 2] ?? 0, rects[po + 3] ?? 0, inset);
      const cx = (rects[po] ?? 0) + inset.x;
      const cy = (rects[po + 1] ?? 0) + inset.y;
      expect(rects[i * 4]).toBeGreaterThanOrEqual(cx - EPS);
      expect(rects[i * 4 + 1]).toBeGreaterThanOrEqual(cy - EPS);
      expect((rects[i * 4] ?? 0) + w).toBeLessThanOrEqual(cx + inset.w + EPS);
      expect((rects[i * 4 + 1] ?? 0) + (rects[i * 4 + 3] ?? 0)).toBeLessThanOrEqual(
        cy + inset.h + EPS,
      );
    }
  });

  it('gives siblings areas proportional to their byte totals', () => {
    for (let p = 0; p < model.count; p += 1) {
      if (!model.isDir[p]) continue;
      const kids = Array.from(
        model.childList.subarray(model.childStart[p] ?? 0, model.childStart[p + 1] ?? 0),
      ).filter((k) => (sums[k] ?? 0) > 0 && (rects[k * 4 + 2] ?? 0) > 0);
      if (kids.length < 2) continue;
      const area = (k: number) => (rects[k * 4 + 2] ?? 0) * (rects[k * 4 + 3] ?? 0);
      const totalArea = kids.reduce((a, k) => a + area(k), 0);
      const totalSum = kids.reduce((a, k) => a + (sums[k] ?? 0), 0);
      for (const k of kids) {
        expect(area(k) / totalArea).toBeCloseTo((sums[k] ?? 0) / totalSum, 3);
      }
    }
  });

  it('keeps siblings from overlapping', () => {
    const kids = Array.from(
      model.childList.subarray(model.childStart[0] ?? 0, model.childStart[1] ?? 0),
    );
    for (let a = 0; a < kids.length; a += 1) {
      for (let b = a + 1; b < kids.length; b += 1) {
        const ra = (kids[a] ?? 0) * 4;
        const rb = (kids[b] ?? 0) * 4;
        const overlapX =
          Math.min(
            (rects[ra] ?? 0) + (rects[ra + 2] ?? 0),
            (rects[rb] ?? 0) + (rects[rb + 2] ?? 0),
          ) - Math.max(rects[ra] ?? 0, rects[rb] ?? 0);
        const overlapY =
          Math.min(
            (rects[ra + 1] ?? 0) + (rects[ra + 3] ?? 0),
            (rects[rb + 1] ?? 0) + (rects[rb + 3] ?? 0),
          ) - Math.max(rects[ra + 1] ?? 0, rects[rb + 1] ?? 0);
        expect(overlapX <= EPS || overlapY <= EPS).toBe(true);
      }
    }
  });

  it('lays out only the zoom root subtree', () => {
    const folder = Array.from({ length: model.count }, (_, i) => i).find(
      (i) => i > 0 && model.isDir[i] && (model.subtreeEnd[i] ?? 0) - i > 20,
    );
    expect(folder).toBeDefined();
    const sub = layoutTreemap(model, sums, folder ?? 1, 400, 300);
    expect(sub[(folder ?? 1) * 4 + 2]).toBe(400);
    expect(sub[2]).toBe(0);
    let laidOut = 0;
    for (let i = 0; i < model.count; i += 1) if ((sub[i * 4 + 2] ?? 0) > 0) laidOut += 1;
    expect(laidOut).toBeLessThanOrEqual((model.subtreeEnd[folder ?? 1] ?? 0) - (folder ?? 1));
  });

  it('lays out 100k nodes within the 150 ms budget', () => {
    const big = randomTree(3500, 100_000, 11, 8);
    const bigSums = subtreeSums(big.model, big.size);
    sortChildrenBySize(big.model, bigSums);
    layoutTreemap(big.model, bigSums, 0, 1000, 640);
    const t0 = performance.now();
    layoutTreemap(big.model, bigSums, 0, 1000, 640);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(150);
  });
});
