import type { KeyboardEvent, PointerEvent } from 'react';
import { useEffect, useRef } from 'react';
import { IconButton, Skeleton } from '../../design-system';
import { formatCompact, formatCount, formatDay } from '../../lib/format';
import { useReplayStore } from '../../stores/replay';
import { useTimelineStore } from '../../stores/timeline';
import { AnomalyChart } from './AnomalyChart';
import { wobblePath } from './chartScale';
import styles from './Timeline.module.css';
import { usePlayback } from './usePlayback';
import { useSnapshots } from './useSnapshots';

/**
 * The evidence strip: anomaly chart + scrubber. The whole strip is one ARIA
 * slider: ←/→ move a day, PageUp/PageDown five days, Home/End to the ends.
 */
export function Timeline() {
  const { snapshots, anomalies, lastCleanId, firstInfectedId, loading, error } = useSnapshots();
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const isPlaying = useTimelineStore((s) => s.isPlaying);
  const { select, step, first, last, togglePlay } = useTimelineStore.getState();
  const setSnapshotIds = useTimelineStore((s) => s.setSnapshotIds);
  const replayActive = useReplayStore((s) => s.active);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  usePlayback();

  useEffect(() => {
    if (snapshots.length > 0) setSnapshotIds(snapshots.map((s) => Number(s.id)));
  }, [snapshots, setSnapshotIds]);

  const n = snapshots.length;
  const index = snapshots.findIndex((s) => Number(s.id) === selected);
  const current = snapshots[index];
  const currentAnomaly = anomalies[index];
  const attackIndex = firstInfectedId
    ? snapshots.findIndex((s) => Number(s.id) === firstInfectedId)
    : -1;
  const lastCleanIndex = lastCleanId
    ? snapshots.findIndex((s) => Number(s.id) === lastCleanId)
    : -1;

  const indexFromPointer = (clientX: number): number => {
    const box = trackRef.current?.getBoundingClientRect();
    if (!box || n === 0) return index;
    const t = (clientX - box.left) / box.width;
    return Math.max(0, Math.min(n - 1, Math.floor(t * n)));
  };

  const selectIndex = (i: number) => {
    const snap = snapshots[i];
    if (snap && Number(snap.id) !== useTimelineStore.getState().selectedSnapshotId) {
      useTimelineStore.getState().pause();
      select(Number(snap.id));
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (replayActive) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    selectIndex(indexFromPointer(e.clientX));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) selectIndex(indexFromPointer(e.clientX));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (replayActive) return;
    const pause = useTimelineStore.getState().pause;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        pause();
        step(1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        pause();
        step(-1);
        break;
      case 'PageUp':
        pause();
        step(5);
        break;
      case 'PageDown':
        pause();
        step(-5);
        break;
      case 'Home':
        pause();
        first();
        break;
      case 'End':
        pause();
        last();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  if (error) {
    return (
      <div className={styles.timeline} role="alert">
        <div className={styles.error}>Timeline unavailable: {error.message}</div>
      </div>
    );
  }

  const pct = (i: number) => `${String(((i + 0.5) / Math.max(1, n)) * 100)}%`;
  const encrypted = currentAnomaly?.encryptedCount ?? 0;
  const valueText = current
    ? `Day ${String(current.day)}, ${formatDay(current.takenAt)}: ${
        encrypted > 0 ? `${formatCount(encrypted)} files encrypted` : 'no encryption'
      }`
    : 'Loading';
  const stainWidth =
    attackIndex >= 0 && index >= attackIndex ? ((index - attackIndex + 1) / n) * 100 : 0;

  return (
    <div className={styles.timeline} data-testid="timeline">
      <div className={styles.readout}>
        <span className={styles.kicker}>Evidence strip</span>
        {current ? (
          <>
            <span className={styles.day} data-testid="current-day">
              Day {current.day}
            </span>
            <span className={styles.date}>{formatDay(current.takenAt)} · 23:00 UTC</span>
            {current.isClean ? null : (
              <span className={styles.infectedTag}>{formatCompact(encrypted)} files locked</span>
            )}
          </>
        ) : (
          <Skeleton width={96} height={32} />
        )}
        <div className={styles.controls}>
          <IconButton
            icon="step-back"
            size="small"
            label="Previous snapshot"
            onClick={() => step(-1)}
            disabled={replayActive || index <= 0}
          />
          <IconButton
            icon={isPlaying ? 'pause' : 'play'}
            label={isPlaying ? 'Pause timeline' : 'Play timeline'}
            variant="primary"
            onClick={togglePlay}
            disabled={replayActive || n === 0}
            data-testid="play-button"
          />
          <IconButton
            icon="step-forward"
            size="small"
            label="Next snapshot"
            onClick={() => step(1)}
            disabled={replayActive || index >= n - 1}
          />
        </div>
      </div>

      <div
        ref={trackRef}
        className={styles.track}
        role="slider"
        tabIndex={0}
        aria-label="Snapshot timeline"
        aria-valuemin={snapshots[0]?.day ?? 1}
        aria-valuemax={snapshots[n - 1]?.day ?? 30}
        aria-valuenow={current?.day ?? 1}
        aria-valuetext={valueText}
        aria-disabled={replayActive || undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-testid="timeline-slider"
      >
        <div className={styles.chart}>
          {loading && n === 0 ? (
            <Skeleton height="100%" />
          ) : (
            <AnomalyChart
              anomalies={anomalies}
              selectedIndex={index}
              attackIndex={attackIndex}
              snapshotDays={snapshots.map((s) => s.takenAt)}
            />
          )}
          {lastCleanIndex >= 0 ? (
            <div className={styles.stamp} style={{ left: pct(lastCleanIndex) }} aria-hidden="true">
              <span>Last clean</span>
              <small>Day {snapshots[lastCleanIndex]?.day}</small>
            </div>
          ) : null}
        </div>

        <div className={styles.strip}>
          {stainWidth > 0 ? (
            <svg
              className={styles.stain}
              style={{
                left: `${String((attackIndex / n) * 100)}%`,
                width: `${String(stainWidth)}%`,
              }}
              viewBox="0 0 300 20"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d={wobblePath(300, 20)} />
            </svg>
          ) : null}
          {snapshots.map((s, i) => (
            <div
              key={s.id}
              className={styles.tick}
              data-selected={i === index}
              data-infected={!s.isClean}
              style={{ left: pct(i) }}
              aria-hidden="true"
            >
              <span className={styles.tickMark} />
              <span className={styles.tickLabel}>{s.day}</span>
              {i === 0 || new Date(s.takenAt).getUTCDate() === 1 || i % 7 === 0 ? (
                <span className={styles.tickDate}>{formatDay(s.takenAt)}</span>
              ) : null}
            </div>
          ))}
        </div>

        {index >= 0 ? (
          <div className={styles.needle} style={{ left: pct(index) }} aria-hidden="true">
            <span className={styles.needleTag}>D{current?.day}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
