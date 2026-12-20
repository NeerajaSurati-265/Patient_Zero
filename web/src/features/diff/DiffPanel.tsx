import { NetworkStatus, useQuery } from '@apollo/client';
import { useEffect, useMemo, useState } from 'react';
import { FixedSizeList } from 'react-window';
import type { ListChildComponentProps } from 'react-window';
import { Button, Panel, Skeleton, SkeletonBlock } from '../../design-system';
import { DIFF_QUERY } from '../../graphql/documents';
import type { FileStatus, SnapshotDiffQuery } from '../../graphql/generated/graphql';
import {
  formatBytes,
  formatCount,
  formatDay,
  formatDateTime,
  truncatePath,
} from '../../lib/format';
import { useTimelineStore } from '../../stores/timeline';
import { useSnapshots } from '../timeline';
import styles from './DiffPanel.module.css';

type Filter = 'ALL' | Exclude<FileStatus, 'CLEAN'>;
type Edge = SnapshotDiffQuery['diff']['files']['edges'][number];

const FILTERS: { id: Filter; label: string; cls?: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'ENCRYPTED', label: 'Encrypted', cls: 'encrypted' },
  { id: 'MODIFIED', label: 'Modified', cls: 'modified' },
  { id: 'ADDED', label: 'Added', cls: 'added' },
  { id: 'DELETED', label: 'Deleted', cls: 'deleted' },
];
const PAGE = 100;
const ROW_H = 34;

const STATUS_CLASS: Record<string, string | undefined> = {
  ENCRYPTED: styles.encrypted,
  MODIFIED: styles.modified,
  ADDED: styles.added,
  DELETED: styles.deleted,
};

function DiffRow({ index, style, data }: ListChildComponentProps<Edge[]>) {
  const edge = data[index];
  if (!edge) return null;
  const f = edge.node;
  return (
    <div className={styles.row} style={style} role="listitem">
      <span className={`${styles.swatch ?? ''} ${STATUS_CLASS[f.status] ?? ''}`} title={f.status} />
      <span className={styles.path} title={f.path}>
        {truncatePath(f.path, 60)}
        <span className={styles.meta}>
          {f.status.toLowerCase()} · {f.modifiedBy ?? '—'} ·{' '}
          {f.modifiedAt ? formatDateTime(f.modifiedAt) : '—'}
        </span>
      </span>
      <span className={styles.size}>{formatBytes(f.size)}</span>
    </div>
  );
}

