import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { useReplayStore } from '../../stores/replay';
import { useTimelineStore } from '../../stores/timeline';
import { useViewStore } from '../../stores/view';
import { Breadcrumb } from './Breadcrumb';
import { FolderTree } from './FolderTree';
import { Legend } from './Legend';
import { buildPalette, cssTokenReader } from './palette';
import { useTreemapStatus } from './TreemapController';
import { useTreemapController } from './context';
import { TreemapEngine } from './TreemapEngine';
import { TreemapTooltip } from './TreemapTooltip';
import type { TooltipHandle } from './TreemapTooltip';
import { ancestorsOf } from './treeModel';
import styles from './TreemapView.module.css';
import { TreemapToolbar } from './TreemapToolbar';

/**
 * The hero view. React renders the canvases once; everything after that
 * (drawing, hover, zoom tweens) happens in TreemapEngine without re-rendering.
 */
interface TreemapViewProps {
  /** Load neighbouring snapshots in idle time. The perf lab turns this off to measure cold loads. */
  prefetch?: boolean;
  /** Drawn over the canvases (e.g. the blast-radius view); the treemap stays mounted underneath. */
  overlay?: ReactNode;
  /** Show the Map / Blast radius switch (only where an overlay view exists). */
  viewSwitch?: boolean;
}

export function TreemapView({ prefetch = true, overlay, viewSwitch = false }: TreemapViewProps) {
  const controller = useTreemapController();
  const containerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const tooltipRef = useRef<TooltipHandle>(null);
  const engineRef = useRef<TreemapEngine | null>(null);

  const selectedSnapshotId = useTimelineStore((s) => s.selectedSnapshotId);
  const snapshotIds = useTimelineStore((s) => s.snapshotIds);
  const colourMode = useViewStore((s) => s.colourMode);
  const theme = useViewStore((s) => s.theme);
  const zoomPath = useViewStore((s) => s.zoomPath);
  const zoomRoot = zoomPath[zoomPath.length - 1] ?? 0;
  const ready = useTreemapStatus((s) => s.ready);
  const error = useTreemapStatus((s) => s.error);
  const frameSnapshotId = useTreemapStatus((s) => s.frameSnapshotId);

  // Create the engine once per mounted canvas set.
  useEffect(() => {
    const main = mainRef.current;
    const fade = fadeRef.current;
    const fx = fxRef.current;
    const container = containerRef.current;
    if (!main || !fade || !fx || !container) return;

    const engine = new TreemapEngine(
      { main, fade, fx },
      {
        onHover: (id, x, y) => {
          useViewStore.setState({ hoveredIndex: id >= 0 ? id : null });
          tooltipRef.current?.show(id, x, y);
        },
        onClick: (id) => {
          const model = controller.model;
          if (!model) return;
          const root = useViewStore.getState().zoomPath.at(-1) ?? 0;
          const target = model.isDir[id] ? id : (model.parent[id] ?? 0);
          if (target === root || target < 0) return;
          useViewStore.getState().zoomInto(target, ancestorsOf(model, target).slice(0, -1));
        },
      },
    );
    engineRef.current = engine;
    controller.attach(engine);
    const rect = container.getBoundingClientRect();
    engine.resize(rect.width, rect.height);
    engine.setPalette(buildPalette(), cssTokenReader()('--font-mono'));

    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) void controller.resize(box.width, box.height);
    });
    observer.observe(container);

    void document.fonts.ready.then(() => {
      engine.setPalette(buildPalette(), cssTokenReader()('--font-mono'));
    });

    return () => {
      observer.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [controller]);

  // Snapshot changes: cross-fade normally, ripple outward from patient zero during a replay.
  useEffect(() => {
    const transition = useReplayStore.getState().active ? 'ripple' : 'fade';
    void controller.showSnapshot(selectedSnapshotId, transition);
    const i = snapshotIds.indexOf(selectedSnapshotId);
    const neighbours = [i + 1, i - 1, i + 2, i - 2]
      .map((k) => snapshotIds[k])
      .filter((v): v is number => v !== undefined);
    if (prefetch) controller.prefetch(neighbours);
  }, [controller, selectedSnapshotId, snapshotIds, prefetch]);

  useEffect(() => {
    engineRef.current?.setColourMode(colourMode);
  }, [colourMode]);

  useEffect(() => {
    engineRef.current?.setPalette(buildPalette(), cssTokenReader()('--font-mono'));
  }, [theme]);

  useEffect(() => {
    void controller.zoomTo(zoomRoot);
  }, [controller, zoomRoot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, select, textarea, [role="dialog"]')) return;
      useViewStore.getState().zoomOut();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loading = !ready || frameSnapshotId === null;

  return (
    <section className={styles.view} aria-label="File system treemap">
      <TreemapToolbar viewSwitch={viewSwitch}>
        <Breadcrumb />
      </TreemapToolbar>
      <div className={styles.stage}>
        <div
          ref={containerRef}
          className={styles.canvasWrap}
          data-testid="treemap"
          data-snapshot={frameSnapshotId ?? ''}
        >
          <canvas ref={mainRef} className={styles.canvas} aria-hidden="true" />
          <canvas ref={fadeRef} className={styles.canvas} aria-hidden="true" />
          <canvas
            ref={fxRef}
            className={`${styles.canvas} ${styles.interactive}`}
            role="img"
            aria-label="Treemap of every file, sized by bytes and coloured by status. Use the folder list for keyboard access."
          />
          {loading && !error ? (
            <div className={styles.overlay} role="status">
              <span className={styles.loadingMark} aria-hidden="true" />
              Developing specimen plates…
            </div>
          ) : null}
          {error ? (
            <div className={styles.overlay} role="alert">
              <strong>Could not load the file tree.</strong>
              <span>{error}</span>
              <span className={styles.hint}>Is the API running on :8000? Try ./dev.sh</span>
            </div>
          ) : null}
          {overlay}
        </div>
        <FolderTree />
      </div>
      <Legend hidden={Boolean(overlay)} />
      <TreemapTooltip ref={tooltipRef} />
    </section>
  );
}
