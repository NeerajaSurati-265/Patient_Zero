import { useQuery } from '@apollo/client';
import { useState } from 'react';
import {
  Badge,
  Button,
  Panel,
  PanelSection,
  Skeleton,
  SkeletonBlock,
  Stat,
} from '../../design-system';
import { RESTORE_PREVIEW_QUERY } from '../../graphql/documents';
import {
  formatBytes,
  formatCount,
  formatDateTime,
  formatDay,
  truncatePath,
} from '../../lib/format';
import { useSnapshots } from '../timeline';
import styles from './RestorePanel.module.css';

export function RestorePanel() {
  const { snapshots, lastCleanId } = useSnapshots();
  const [picked, setPicked] = useState<number | null>(null);
  const snapshotId = picked ?? lastCleanId;
  const { data, previousData, loading, error, refetch } = useQuery(RESTORE_PREVIEW_QUERY, {
    variables: { snapshotId: String(snapshotId ?? 0) },
    skip: snapshotId === null,
  });
  const preview = (data ?? previousData)?.restorePreview;

  const picker = (
    <div className={styles.picker}>
      <label className={styles.pickerLabel} htmlFor="restore-snapshot">
        Restore to
      </label>
      <select
        id="restore-snapshot"
        className={styles.select}
        value={snapshotId ?? ''}
        onChange={(e) => setPicked(Number(e.target.value))}
        data-testid="restore-select"
      >
        {snapshots.map((s) => (
          <option key={s.id} value={s.id}>
            Day {s.day} · {formatDay(s.takenAt)} ·{' '}
            {s.isClean ? 'clean' : `${formatCount(s.encryptedCount)} encrypted`}
            {Number(s.id) === lastCleanId ? ' · recommended' : ''}
          </option>
        ))}
      </select>
      {lastCleanId !== null ? (
        <div className={styles.recommend}>
          <Badge tone="ok" dot>
            Recommended: Day {lastCleanId}
          </Badge>
          {snapshotId !== lastCleanId ? (
            <button type="button" className={styles.linkButton} onClick={() => setPicked(null)}>
              use recommendation
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (error && !preview) {
    return (
      <Panel title="Restore preview" exhibit="Exhibit C">
        {picker}
        <p role="alert">Could not compute the restore preview: {error.message}</p>
        <Button size="small" onClick={() => void refetch()}>
          Retry
        </Button>
      </Panel>
    );
  }

  if (!preview) {
    return (
      <Panel title="Restore preview" exhibit="Exhibit C">
        {snapshots.length > 0 ? picker : null}
        <SkeletonBlock label="Computing restore preview">
          <div className={styles.stats}>
            <Skeleton height={52} />
            <Skeleton height={52} />
            <Skeleton height={52} />
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} height={14} width={`${String(90 - i * 8)}%`} />
          ))}
        </SkeletonBlock>
      </Panel>
    );
  }

  return (
    <Panel title="Restore preview" exhibit={`Exhibit C · Day ${String(preview.snapshot.day)}`}>
      {picker}
      {!preview.isClean ? (
        <div className={styles.warning} role="alert" data-testid="restore-warning">
          <span className={styles.warningMark} aria-hidden="true">
            !
          </span>
          <p>
            <strong>Contaminated snapshot</strong>
            Day {preview.snapshot.day} already holds {formatCount(preview.infectedRemaining)}{' '}
            encrypted files. Restoring it would reintroduce the infection.
          </p>
        </div>
      ) : null}
      <div className={styles.stats} aria-busy={loading} data-testid="restore-stats">
        <Stat
          compact
          label="Files recovered"
          value={formatCount(preview.filesRecovered)}
          sub={formatBytes(preview.bytesRecovered)}
          testId="restore-recovered"
        />
        <Stat
          compact
          label="Legit edits lost"
          value={formatCount(preview.legitChangesLost)}
          sub="made after this snapshot"
          testId="restore-lost"
        />
        <Stat
          compact
          label="Still infected"
          value={formatCount(preview.infectedRemaining)}
          sub={preview.infectedRemaining > 0 ? 'files come back locked' : 'clean restore'}
          tone={preview.infectedRemaining > 0 ? 'infection' : 'neutral'}
          testId="restore-remaining"
        />
      </div>
      <PanelSection title="Reasoning">
        <ol className={styles.reasons} data-testid="restore-reasoning">
          {preview.reasoning.map((line) => (
            <li key={line} className={styles.reason} data-warning={line.startsWith('Warning')}>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      </PanelSection>
      {preview.legitChangesLostSample.length > 0 ? (
        <PanelSection
          title={`Sample of edits a restore would undo (${String(preview.legitChangesLostSample.length)})`}
        >
          <ul className={styles.lost}>
            {preview.legitChangesLostSample.map((f) => (
              <li key={f.nodeId} className={styles.lostRow}>
                <span className={styles.lostUser}>{f.modifiedBy ?? '—'}</span>
                <span className={styles.lostPath} title={f.path}>
                  {truncatePath(f.path, 48)}
                </span>
                <span className={styles.lostWhen}>
                  {f.modifiedAt ? formatDateTime(f.modifiedAt) : '—'}
                </span>
              </li>
            ))}
          </ul>
        </PanelSection>
      ) : null}
    </Panel>
  );
}
