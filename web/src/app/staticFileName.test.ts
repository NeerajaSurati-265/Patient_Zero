import { staticFileName } from './staticFileName';

describe('staticFileName', () => {
  it('is stable regardless of variable order and skips null filters', () => {
    const a = staticFileName('SnapshotDiff', {
      toId: '30',
      fromId: '18',
      status: null,
      first: 100,
    });
    const b = staticFileName('SnapshotDiff', { first: 100, fromId: '18', toId: '30' });
    expect(a).toBe(b);
    expect(a).toBe('SnapshotDiff__first-100__fromId-18__toId-30.json');
  });

  it('keeps a status filter and makes names filesystem-safe', () => {
    expect(staticFileName('Tree', { snapshotId: '5' })).toBe('Tree__snapshotId-5.json');
    expect(staticFileName('SnapshotDiff', { status: 'ENCRYPTED', after: 'b2Zm/c2V0=' })).toBe(
      'SnapshotDiff__after-b2Zm_c2V0___status-ENCRYPTED.json',
    );
  });
});
