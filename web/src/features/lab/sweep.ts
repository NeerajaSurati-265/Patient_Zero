import { measureFrames, percentile } from '../../lib/perf';
import type { LabMode, LabResult } from '../../lib/perf';

export type { LabMode, LabResult };

const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

/** Time `load` until its result is painted, and the worst frame gap meanwhile. */
export async function timeFirstFrame(
  load: () => Promise<void>,
): Promise<{ ms: number; worstFrame: number }> {
  const t0 = performance.now();
  const intervals = await measureFrames(async () => {
    await load();
    await nextFrame();
  });
  return { ms: performance.now() - t0, worstFrame: Math.max(0, ...intervals) };
}

/**
 * Show each snapshot in turn and wait until it is painted, recording how long
 * each step takes and how smooth the frames are meanwhile.
 */
export async function sweep(
  mode: LabMode,
  first: { ms: number; worstFrame: number },
  ids: number[],
  show: (id: number) => Promise<void>,
): Promise<LabResult> {
  const longTasks = window.__pzPerf?.longTasks ?? [];
  const longBefore = longTasks.length;
  const steps: number[] = [];
  const intervals = await measureFrames(async () => {
    for (const id of ids) {
      const t0 = performance.now();
      await show(id);
      await nextFrame();
      steps.push(performance.now() - t0);
    }
  });
  const newLong = longTasks.slice(longBefore).filter((d) => d > 50);
  return {
    mode,
    firstFrame: first.ms,
    firstFrameWorst: first.worstFrame,
    steps: steps.length,
    stepP50: percentile(steps, 50),
    stepMax: Math.max(0, ...steps),
    worstFrame: Math.max(0, ...intervals),
    longTasks: newLong.length,
    longestTask: Math.max(0, ...newLong),
  };
}
