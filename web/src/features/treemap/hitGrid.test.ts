import { rng } from '../../test/fixtures';
import { buildHitGrid, createHitItems, hitTest, hitTestBruteForce, pushHitItem } from './hitGrid';

describe('uniform-grid hit testing', () => {
  it('matches a brute-force scan on random points', () => {
    const r = rng(42);
    const W = 1000;
    const H = 600;
    const items = createHitItems(5000);
    // A grid of non-overlapping cells plus some overlapping "header" strips on top.
    for (let i = 0; i < 4000; i += 1) {
      const x = r() * W;
      const y = r() * H;
      pushHitItem(items, i, x, y, 1 + r() * 30, 1 + r() * 30);
    }
    for (let i = 0; i < 200; i += 1) {
      pushHitItem(items, 10_000 + i, r() * W, r() * H, 80 + r() * 200, 16);
    }
    const grid = buildHitGrid(items, W, H, 64, 64);
    for (let k = 0; k < 5000; k += 1) {
      const px = r() * W;
      const py = r() * H;
      expect(hitTest(grid, px, py)).toBe(hitTestBruteForce(items, px, py));
    }
  });

  it('returns -1 outside the canvas and on empty space', () => {
    const items = createHitItems(4);
    pushHitItem(items, 7, 10, 10, 20, 20);
    const grid = buildHitGrid(items, 100, 100);
    expect(hitTest(grid, 15, 15)).toBe(7);
    expect(hitTest(grid, 50, 50)).toBe(-1);
    expect(hitTest(grid, -5, 15)).toBe(-1);
    expect(hitTest(grid, 105, 15)).toBe(-1);
  });

  it('answers a hit test in well under 1 ms', () => {
    const r = rng(5);
    const items = createHitItems(60_000);
    for (let i = 0; i < 60_000; i += 1) pushHitItem(items, i, r() * 1200, r() * 700, 3, 3);
    const grid = buildHitGrid(items, 1200, 700);
    const t0 = performance.now();
    for (let k = 0; k < 1000; k += 1) hitTest(grid, r() * 1200, r() * 700);
    expect((performance.now() - t0) / 1000).toBeLessThan(1);
  });
});
