import { useEffect, useState } from 'react';
import { snapshotAll } from '../../lib/perf';
import type { Metric, MetricSummary } from '../../lib/perf';
import { useTreemapController } from '../treemap';
import styles from './PerfOverlay.module.css';
import { runScrub } from './scrub';
import type { ScrubResult } from '../../lib/perf';

const ROWS: { key: Metric; label: string }[] = [
  { key: 'layout', label: 'Layout (worker)' },
  { key: 'decode', label: 'Decode + aggregate' },
  { key: 'draw', label: 'Canvas draw' },
  { key: 'hitTest', label: 'Hit-test' },
  { key: 'scrubFrame', label: 'Frame (scrub)' },
];

/** Dev overlay, shown with ?perf=1. Also exposes window.__pzPerf.scrub() for Playwright. */
export function PerfOverlay() {
  const controller = useTreemapController();
  const [stats, setStats] = useState<Record<Metric, MetricSummary>>(snapshotAll);
  const [result, setResult] = useState<ScrubResult | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setStats(snapshotAll()), 500);
    if (window.__pzPerf) window.__pzPerf.scrub = (ms) => runScrub(controller, ms);
    return () => window.clearInterval(t);
  }, [controller]);

  const run = async () => {
    setRunning(true);
    setResult(await runScrub(controller, 5000));
    setRunning(false);
  };

  return (
    <aside className={styles.overlay} aria-label="Performance overlay" data-testid="perf-overlay">
      <h2>Perf harness</h2>
      <table>
        <thead>
          <tr>
            <th>ms</th>
            <th>last</th>
            <th>p50</th>
            <th>p95</th>
            <th>n</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              <td>{stats[r.key].last.toFixed(2)}</td>
              <td>{stats[r.key].p50.toFixed(2)}</td>
              <td>{stats[r.key].p95.toFixed(2)}</td>
              <td>{stats[r.key].count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={() => void run()} disabled={running}>
        {running ? 'Scrubbing…' : 'Run 5 s scripted scrub'}
      </button>
      {result ? (
        <p className={styles.result}>
          Frames p50 {result.p50.toFixed(1)} ms · p95 {result.p95.toFixed(1)} ms · {result.frames}{' '}
          frames · long tasks &gt;50 ms: {result.longTasks}
        </p>
      ) : null}
    </aside>
  );
}
