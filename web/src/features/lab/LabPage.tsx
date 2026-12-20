import { useApolloClient } from '@apollo/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../design-system';
import { SNAPSHOTS_QUERY, TREE_QUERY, TREE_STRUCTURE_QUERY } from '../../graphql/documents';
import { decodeInt32, decodeUint8 } from '../../lib/base64';
import { formatCount } from '../../lib/format';
import { useTimelineStore } from '../../stores/timeline';
import { decodeBlob } from '../treemap/columns';
import type { TreeBlobPayload } from '../treemap/columns';
import { mainThreadEndpoint } from '../treemap/layoutApi';
import { buildPalette, cssTokenReader, extGroupOf } from '../treemap/palette';
import { TreemapProvider } from '../treemap/TreemapContext';
import { useTreemapStatus } from '../treemap/TreemapController';
import { TreemapView } from '../treemap/TreemapView';
import { buildTreeModel, sortChildrenBySize } from '../treemap/treeModel';
import { FpsCounter } from './FpsCounter';
import styles from './LabPage.module.css';
import { SvgTreemap } from './SvgTreemap';
import type { SvgSource } from './SvgTreemap';
import { sweep, timeFirstFrame } from './sweep';
import type { LabMode, LabResult } from './sweep';

const MODES: { id: LabMode; label: string; detail: string }[] = [
  {
    id: 'svg',
    label: 'SVG',
    detail: 'React renders one <rect> per file; decode + layout on the main thread',
  },
  {
    id: 'canvas-main',
    label: 'Canvas',
    detail: 'Canvas 2D engine; decode + layout on the main thread',
  },
  {
    id: 'canvas-worker',
    label: 'Canvas + Worker',
    detail: 'Production path: decode + layout in a Web Worker',
  },
];

/** SVG steps are capped: at 100k files each one takes seconds. */
const SVG_STEPS = 5;
const STAGE_W = 1000;
const STAGE_H = 600;
const HOME = import.meta.env.BASE_URL;

type Status = ReturnType<typeof useTreemapStatus.getState>;

function waitForStatus(done: (s: Status) => boolean, what: string, timeoutMs = 30_000) {
  return new Promise<void>((resolve, reject) => {
    if (done(useTreemapStatus.getState())) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      unsubscribe();
      reject(new Error(`Timed out waiting for ${what}`));
    }, timeoutMs);
    const unsubscribe = useTreemapStatus.subscribe((s) => {
      if (done(s)) {
        window.clearTimeout(timer);
        unsubscribe();
        resolve();
      }
    });
  });
}

const waitForFrame = (id: number) =>
  waitForStatus((s) => s.frameSnapshotId === id, `a frame of snapshot ${String(id)}`);

/**
 * /lab — the same dataset drawn three ways, with a live FPS counter and a
 * benchmark that loads every snapshot from scratch in each mode.
 */
