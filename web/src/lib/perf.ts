/**
 * Tiny performance harness: rolling samples of layout, draw, frame and
 * hit-test times. Read by the ?perf=1 overlay and by Playwright via
 * window.__pzPerf.
 */
export type Metric = 'layout' | 'decode' | 'draw' | 'rects' | 'frame' | 'hitTest' | 'scrubFrame';

const MAX_SAMPLES = 600;
const samples: Record<Metric, number[]> = {
  layout: [],
  decode: [],
  draw: [],
  rects: [],
  frame: [],
  hitTest: [],
  scrubFrame: [],
};

export function recordSample(metric: Metric, ms: number): void {
  const list = samples[metric];
  list.push(ms);
  if (list.length > MAX_SAMPLES) list.shift();
}

export function resetSamples(metric?: Metric): void {
  if (metric) {
    samples[metric] = [];
    return;
  }
  for (const key of Object.keys(samples) as Metric[]) samples[key] = [];
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

export interface MetricSummary {
  count: number;
  last: number;
  p50: number;
  p95: number;
  max: number;
}

export function summarize(metric: Metric): MetricSummary {
  const list = samples[metric];
  return {
    count: list.length,
    last: list[list.length - 1] ?? 0,
    p50: percentile(list, 50),
    p95: percentile(list, 95),
    max: list.reduce((m, v) => Math.max(m, v), 0),
  };
}

export function snapshotAll(): Record<Metric, MetricSummary> {
  const out = {} as Record<Metric, MetricSummary>;
  for (const key of Object.keys(samples) as Metric[]) out[key] = summarize(key);
  return out;
}

/** Measure requestAnimationFrame intervals while `run` executes. */
export async function measureFrames(run: () => Promise<void>): Promise<number[]> {
  const intervals: number[] = [];
  let last = performance.now();
  let active = true;
  const loop = (now: number): void => {
    intervals.push(now - last);
    last = now;
    if (active) requestAnimationFrame(loop);
  };
  requestAnimationFrame((now) => {
    last = now;
    requestAnimationFrame(loop);
  });
  await run();
  active = false;
  return intervals;
}

export interface ScrubResult {
  p50: number;
  p95: number;
  max: number;
  frames: number;
  longTasks: number;
}

export type LabMode = 'svg' | 'canvas-main' | 'canvas-worker';

export interface LabResult {
  mode: LabMode;
  /** Mount → first snapshot painted (includes building the tree model). */
  firstFrame: number;
  /** Longest gap between animation frames during that first load. */
  firstFrameWorst: number;
  /** Snapshots shown during the sweep (each one decoded and laid out from scratch). */
  steps: number;
  /** Time from "show snapshot N" until it is on screen. */
  stepP50: number;
  stepMax: number;
  /** Longest gap between two animation frames: the worst freeze a user would feel. */
  worstFrame: number;
  /** Main-thread tasks over 50 ms (PerformanceObserver 'longtask'). */
  longTasks: number;
  longestTask: number;
}

declare global {
  interface Window {
    __pzPerf?: {
      summary: () => Record<Metric, MetricSummary>;
      reset: () => void;
      scrub?: (durationMs?: number) => Promise<ScrubResult>;
      longTasks: number[];
    };
    __pzLab?: { runAll: () => Promise<LabResult[]> };
  }
}

export function installPerfGlobal(): void {
  if (typeof window === 'undefined' || window.__pzPerf) return;
  const longTasks: number[] = [];
  window.__pzPerf = { summary: snapshotAll, reset: () => resetSamples(), longTasks };
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTasks.push(entry.duration);
      });
      obs.observe({ type: 'longtask', buffered: false });
    } catch {
      /* longtask timing not supported in this browser */
    }
  }
}