export function DiffPanel() {
  const { snapshots, lastCleanId } = useSnapshots();
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const compare = useTimelineStore((s) => s.compareSnapshotId);
  const setCompare = useTimelineStore((s) => s.setCompare);
  const latest = snapshots[snapshots.length - 1];
  const defaultFrom = lastCleanId ?? 1;
  const [fromId, setFromId] = useState<number | null>(null);
  const from = fromId ?? defaultFrom;
  const to = compare ?? (selected > from ? selected : Number(latest?.id ?? selected));
  const [filter, setFilter] = useState<Filter>('ALL');
  const [height, setHeight] = useState(320);
  // A failed "load more" belongs to one query; derive it instead of resetting it in an effect.
  const [failedMore, setFailedMore] = useState<string | null>(null);

  const { data, previousData, loading, error, fetchMore, networkStatus, refetch } = useQuery(
    DIFF_QUERY,
    {
      variables: {
        fromId: String(from),
        toId: String(to),
        status: filter === 'ALL' ? null : filter,
        first: PAGE,
      },
      notifyOnNetworkStatusChange: true,
      skip: snapshots.length === 0,
    },
  );
  const queryKey = `${String(from)}:${String(to)}:${filter}`;
  const moreError = failedMore === queryKey;
  const diff = (data ?? previousData)?.diff;
  const edges = useMemo(() => diff?.files.edges ?? [], [diff]);
  const loadingMore = networkStatus === NetworkStatus.fetchMore;

  useEffect(() => {
    const onResize = () => setHeight(Math.max(220, window.innerHeight - 560));
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const loadMore = () => {
    const info = diff?.files.pageInfo;
    if (!info?.hasNextPage || loadingMore || moreError) return;
    fetchMore({ variables: { after: info.endCursor } }).catch(() => {
      setFailedMore(queryKey);
    });
  };

  const options = snapshots.map((s) => (
    <option key={s.id} value={s.id}>
      Day {s.day} · {formatDay(s.takenAt)}
      {s.isClean ? '' : ' · infected'}
    </option>
  ));

  const total = diff ? diff.added + diff.modified + diff.deleted + diff.encrypted : 0;
  const countFor = (f: Filter): number =>
    !diff
      ? 0
      : f === 'ALL'
        ? total
        : f === 'ADDED'
          ? diff.added
          : f === 'MODIFIED'
            ? diff.modified
            : f === 'DELETED'
              ? diff.deleted
              : diff.encrypted;

  return (
    <Panel title="Snapshot diff" exhibit={`Exhibit D · Day ${String(from)} → ${String(to)}`}>
      <div className={styles.pickers}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>From</span>
          <select
            className={styles.select}
            value={from}
            onChange={(e) => setFromId(Number(e.target.value))}
            data-testid="diff-from"
          >
            {options}
          </select>
        </label>
        <span className={styles.arrow} aria-hidden="true">
          →
        </span>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>To</span>
          <select
            className={styles.select}
            value={to}
            onChange={(e) => setCompare(Number(e.target.value))}
            data-testid="diff-to"
          >
            {options}
          </select>
        </label>
      </div>

      {error && !diff ? (
        <div role="alert">
          <p>Could not compare snapshots: {error.message}</p>
          <Button size="small" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : !diff ? (
        <SkeletonBlock label="Comparing snapshots">
          <Skeleton height={12} />
          <Skeleton height={26} width="80%" />
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} height={26} />
          ))}
        </SkeletonBlock>
      ) : (
        <>
          <div
            className={styles.bar}
            role="img"
            aria-label={`${formatCount(diff.encrypted)} encrypted, ${formatCount(diff.modified)} modified, ${formatCount(diff.added)} added, ${formatCount(diff.deleted)} deleted`}
            data-testid="diff-bar"
          >
            {(['encrypted', 'modified', 'added', 'deleted'] as const).map((k) =>
              diff[k] > 0 ? (
                <span
                  key={k}
                  className={`${styles.seg ?? ''} ${styles[k] ?? ''}`}
                  style={{ flexGrow: diff[k], flexBasis: 2 }}
                />
              ) : null,
            )}
          </div>
          <div className={styles.filters} role="radiogroup" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={filter === f.id}
                className={styles.chip}
                onClick={() => setFilter(f.id)}
                data-testid={`diff-filter-${f.id.toLowerCase()}`}
              >
                {f.cls ? (
                  <span
                    className={`${styles.swatch ?? ''} ${styles[f.cls] ?? ''}`}
                    aria-hidden="true"
                  />
                ) : null}
                {f.label} <span className={styles.count}>{formatCount(countFor(f.id))}</span>
              </button>
            ))}
          </div>
          {edges.length === 0 ? (
            <p className={styles.empty} data-testid="diff-empty">
              {loading ? 'Comparing…' : 'No files changed between these snapshots for this filter.'}
            </p>
          ) : (
            <div
              className={styles.list}
              role="list"
              aria-label="Changed files"
              data-testid="diff-list"
            >
              <FixedSizeList
                height={height}
                width="100%"
                itemCount={edges.length}
                itemSize={ROW_H}
                itemData={edges}
                overscanCount={6}
                onItemsRendered={({ visibleStopIndex }) => {
                  if (visibleStopIndex >= edges.length - 15) loadMore();
                }}
              >
                {DiffRow}
              </FixedSizeList>
            </div>
          )}
          <div className={styles.footer}>
            <span data-testid="diff-loaded">
              {formatCount(edges.length)} of {formatCount(diff.files.totalCount)} loaded
            </span>
            <span>
              {moreError
                ? 'Could not load more files'
                : loadingMore
                  ? 'Loading more…'
                  : diff.files.pageInfo.hasNextPage
                    ? 'Scroll for more'
                    : 'End of list'}
            </span>
          </div>
        </>
      )}
    </Panel>
  );
}