export default function LabPage() {
  const client = useApolloClient();
  const [mode, setMode] = useState<LabMode>('canvas-worker');
  const [runId, setRunId] = useState(0);
  const [source, setSource] = useState<SvgSource | null>(null);
  const [ids, setIds] = useState<number[]>([]);
  const [svgSnapshot, setSvgSnapshot] = useState(1);
  const [results, setResults] = useState<LabResult[]>([]);
  const [status, setStatus] = useState('Loading snapshots…');
  const [running, setRunning] = useState(false);
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const pendingPaint = useRef<{ id: number; resolve: () => void } | null>(null);

  // Load the structure and every snapshot once, so the benchmark measures rendering, not the network.
  useEffect(() => {
    const run = { cancelled: false };
    void (async () => {
      const [{ data: snaps }, { data: structure }] = await Promise.all([
        client.query({ query: SNAPSHOTS_QUERY }),
        client.query({ query: TREE_STRUCTURE_QUERY }),
      ]);
      const snapshotIds = snaps.snapshots.map((s) => Number(s.id));
      useTimelineStore.getState().setSnapshotIds(snapshotIds);
      useTimelineStore.getState().select(snapshotIds[0] ?? 1);
      const blobs = new Map<number, TreeBlobPayload>();
      for (const id of snapshotIds) {
        const { data } = await client.query({
          query: TREE_QUERY,
          variables: { snapshotId: String(id) },
        });
        blobs.set(id, data.tree);
        if (run.cancelled) return;
        setStatus(`Loading snapshots… ${String(blobs.size)}/${String(snapshotIds.length)}`);
      }
      const t = structure.treeStructure;
      const model = buildTreeModel(decodeInt32(t.parent), decodeUint8(t.isDir));
      const first = blobs.get(snapshotIds[0] ?? 1);
      if (first) sortChildrenBySize(model, decodeBlob(model, first).sums);
      const extGroup = new Uint8Array(model.count);
      t.paths.forEach((p, i) => {
        extGroup[i] = extGroupOf(p);
      });
      if (run.cancelled) return;
      const deleted = cssTokenReader()('--tm-deleted');
      const fills = buildPalette().fills.map((f) => (typeof f === 'string' ? f : deleted));
      setSource({ model, extGroup, fills, blobs });
      setIds(snapshotIds);
      setSvgSnapshot(snapshotIds[0] ?? 1);
      setStatus(
        `${formatCount(model.count)} nodes · ${String(snapshotIds.length)} snapshots ready`,
      );
    })();
    return () => {
      run.cancelled = true;
    };
  }, [client]);

  const onSvgPainted = useCallback((id: number) => {
    const pending = pendingPaint.current;
    if (pending && pending.id === id) {
      pendingPaint.current = null;
      pending.resolve();
    }
  }, []);

  const showSvg = useCallback(
    (id: number) =>
      new Promise<void>((resolve) => {
        pendingPaint.current = { id, resolve };
        setSvgSnapshot(id);
      }),
    [],
  );

  const runMode = useCallback(
    async (m: LabMode): Promise<LabResult> => {
      const first = ids[0] ?? 1;
      if (m === 'svg') {
        const firstFrame = await timeFirstFrame(async () => {
          setMode(m);
          setRunId((r) => r + 1);
          await showSvg(first);
        });
        return sweep(m, firstFrame, ids.slice(1, 1 + SVG_STEPS), showSvg);
      }
      const firstFrame = await timeFirstFrame(async () => {
        // Same synchronous batch: the old renderer unmounts before it could draw `first`.
        useTimelineStore.getState().select(first);
        setMode(m);
        setRunId((r) => r + 1);
        // The old controller's dispose() clears the frame; only then can the new one count.
        await waitForStatus((st) => st.frameSnapshotId === null, 'the old renderer to unmount');
        await waitForFrame(first);
      });
      return sweep(m, firstFrame, ids.slice(1), async (id) => {
        useTimelineStore.getState().select(id);
        await waitForFrame(id);
      });
    },
    [ids, showSvg],
  );

  const runAll = useCallback(async (): Promise<LabResult[]> => {
    setRunning(true);
    setResults([]);
    const out: LabResult[] = [];
    try {
      for (const m of ['canvas-worker', 'canvas-main', 'svg'] as const) {
        setStatus(`Running ${m}…`);
        const r = await runMode(m);
        out.push(r);
        setResults([...out]);
      }
      setStatus('Benchmark finished');
    } finally {
      setRunning(false);
    }
    return out;
  }, [runMode]);

  useEffect(() => {
    if (source) window.__pzLab = { runAll };
    return () => {
      delete window.__pzLab;
    };
  }, [source, runAll]);

  const scrubValue = mode === 'svg' ? svgSnapshot : selected;
  const onScrub = (id: number) => {
    if (mode === 'svg') setSvgSnapshot(id);
    else useTimelineStore.getState().select(id);
  };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <a className={styles.back} href={HOME}>
            ← Back to the casebook
          </a>
          <h1 className={styles.title}>Performance lab</h1>
          <p className={styles.lede}>
            The same snapshots drawn three ways. Switch renderer, drag the day slider and watch the
            frame rate, or run the benchmark to load every snapshot from scratch in each mode.
          </p>
        </div>
        <div className={styles.fps} aria-label="Frames per second">
          <FpsCounter />
        </div>
      </header>

      <section className={styles.controls} aria-label="Renderer">
        <div role="radiogroup" aria-label="Renderer" className={styles.modes}>
          {MODES.map((m) => (
            <label key={m.id} className={styles.mode} data-active={mode === m.id || undefined}>
              <input
                type="radio"
                name="renderer"
                value={m.id}
                checked={mode === m.id}
                disabled={running || !source}
                onChange={() => {
                  setMode(m.id);
                  setRunId((r) => r + 1);
                }}
              />
              <span className={styles.modeLabel}>{m.label}</span>
              <span className={styles.modeDetail}>{m.detail}</span>
            </label>
          ))}
        </div>
        <label className={styles.scrub}>
          <span>Day {scrubValue}</span>
          <input
            type="range"
            min={ids[0] ?? 1}
            max={ids[ids.length - 1] ?? 1}
            value={scrubValue}
            disabled={running || !source}
            onChange={(e) => onScrub(Number(e.target.value))}
          />
        </label>
        <Button
          variant="primary"
          icon="play"
          onClick={() => void runAll()}
          disabled={running || !source}
          data-testid="lab-run"
        >
          {running ? 'Running…' : 'Run benchmark'}
        </Button>
        <p className={styles.status} role="status" data-testid="lab-status">
          {status}
        </p>
      </section>

      <div className={styles.body}>
        <div className={styles.stage} style={{ width: STAGE_W, height: STAGE_H }}>
          {mode === 'svg' ? (
            source ? (
              <SvgTreemap
                source={source}
                snapshotId={svgSnapshot}
                width={STAGE_W}
                height={STAGE_H}
                onPainted={onSvgPainted}
              />
            ) : null
          ) : (
            <TreemapProvider
              key={`${mode}-${String(runId)}`}
              endpointFactory={mode === 'canvas-main' ? mainThreadEndpoint : undefined}
            >
              <TreemapView prefetch={false} />
            </TreemapProvider>
          )}
        </div>

        <section className={styles.results} aria-label="Benchmark results">
          <h2 className={styles.h2}>Results</h2>
          <table className={styles.table} data-testid="lab-results">
            <thead>
              <tr>
                <th scope="col">Renderer</th>
                <th scope="col">First frame</th>
                <th scope="col">Snapshots</th>
                <th scope="col">Per snapshot p50</th>
                <th scope="col">Per snapshot max</th>
                <th scope="col">Worst frame</th>
                <th scope="col">Long tasks</th>
              </tr>
            </thead>
            <tbody>
              {results.length === 0 ? (
                <tr>
                  <td colSpan={7} className={styles.empty}>
                    No runs yet.
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.mode}>
                    <th scope="row">{MODES.find((m) => m.id === r.mode)?.label}</th>
                    <td>{r.firstFrame.toFixed(0)} ms</td>
                    <td>{r.steps}</td>
                    <td>{r.stepP50.toFixed(1)} ms</td>
                    <td>{r.stepMax.toFixed(1)} ms</td>
                    <td>{r.worstFrame.toFixed(1)} ms</td>
                    <td>
                      {r.longTasks}
                      {r.longTasks ? ` (max ${r.longestTask.toFixed(0)} ms)` : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <p className={styles.note}>
            Each run remounts the renderer, then shows every snapshot from scratch (decode + layout
            + draw) and waits for it to be painted. SVG is limited to {SVG_STEPS} snapshots. “Worst
            frame” is the longest gap between two animation frames — the freeze you would feel.
          </p>
        </section>
      </div>
    </main>
  );
}
