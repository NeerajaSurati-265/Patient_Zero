import { IconButton } from '../design-system';
import { formatCount } from '../lib/format';
import { useSnapshots } from '../features/timeline';
import { useTimelineStore } from '../stores/timeline';
import { useViewStore } from '../stores/view';
import styles from './Header.module.css';

export function Header() {
  const { datasetInfo, snapshots } = useSnapshots();
  const theme = useViewStore((s) => s.theme);
  const toggleTheme = useViewStore((s) => s.toggleTheme);
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const snap = snapshots.find((s) => Number(s.id) === selected);
  const infectedCount = snap?.encryptedCount ?? 0;

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <h1 className={styles.wordmark}>
          Patient <em>Zero</em>
        </h1>
        <span className={styles.case}>Case 0419 · Outbreak casebook</span>
      </div>
      <div className={styles.meta}>
        <span className={styles.classified}>Classified: incident response</span>
        <dl>
          <div className={styles.metaItem}>
            <dt>Specimens</dt>
            <dd>{datasetInfo ? `${formatCount(datasetInfo.fileCount)} files` : '…'}</dd>
          </div>
          <div className={styles.metaItem}>
            <dt>Snapshots</dt>
            <dd>{datasetInfo ? `${String(datasetInfo.snapshotCount)} daily` : '…'}</dd>
          </div>
          <div className={styles.metaItem}>
            <dt>Infected now</dt>
            <dd
              className={styles.status}
              data-infected={infectedCount > 0}
              data-testid="header-infected"
              aria-live="polite"
            >
              {snap ? formatCount(infectedCount) : '…'}
            </dd>
          </div>
        </dl>
        <IconButton
          icon={theme === 'light' ? 'moon' : 'sun'}
          label={
            theme === 'light'
              ? 'Switch to Lightbox (dark) theme'
              : 'Switch to Field notes (light) theme'
          }
          onClick={toggleTheme}
          data-testid="theme-toggle"
        />
      </div>
    </header>
  );
}
