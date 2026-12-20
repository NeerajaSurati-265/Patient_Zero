import { useQuery } from '@apollo/client';
import { SNAPSHOTS_QUERY } from '../../graphql/documents';
import type { SnapshotsQuery } from '../../graphql/generated/graphql';

export type SnapshotInfo = SnapshotsQuery['snapshots'][number];
export type AnomalyInfo = SnapshotsQuery['anomalies'][number];

/** Snapshot list + anomaly series; fetched once and shared through the Apollo cache. */
export function useSnapshots() {
  const { data, loading, error, refetch } = useQuery(SNAPSHOTS_QUERY);
  const snapshots = data?.snapshots ?? [];
  const anomalies = data?.anomalies ?? [];
  const lastCleanId = data?.lastCleanSnapshot ? Number(data.lastCleanSnapshot.id) : null;
  const firstInfected = snapshots.find((s) => !s.isClean) ?? null;
  return {
    snapshots,
    anomalies,
    lastCleanId,
    firstInfectedId: firstInfected ? Number(firstInfected.id) : null,
    datasetInfo: data?.datasetInfo ?? null,
    loading,
    error,
    refetch,
  };
}
