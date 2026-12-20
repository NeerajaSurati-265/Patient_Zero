import { graphql } from './generated';

export const SNAPSHOTS_QUERY = graphql(`
  query Snapshots {
    datasetInfo {
      fileCount
      nodeCount
      snapshotCount
      seed
    }
    snapshots {
      id
      day
      takenAt
      fileCount
      totalBytes
      changedCount
      encryptedCount
      avgEntropy
      isClean
    }
    anomalies {
      snapshot {
        id
      }
      changedCount
      modifiedCount
      addedCount
      deletedCount
      encryptedCount
      newlyEncryptedCount
      avgEntropy
      entropyDelta
    }
    lastCleanSnapshot {
      id
    }
  }
`);

export const TREE_STRUCTURE_QUERY = graphql(`
  query TreeStructure {
    treeStructure {
      count
      paths
      parent
      isDir
      users
    }
  }
`);

export const TREE_QUERY = graphql(`
  query Tree($snapshotId: ID!) {
    tree(snapshotId: $snapshotId) {
      snapshotId
      count
      size
      entropy
      status
      modifiedAt
      modifiedBy
    }
  }
`);

export const CASE_SUMMARY_QUERY = graphql(`
  query CaseSummary($snapshotId: ID!) {
    caseSummary(snapshotId: $snapshotId) {
      snapshot {
        id
        day
        takenAt
      }
      filesAffected
      bytesEncrypted
      foldersInfected
      foldersTotal
      hoursSinceFirstInfection
      verdict
      departments {
        name
        fileCount
        encryptedCount
      }
    }
  }
`);

export const PATIENT_ZERO_QUERY = graphql(`
  query PatientZero {
    patientZero {
      file {
        nodeId
        path
        name
        folder
        department
        size
        entropy
        status
        modifiedAt
        modifiedBy
      }
      actor
      process
      infectedAt
      firstSeenSnapshot {
        id
        day
        takenAt
      }
      spread {
        snapshot {
          id
          day
          takenAt
        }
        newlyInfectedFolders
        newlyInfectedCount
        infectedCount
        infectedBytes
      }
    }
  }
`);

export const RESTORE_PREVIEW_QUERY = graphql(`
  query RestorePreview($snapshotId: ID!) {
    restorePreview(snapshotId: $snapshotId) {
      snapshot {
        id
        day
        takenAt
      }
      isClean
      isRecommended
      filesRecovered
      bytesRecovered
      legitChangesLost
      infectedRemaining
      createdAfterAndEncrypted
      reasoning
      legitChangesLostSample {
        nodeId
        path
        name
        size
        status
        modifiedAt
        modifiedBy
      }
    }
  }
`);

export const DIFF_QUERY = graphql(`
  query SnapshotDiff($fromId: ID!, $toId: ID!, $status: FileStatus, $first: Int, $after: String) {
    diff(fromId: $fromId, toId: $toId) {
      fromSnapshot {
        id
        day
      }
      toSnapshot {
        id
        day
      }
      added
      modified
      deleted
      encrypted
      files(status: $status, first: $first, after: $after) {
        totalCount
        edges {
          cursor
          node {
            nodeId
            path
            size
            entropy
            status
            modifiedAt
            modifiedBy
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
`);
