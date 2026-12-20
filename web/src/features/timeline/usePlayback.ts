import { useEffect } from 'react';
import { useTimelineStore } from '../../stores/timeline';

export const PLAY_INTERVAL_MS = 700;

/** While playing, advance one snapshot every 700 ms and stop at the last one. */
export function usePlayback(): void {
  const isPlaying = useTimelineStore((s) => s.isPlaying);
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const { snapshotIds, selectedSnapshotId, step, pause } = useTimelineStore.getState();
      const last = snapshotIds[snapshotIds.length - 1];
      if (selectedSnapshotId === last) pause();
      else step(1);
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying]);
}
