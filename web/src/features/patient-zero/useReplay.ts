import { useEffect } from 'react';
import { useReplayStore } from '../../stores/replay';
import { useTimelineStore } from '../../stores/timeline';
import { useViewStore } from '../../stores/view';

export const REPLAY_STEP_MS = 900;
const LEAD_IN_MS = 700;

/**
 * Drives the spread replay: jump to the last clean snapshot, then advance one
 * snapshot per step until the end. The treemap sees `replay.active` and wipes
 * each new frame outward from patient zero instead of cross-fading.
 */
export function useReplayDriver(lastCleanId: number | null): {
  start: () => void;
  stop: () => void;
} {
  const active = useReplayStore((s) => s.active);
  const playing = useReplayStore((s) => s.playing);
  const speed = useReplayStore((s) => s.speed);

  useEffect(() => {
    if (!active || !playing) return;
    const timer = window.setInterval(() => {
      const { snapshotIds, selectedSnapshotId, step } = useTimelineStore.getState();
      if (selectedSnapshotId >= (snapshotIds[snapshotIds.length - 1] ?? 0)) {
        useReplayStore.getState().stop();
        return;
      }
      step(1);
    }, REPLAY_STEP_MS / speed);
    return () => window.clearInterval(timer);
  }, [active, playing, speed]);

  const start = () => {
    if (lastCleanId === null) return;
    useTimelineStore.getState().pause();
    useViewStore.getState().zoomToLevel(0);
    useTimelineStore.getState().select(lastCleanId);
    useReplayStore.setState({ active: true, playing: false });
    window.setTimeout(() => {
      if (useReplayStore.getState().active) useReplayStore.getState().setPlaying(true);
    }, LEAD_IN_MS);
  };

  return { start, stop: () => useReplayStore.getState().stop() };
}
