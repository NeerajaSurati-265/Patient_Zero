import { randomTree } from '../../test/fixtures';
import { ancestorsOf, isAncestor, sortChildrenBySize, subtreeSums } from './treeModel';

describe('treeModel', () => {
  const tree = randomTree(60, 800, 3);
  const { model } = tree;

  it('computes depth and CSR children consistent with parent[]', () => {
    for (let i = 1; i < model.count; i += 1) {
      const p = model.parent[i] ?? 0;
      expect(model.depth[i]).toBe((model.depth[p] ?? 0) + 1);
      const kids = Array.from(
        model.childList.subarray(model.childStart[p] ?? 0, model.childStart[p + 1] ?? 0),
      );
      expect(kids).toContain(i);
    }
  });

  it('subtreeEnd gives contiguous DFS ranges', () => {
    for (let i = 0; i < model.count; i += 1) {
      const end = model.subtreeEnd[i] ?? 0;
      for (let j = i + 1; j < end; j += 1) {
        expect(isAncestor(model, i, j)).toBe(true);
        expect(ancestorsOf(model, j)).toContain(i);
      }
    }
  });

  it('subtree sums equal the sum of descendant files', () => {
    const sums = subtreeSums(model, tree.size);
    for (let i = 0; i < model.count; i += 1) {
      let expected = 0;
      for (let j = i; j < (model.subtreeEnd[i] ?? 0); j += 1) {
        if (!model.isDir[j]) expected += tree.size[j] ?? 0;
      }
      expect(sums[i]).toBeCloseTo(expected, 3);
    }
  });

  it('sorts children largest first', () => {
    const sums = subtreeSums(model, tree.size);
    sortChildrenBySize(model, sums);
    for (let p = 0; p < model.count; p += 1) {
      const kids = Array.from(
        model.childList.subarray(model.childStart[p] ?? 0, model.childStart[p + 1] ?? 0),
      );
      for (let k = 1; k < kids.length; k += 1) {
        expect(sums[kids[k - 1] ?? 0] ?? 0).toBeGreaterThanOrEqual(sums[kids[k] ?? 0] ?? 0);
      }
    }
  });
});
