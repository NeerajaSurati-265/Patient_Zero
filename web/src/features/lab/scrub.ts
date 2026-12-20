import { measureFrames, percentile, recordSample, resetSamples } from '../../lib/perf';
import type { ScrubResult } from '../../lib/perf';
import { useTimelineStore } from '../../stores/timeline';
import type { TreemapController } from '../treemap/TreemapController';

/**
 * Scripted scrub for the performance harness: preload every snapshot, then
 * move the timeline one day every 100 ms (back and forth) for `durationMs`,
 * recording requestAnimationFrame intervals.
 */
export async function runScrub(
  controller: TreemapController,
  durationMs = 5000,
): Promise<ScrubResult> {
  const { snapshotIds, select } = useTimelineStore.getState();
  await Promise.all(snapshotIds.map((id) => controller.ensureSnapshot(id)));
  resetSamples('scrubFrame');
  resetSamples('draw');
  resetSamples('layout');
  const longBefore = window.__pzPerf?.longTasks.length ?? 0;
  let i = 0;
  let dir = 1;
  const intervals = await measureFrames(async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < durationMs) {
      i += dir;
      if (i >= snapshotIds.length - 1 || i <= 0) dir = -dir;
      const id = snapshotIds[Math.max(0, Math.min(snapshotIds.length - 1, i))];
      if (id !== undefined) select(id);
      await new Promise((r) => setTimeout(r, 100));
    }
  });
  for (const v of intervals) recordSample('scrubFrame', v);
  const longTasks = (window.__pzPerf?.longTasks ?? []).slice(longBefore).filter((d) => d > 50);
  return {
    p50: percentile(intervals, 50),
    p95: percentile(intervals, 95),
    max: intervals.reduce((m, v) => Math.max(m, v), 0),
    frames: intervals.length,
    longTasks: longTasks.length,
  };
}
