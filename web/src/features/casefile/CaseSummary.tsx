import { useQuery } from '@apollo/client';
import { Button, Panel, PanelSection, Skeleton, SkeletonBlock, Stat } from '../../design-system';
import { CASE_SUMMARY_QUERY } from '../../graphql/documents';
import {
  formatBytes,
  formatCount,
  formatDateTime,
  formatHours,
  formatPercent,
} from '../../lib/format';
import styles from './CaseSummary.module.css';

export function CaseSummary({ snapshotId }: { snapshotId: number }) {
  const { data, previousData, loading, error, refetch } = useQuery(CASE_SUMMARY_QUERY, {
    variables: { snapshotId: String(snapshotId) },
  });
  const summary = (data ?? previousData)?.caseSummary;

  if (error && !summary) {
    return (
      <Panel title="Case summary" exhibit="Exhibit A">
        <div className={styles.error} role="alert">
          <p>The case summary could not be loaded: {error.message}</p>
          <Button size="small" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      </Panel>
    );
  }

  if (!summary) {
    return (
      <Panel title="Case summary" exhibit="Exhibit A">
        <SkeletonBlock label="Loading case summary">
          <Skeleton width="80%" height={24} />
          <div className={styles.statRow}>
            <Skeleton height={56} />
            <Skeleton height={56} />
            <Skeleton height={56} />
            <Skeleton height={56} />
          </div>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} height={10} />
          ))}
        </SkeletonBlock>
      </Panel>
    );
  }

  const infected = summary.filesAffected > 0;
  const hours = summary.hoursSinceFirstInfection;
  const totalFiles = summary.departments.reduce((n, d) => n + d.fileCount, 0);

  return (
    <Panel title="Case summary" exhibit={`Exhibit A · Day ${String(summary.snapshot.day)}`}>
      <p className={styles.verdict} data-infected={infected} data-testid="verdict">
        <span className={styles.dot} aria-hidden="true" />
        {summary.verdict}
      </p>
      <div className={styles.stats} aria-busy={loading}>
        <Stat
          label="Files affected"
          value={formatCount(summary.filesAffected)}
          sub={`of ${formatCount(totalFiles)} (${formatPercent(totalFiles ? summary.filesAffected / totalFiles : 0)})`}
          tone={infected ? 'infection' : 'neutral'}
          testId="stat-files-affected"
        />
        <Stat
          label="Data encrypted"
          value={formatBytes(summary.bytesEncrypted)}
          tone={infected ? 'infection' : 'neutral'}
        />
        <Stat
          label="Folders infected"
          value={formatCount(summary.foldersInfected)}
          sub={`of ${formatCount(summary.foldersTotal)} with files`}
        />
        <Stat
          label="Since first infection"
          value={hours === null ? '—' : formatHours(hours)}
          sub={hours === null ? 'no encryption yet' : 'at snapshot time'}
        />
      </div>
      <PanelSection title="Departments">
        <ul className={styles.depts}>
          {summary.departments.map((d) => {
            const share = d.fileCount ? d.encryptedCount / d.fileCount : 0;
            return (
              <li key={d.name} className={styles.dept}>
                <span className={styles.deptName}>/{d.name}</span>
                <span
                  className={styles.deptBar}
                  role="meter"
                  aria-label={`${d.name} encrypted share`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share * 100)}
                >
                  <span className={styles.deptFill} style={{ width: formatPercent(share, 1) }} />
                </span>
                <span className={styles.deptCount} data-infected={d.encryptedCount > 0}>
                  {d.encryptedCount > 0
                    ? `${formatCount(d.encryptedCount)} locked`
                    : `${formatCount(d.fileCount)} ok`}
                </span>
              </li>
            );
          })}
        </ul>
      </PanelSection>
      <p className={styles.foot}>
        Snapshot taken {formatDateTime(summary.snapshot.takenAt)} UTC. Counts are files present in
        the snapshot.
      </p>
    </Panel>
  );
}
