import { useTimelineStore } from './timeline';

const ids = Array.from({ length: 30 }, (_, i) => i + 1);

describe('useTimelineStore', () => {
  beforeEach(() => {
    useTimelineStore.setState({
      snapshotIds: [],
      selectedSnapshotId: 1,
      isPlaying: false,
      compareSnapshotId: null,
    });
    useTimelineStore.getState().setSnapshotIds(ids);
  });

  it('steps and clamps to the available snapshots', () => {
    const s = useTimelineStore.getState();
    s.step(5);
    expect(useTimelineStore.getState().selectedSnapshotId).toBe(6);
    s.step(-100);
    expect(useTimelineStore.getState().selectedSnapshotId).toBe(1);
    s.select(99);
    expect(useTimelineStore.getState().selectedSnapshotId).toBe(30);
  });

  it('jumps to first and last', () => {
    useTimelineStore.getState().last();
    expect(useTimelineStore.getState().selectedSnapshotId).toBe(30);
    useTimelineStore.getState().first();
    expect(useTimelineStore.getState().selectedSnapshotId).toBe(1);
  });

  it('play restarts from the beginning when at the end', () => {
    useTimelineStore.getState().select(30);
    useTimelineStore.getState().play();
    expect(useTimelineStore.getState()).toMatchObject({ isPlaying: true, selectedSnapshotId: 1 });
    useTimelineStore.getState().togglePlay();
    expect(useTimelineStore.getState().isPlaying).toBe(false);
  });

  it('stores the comparison snapshot', () => {
    useTimelineStore.getState().setCompare(12);
    expect(useTimelineStore.getState().compareSnapshotId).toBe(12);
  });
});
