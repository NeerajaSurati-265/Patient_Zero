import type { MockedResponse } from '@apollo/client/testing';
import {
  CASE_SUMMARY_QUERY,
  DIFF_QUERY,
  RESTORE_PREVIEW_QUERY,
  SNAPSHOTS_QUERY,
} from '../graphql/documents';

const day = (d: number) => `2026-11-${String(11 + d).padStart(2, '0')}T23:00:00+00:00`;

export const snapshotsMock: MockedResponse = {
  request: { query: SNAPSHOTS_QUERY },
  result: {
    data: {
      datasetInfo: {
        __typename: 'DatasetInfo',
        fileCount: 1000,
        nodeCount: 1100,
        snapshotCount: 4,
        seed: 42,
      },
      snapshots: [1, 2, 3, 4].map((d) => ({
        __typename: 'Snapshot',
        id: String(d),
        day: d,
        takenAt: day(d),
        fileCount: 1000,
        totalBytes: 1e9,
        changedCount: 10,
        encryptedCount: d >= 3 ? d * 100 : 0,
        avgEntropy: 5.9,
        isClean: d < 3,
      })),
      anomalies: [1, 2, 3, 4].map((d) => ({
        __typename: 'Anomaly',
        snapshot: { __typename: 'Snapshot', id: String(d) },
        changedCount: 10,
        modifiedCount: 8,
        addedCount: 1,
        deletedCount: 1,
        encryptedCount: d >= 3 ? d * 100 : 0,
        newlyEncryptedCount: d === 3 ? 300 : d === 4 ? 100 : 0,
        avgEntropy: 5.9,
        entropyDelta: 0,
      })),
      lastCleanSnapshot: { __typename: 'Snapshot', id: '2' },
    },
  },
};

export function caseSummaryMock(snapshotId: string, encrypted: number): MockedResponse {
  return {
    request: { query: CASE_SUMMARY_QUERY, variables: { snapshotId } },
    result: {
      data: {
        caseSummary: {
          __typename: 'CaseSummary',
          snapshot: {
            __typename: 'Snapshot',
            id: snapshotId,
            day: Number(snapshotId),
            takenAt: day(Number(snapshotId)),
          },
          filesAffected: encrypted,
          bytesEncrypted: encrypted * 1e6,
          foldersInfected: encrypted ? 12 : 0,
          foldersTotal: 40,
          hoursSinceFirstInfection: encrypted ? 30 : null,
          verdict: encrypted
            ? 'Active outbreak in 2 of 3 departments'
            : 'No encryption detected across 3 departments',
          departments: [
            {
              __typename: 'DepartmentStatus',
              name: 'finance',
              fileCount: 500,
              encryptedCount: encrypted,
            },
            { __typename: 'DepartmentStatus', name: 'hr', fileCount: 300, encryptedCount: 0 },
            { __typename: 'DepartmentStatus', name: 'it', fileCount: 200, encryptedCount: 0 },
          ],
        },
      },
    },
  };
}

export function restoreMock(snapshotId: string, clean: boolean): MockedResponse {
  return {
    request: { query: RESTORE_PREVIEW_QUERY, variables: { snapshotId } },
    result: {
      data: {
        restorePreview: {
          __typename: 'RestorePreview',
          snapshot: {
            __typename: 'Snapshot',
            id: snapshotId,
            day: Number(snapshotId),
            takenAt: day(Number(snapshotId)),
          },
          isClean: clean,
          isRecommended: clean,
          filesRecovered: 400,
          bytesRecovered: 4e8,
          legitChangesLost: 12,
          infectedRemaining: clean ? 0 : 300,
          createdAfterAndEncrypted: clean ? 8 : 0,
          reasoning: clean
            ? [
                'Day 2 (Nov 13, 23:00 UTC) is the last snapshot with no encrypted files.',
                'Restoring recovers 400 encrypted files (400.0 MB).',
              ]
            : ['Warning: Day 3 already contains 300 encrypted files.', 'Restore Day 2 instead.'],
          legitChangesLostSample: [
            {
              __typename: 'FileNode',
              nodeId: 77,
              path: '/hr/reviews/q3.docx',
              name: 'q3.docx',
              size: 1000,
              status: 'MODIFIED',
              modifiedAt: day(4),
              modifiedBy: 'grace.o',
            },
          ],
        },
      },
    },
  };
}

export function emptyDiffMock(fromId: string, toId: string): MockedResponse {
  return {
    request: {
      query: DIFF_QUERY,
      variables: { fromId, toId, status: null, first: 100 },
    },
    result: {
      data: {
        diff: {
          __typename: 'SnapshotDiff',
          fromSnapshot: { __typename: 'Snapshot', id: fromId, day: Number(fromId) },
          toSnapshot: { __typename: 'Snapshot', id: toId, day: Number(toId) },
          added: 0,
          modified: 0,
          deleted: 0,
          encrypted: 0,
          files: {
            __typename: 'FileConnection',
            totalCount: 0,
            edges: [],
            pageInfo: { __typename: 'PageInfo', hasNextPage: false, endCursor: null },
          },
        },
      },
    },
  };
}
