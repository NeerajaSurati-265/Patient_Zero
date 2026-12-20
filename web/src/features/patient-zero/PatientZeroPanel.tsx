import { useEffect } from 'react';
import {
  Badge,
  Button,
  IconButton,
  Panel,
  PanelSection,
  Skeleton,
  SkeletonBlock,
} from '../../design-system';
import {
  formatBytes,
  formatCompact,
  formatCount,
  formatDateTime,
  formatDay,
  truncatePath,
} from '../../lib/format';
import { useReplayStore } from '../../stores/replay';
import type { ReplaySpeed } from '../../stores/replay';
import { useTimelineStore } from '../../stores/timeline';
import { useViewStore } from '../../stores/view';
import { useSnapshots } from '../timeline';
import { useTreemapController } from '../treemap';
import { ancestorsOf } from '../treemap/treeModel';
import { ANNOTATION_ANCHOR } from './annotationPath';
import styles from './PatientZeroPanel.module.css';
import { usePatientZero } from './usePatientZero';
import { useReplayDriver } from './useReplay';

const SPEEDS: ReplaySpeed[] = [0.5, 1, 2];

export function PatientZeroPanel() {
  const controller = useTreemapController();
  const { patientZero, loading, error, refetch } = usePatientZero();
  const { lastCleanId } = useSnapshots();
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const replay = useReplayStore();
  const { start, stop } = useReplayDriver(lastCleanId);
  const nodeId = patientZero?.file.nodeId ?? -1;

  // Mark the patient-zero cell while this tab is open.
  useEffect(() => {
    if (nodeId < 0) return;
    const engine = controller.engineRef;
    engine?.setMarker(nodeId);
    return () => engine?.setMarker(null);
  }, [controller, nodeId]);

  useEffect(() => () => useReplayStore.getState().stop(), []);

  const locate = () => {
    const model = controller.model;
    if (!model || nodeId < 0) return;
    const folder = model.parent[nodeId] ?? 0;
    const chain = ancestorsOf(model, folder);
    const target = chain[Math.max(1, chain.length - 2)] ?? folder;
    useViewStore.getState().zoomInto(target, ancestorsOf(model, target).slice(0, -1));
    window.setTimeout(() => controller.engineRef?.pulse(nodeId), 450);
  };

  if (error && !patientZero) {
    return (
      <Panel title="Patient zero" exhibit="Exhibit B">
        <p role="alert">Could not trace patient zero: {error.message}</p>
        <Button size="small" onClick={() => void refetch()}>
          Retry
        </Button>
      </Panel>
    );
  }

  if (loading && !patientZero) {
    return (
      <Panel title="Patient zero" exhibit="Exhibit B">
        <SkeletonBlock label="Tracing patient zero">
          <Skeleton width="70%" height={30} />
          <Skeleton width="95%" />
          <Skeleton width="60%" />
          <Skeleton height={80} />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} height={28} />
          ))}
        </SkeletonBlock>
      </Panel>
    );
  }

  if (!patientZero) {
    return (
      <Panel title="Patient zero" exhibit="Exhibit B">
        <p>No encrypted files in any snapshot. There is no patient zero to trace.</p>
      </Panel>
    );
  }

  const { file, spread } = patientZero;
  const maxInfected = spread[spread.length - 1]?.infectedCount ?? 1;

  return (
    <Panel title="Patient zero" exhibit="Exhibit B · Index case">
      <div className={styles.label} id={ANNOTATION_ANCHOR} data-testid="pz-card">
        <div className={styles.tagRow}>
          <span>Specimen #{String(file.nodeId).padStart(6, '0')}</span>
          <Badge tone="infection">Index case</Badge>
        </div>
        <h3 className={styles.fileName} data-testid="pz-file">
          {file.name}
        </h3>
        <p className={styles.path} title={file.path}>
          {truncatePath(file.folder, 64)}/
        </p>
        <dl className={styles.facts}>
          <dt>First seen</dt>
          <dd data-testid="pz-time">{formatDateTime(patientZero.infectedAt)} UTC</dd>
          <dt>Actor</dt>
          <dd data-testid="pz-actor">{patientZero.actor}</dd>
          <dt>Process</dt>
          <dd className={styles.process} data-testid="pz-process">
            {patientZero.process ?? 'unknown'}
          </dd>
          <dt>Snapshot</dt>
          <dd>
            Day {patientZero.firstSeenSnapshot.day} (taken{' '}
            {formatDateTime(patientZero.firstSeenSnapshot.takenAt)})
          </dd>
          <dt>Entropy</dt>
          <dd>
            {file.entropy.toFixed(2)} bits/byte · {formatBytes(file.size)}
          </dd>
        </dl>
        <div className={styles.actions}>
          <Button icon="crosshair" onClick={locate} data-testid="pz-locate">
            Locate on map
          </Button>
          <Button
            icon="replay"
            variant="primary"
            onClick={start}
            disabled={replay.active || lastCleanId === null}
            data-testid="pz-replay"
          >
            Replay spread
          </Button>
        </div>
        {replay.active ? (
          <div className={styles.replayBar} data-testid="replay-bar">
            <strong aria-live="polite">Replaying · Day {selected}</strong>
            <IconButton
              icon={replay.playing ? 'pause' : 'play'}
              size="small"
              label={replay.playing ? 'Pause replay' : 'Resume replay'}
              onClick={() => replay.setPlaying(!replay.playing)}
            />
            <div className={styles.speed} role="group" aria-label="Replay speed">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={replay.speed === s}
                  onClick={() => replay.setSpeed(s)}
                >
                  {s}×
                </button>
              ))}
            </div>
            <IconButton icon="close" size="small" label="Stop replay" onClick={stop} />
          </div>
        ) : null}
      </div>

      <PanelSection title="Chain of infection">
        <ol className={styles.chain} data-testid="spread-chain">
          {spread.map((s) => {
            const day = Number(s.snapshot.id);
            const folders = s.newlyInfectedFolders;
            return (
              <li
                key={s.snapshot.id}
                className={styles.step}
                data-current={day === selected}
                data-future={day > selected}
              >
                <div className={styles.stepHead}>
                  <span className={styles.stepDay}>
                    Day {s.snapshot.day} · {formatDay(s.snapshot.takenAt)}
                  </span>
                  <span className={styles.stepCount}>+{formatCount(s.newlyInfectedCount)}</span>
                </div>
                <div className={styles.stepFolders}>
                  {folders.length > 0
                    ? `${formatCount(folders.length)} new folders · ${folders
                        .slice(0, 2)
                        .map((f) => truncatePath(f, 26))
                        .join(', ')}`
                    : 'no new folders'}
                  {' · '}
                  {formatCompact(s.infectedCount)} total
                </div>
                <div className={styles.stepBar} aria-hidden="true">
                  <div
                    className={styles.stepFill}
                    style={{ width: `${String((s.infectedCount / maxInfected) * 100)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      </PanelSection>
    </Panel>
  );
}
