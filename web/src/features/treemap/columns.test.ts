import { blobFor, randomTree } from '../../test/fixtures';
import { decodeBlob, STATUS } from './columns';

describe('decodeBlob + folder aggregates', () => {
  const tree = randomTree(30, 400, 9);
  const { model } = tree;

  it('decodes every column to the node count', () => {
    const cols = decodeBlob(model, blobFor(tree, 4));
    expect(cols.snapshotId).toBe(4);
    expect(cols.size).toHaveLength(model.count);
    expect(cols.status).toHaveLength(model.count);
    expect(cols.modifiedAt[1]).toBe(1796011927);
  });

  it('computes infected share per folder from file statuses', () => {
    const status = new Uint8Array(model.count);
    const files = Array.from({ length: model.count }, (_, i) => i).filter((i) => !model.isDir[i]);
    files.slice(0, 100).forEach((i) => (status[i] = STATUS.ENCRYPTED));
    const cols = decodeBlob(model, blobFor(tree, 1, status));
    expect(cols.fileCount[0]).toBe(files.length);
    expect(cols.encryptedCount[0]).toBe(100);
    expect(cols.infectedShare[0]).toBeCloseTo(100 / files.length, 5);
    for (let i = 0; i < model.count; i += 1) {
      expect(cols.infectedShare[i]).toBeGreaterThanOrEqual(0);
      expect(cols.infectedShare[i]).toBeLessThanOrEqual(1);
    }
  });

  it('rejects a blob that does not match the structure', () => {
    const other = randomTree(5, 20, 2);
    expect(() => decodeBlob(model, blobFor(other, 1))).toThrow(/nodes/);
  });
});
