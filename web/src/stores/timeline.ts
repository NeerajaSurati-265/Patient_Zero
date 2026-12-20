import { create } from 'zustand';

export interface TimelineState {
  snapshotIds: number[];
  selectedSnapshotId: number;
  compareSnapshotId: number | null;
  isPlaying: boolean;
  setSnapshotIds: (ids: number[]) => void;
  select: (id: number) => void;
  step: (delta: number) => void;
  first: () => void;
  last: () => void;
  setCompare: (id: number | null) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
}

function clampTo(ids: number[], id: number): number {
  if (ids.length === 0) return id;
  const min = ids[0] ?? id;
  const max = ids[ids.length - 1] ?? id;
  return Math.min(max, Math.max(min, id));
}

export const useTimelineStore = create<TimelineState>()((set, get) => ({
  snapshotIds: [],
  selectedSnapshotId: 1,
  compareSnapshotId: null,
  isPlaying: false,
  setSnapshotIds: (ids) =>
    set((s) => ({ snapshotIds: ids, selectedSnapshotId: clampTo(ids, s.selectedSnapshotId) })),
  select: (id) => set((s) => ({ selectedSnapshotId: clampTo(s.snapshotIds, id) })),
  step: (delta) => {
    const { snapshotIds, selectedSnapshotId } = get();
    set({ selectedSnapshotId: clampTo(snapshotIds, selectedSnapshotId + delta) });
  },
  first: () => set((s) => ({ selectedSnapshotId: s.snapshotIds[0] ?? s.selectedSnapshotId })),
  last: () =>
    set((s) => ({
      selectedSnapshotId: s.snapshotIds[s.snapshotIds.length - 1] ?? s.selectedSnapshotId,
    })),
  setCompare: (id) => set({ compareSnapshotId: id }),
  play: () => {
    const { snapshotIds, selectedSnapshotId } = get();
    const atEnd = selectedSnapshotId === snapshotIds[snapshotIds.length - 1];
    set({
      isPlaying: true,
      selectedSnapshotId: atEnd ? (snapshotIds[0] ?? 1) : selectedSnapshotId,
    });
  },
  pause: () => set({ isPlaying: false }),
  togglePlay: () => (get().isPlaying ? get().pause() : get().play()),
}));
