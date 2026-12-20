/* eslint-disable */
import * as types from './graphql';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  query Snapshots {\n    datasetInfo {\n      fileCount\n      nodeCount\n      snapshotCount\n      seed\n    }\n    snapshots {\n      id\n      day\n      takenAt\n      fileCount\n      totalBytes\n      changedCount\n      encryptedCount\n      avgEntropy\n      isClean\n    }\n    anomalies {\n      snapshot {\n        id\n      }\n      changedCount\n      modifiedCount\n      addedCount\n      deletedCount\n      encryptedCount\n      newlyEncryptedCount\n      avgEntropy\n      entropyDelta\n    }\n    lastCleanSnapshot {\n      id\n    }\n  }\n": typeof types.SnapshotsDocument,
    "\n  query TreeStructure {\n    treeStructure {\n      count\n      paths\n      parent\n      isDir\n      users\n    }\n  }\n": typeof types.TreeStructureDocument,
    "\n  query Tree($snapshotId: ID!) {\n    tree(snapshotId: $snapshotId) {\n      snapshotId\n      count\n      size\n      entropy\n      status\n      modifiedAt\n      modifiedBy\n    }\n  }\n": typeof types.TreeDocument,
    "\n  query CaseSummary($snapshotId: ID!) {\n    caseSummary(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      filesAffected\n      bytesEncrypted\n      foldersInfected\n      foldersTotal\n      hoursSinceFirstInfection\n      verdict\n      departments {\n        name\n        fileCount\n        encryptedCount\n      }\n    }\n  }\n": typeof types.CaseSummaryDocument,
    "\n  query PatientZero {\n    patientZero {\n      file {\n        nodeId\n        path\n        name\n        folder\n        department\n        size\n        entropy\n        status\n        modifiedAt\n        modifiedBy\n      }\n      actor\n      process\n      infectedAt\n      firstSeenSnapshot {\n        id\n        day\n        takenAt\n      }\n      spread {\n        snapshot {\n          id\n          day\n          takenAt\n        }\n        newlyInfectedFolders\n        newlyInfectedCount\n        infectedCount\n        infectedBytes\n      }\n    }\n  }\n": typeof types.PatientZeroDocument,
    "\n  query RestorePreview($snapshotId: ID!) {\n    restorePreview(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      isClean\n      isRecommended\n      filesRecovered\n      bytesRecovered\n      legitChangesLost\n      infectedRemaining\n      createdAfterAndEncrypted\n      reasoning\n      legitChangesLostSample {\n        nodeId\n        path\n        name\n        size\n        status\n        modifiedAt\n        modifiedBy\n      }\n    }\n  }\n": typeof types.RestorePreviewDocument,
    "\n  query SnapshotDiff($fromId: ID!, $toId: ID!, $status: FileStatus, $first: Int, $after: String) {\n    diff(fromId: $fromId, toId: $toId) {\n      fromSnapshot {\n        id\n        day\n      }\n      toSnapshot {\n        id\n        day\n      }\n      added\n      modified\n      deleted\n      encrypted\n      files(status: $status, first: $first, after: $after) {\n        totalCount\n        edges {\n          cursor\n          node {\n            nodeId\n            path\n            size\n            entropy\n            status\n            modifiedAt\n            modifiedBy\n          }\n        }\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n      }\n    }\n  }\n": typeof types.SnapshotDiffDocument,
};
const documents: Documents = {
    "\n  query Snapshots {\n    datasetInfo {\n      fileCount\n      nodeCount\n      snapshotCount\n      seed\n    }\n    snapshots {\n      id\n      day\n      takenAt\n      fileCount\n      totalBytes\n      changedCount\n      encryptedCount\n      avgEntropy\n      isClean\n    }\n    anomalies {\n      snapshot {\n        id\n      }\n      changedCount\n      modifiedCount\n      addedCount\n      deletedCount\n      encryptedCount\n      newlyEncryptedCount\n      avgEntropy\n      entropyDelta\n    }\n    lastCleanSnapshot {\n      id\n    }\n  }\n": types.SnapshotsDocument,
    "\n  query TreeStructure {\n    treeStructure {\n      count\n      paths\n      parent\n      isDir\n      users\n    }\n  }\n": types.TreeStructureDocument,
    "\n  query Tree($snapshotId: ID!) {\n    tree(snapshotId: $snapshotId) {\n      snapshotId\n      count\n      size\n      entropy\n      status\n      modifiedAt\n      modifiedBy\n    }\n  }\n": types.TreeDocument,
    "\n  query CaseSummary($snapshotId: ID!) {\n    caseSummary(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      filesAffected\n      bytesEncrypted\n      foldersInfected\n      foldersTotal\n      hoursSinceFirstInfection\n      verdict\n      departments {\n        name\n        fileCount\n        encryptedCount\n      }\n    }\n  }\n": types.CaseSummaryDocument,
    "\n  query PatientZero {\n    patientZero {\n      file {\n        nodeId\n        path\n        name\n        folder\n        department\n        size\n        entropy\n        status\n        modifiedAt\n        modifiedBy\n      }\n      actor\n      process\n      infectedAt\n      firstSeenSnapshot {\n        id\n        day\n        takenAt\n      }\n      spread {\n        snapshot {\n          id\n          day\n          takenAt\n        }\n        newlyInfectedFolders\n        newlyInfectedCount\n        infectedCount\n        infectedBytes\n      }\n    }\n  }\n": types.PatientZeroDocument,
    "\n  query RestorePreview($snapshotId: ID!) {\n    restorePreview(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      isClean\n      isRecommended\n      filesRecovered\n      bytesRecovered\n      legitChangesLost\n      infectedRemaining\n      createdAfterAndEncrypted\n      reasoning\n      legitChangesLostSample {\n        nodeId\n        path\n        name\n        size\n        status\n        modifiedAt\n        modifiedBy\n      }\n    }\n  }\n": types.RestorePreviewDocument,
    "\n  query SnapshotDiff($fromId: ID!, $toId: ID!, $status: FileStatus, $first: Int, $after: String) {\n    diff(fromId: $fromId, toId: $toId) {\n      fromSnapshot {\n        id\n        day\n      }\n      toSnapshot {\n        id\n        day\n      }\n      added\n      modified\n      deleted\n      encrypted\n      files(status: $status, first: $first, after: $after) {\n        totalCount\n        edges {\n          cursor\n          node {\n            nodeId\n            path\n            size\n            entropy\n            status\n            modifiedAt\n            modifiedBy\n          }\n        }\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n      }\n    }\n  }\n": types.SnapshotDiffDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Snapshots {\n    datasetInfo {\n      fileCount\n      nodeCount\n      snapshotCount\n      seed\n    }\n    snapshots {\n      id\n      day\n      takenAt\n      fileCount\n      totalBytes\n      changedCount\n      encryptedCount\n      avgEntropy\n      isClean\n    }\n    anomalies {\n      snapshot {\n        id\n      }\n      changedCount\n      modifiedCount\n      addedCount\n      deletedCount\n      encryptedCount\n      newlyEncryptedCount\n      avgEntropy\n      entropyDelta\n    }\n    lastCleanSnapshot {\n      id\n    }\n  }\n"): (typeof documents)["\n  query Snapshots {\n    datasetInfo {\n      fileCount\n      nodeCount\n      snapshotCount\n      seed\n    }\n    snapshots {\n      id\n      day\n      takenAt\n      fileCount\n      totalBytes\n      changedCount\n      encryptedCount\n      avgEntropy\n      isClean\n    }\n    anomalies {\n      snapshot {\n        id\n      }\n      changedCount\n      modifiedCount\n      addedCount\n      deletedCount\n      encryptedCount\n      newlyEncryptedCount\n      avgEntropy\n      entropyDelta\n    }\n    lastCleanSnapshot {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreeStructure {\n    treeStructure {\n      count\n      paths\n      parent\n      isDir\n      users\n    }\n  }\n"): (typeof documents)["\n  query TreeStructure {\n    treeStructure {\n      count\n      paths\n      parent\n      isDir\n      users\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Tree($snapshotId: ID!) {\n    tree(snapshotId: $snapshotId) {\n      snapshotId\n      count\n      size\n      entropy\n      status\n      modifiedAt\n      modifiedBy\n    }\n  }\n"): (typeof documents)["\n  query Tree($snapshotId: ID!) {\n    tree(snapshotId: $snapshotId) {\n      snapshotId\n      count\n      size\n      entropy\n      status\n      modifiedAt\n      modifiedBy\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CaseSummary($snapshotId: ID!) {\n    caseSummary(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      filesAffected\n      bytesEncrypted\n      foldersInfected\n      foldersTotal\n      hoursSinceFirstInfection\n      verdict\n      departments {\n        name\n        fileCount\n        encryptedCount\n      }\n    }\n  }\n"): (typeof documents)["\n  query CaseSummary($snapshotId: ID!) {\n    caseSummary(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      filesAffected\n      bytesEncrypted\n      foldersInfected\n      foldersTotal\n      hoursSinceFirstInfection\n      verdict\n      departments {\n        name\n        fileCount\n        encryptedCount\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PatientZero {\n    patientZero {\n      file {\n        nodeId\n        path\n        name\n        folder\n        department\n        size\n        entropy\n        status\n        modifiedAt\n        modifiedBy\n      }\n      actor\n      process\n      infectedAt\n      firstSeenSnapshot {\n        id\n        day\n        takenAt\n      }\n      spread {\n        snapshot {\n          id\n          day\n          takenAt\n        }\n        newlyInfectedFolders\n        newlyInfectedCount\n        infectedCount\n        infectedBytes\n      }\n    }\n  }\n"): (typeof documents)["\n  query PatientZero {\n    patientZero {\n      file {\n        nodeId\n        path\n        name\n        folder\n        department\n        size\n        entropy\n        status\n        modifiedAt\n        modifiedBy\n      }\n      actor\n      process\n      infectedAt\n      firstSeenSnapshot {\n        id\n        day\n        takenAt\n      }\n      spread {\n        snapshot {\n          id\n          day\n          takenAt\n        }\n        newlyInfectedFolders\n        newlyInfectedCount\n        infectedCount\n        infectedBytes\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query RestorePreview($snapshotId: ID!) {\n    restorePreview(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      isClean\n      isRecommended\n      filesRecovered\n      bytesRecovered\n      legitChangesLost\n      infectedRemaining\n      createdAfterAndEncrypted\n      reasoning\n      legitChangesLostSample {\n        nodeId\n        path\n        name\n        size\n        status\n        modifiedAt\n        modifiedBy\n      }\n    }\n  }\n"): (typeof documents)["\n  query RestorePreview($snapshotId: ID!) {\n    restorePreview(snapshotId: $snapshotId) {\n      snapshot {\n        id\n        day\n        takenAt\n      }\n      isClean\n      isRecommended\n      filesRecovered\n      bytesRecovered\n      legitChangesLost\n      infectedRemaining\n      createdAfterAndEncrypted\n      reasoning\n      legitChangesLostSample {\n        nodeId\n        path\n        name\n        size\n        status\n        modifiedAt\n        modifiedBy\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SnapshotDiff($fromId: ID!, $toId: ID!, $status: FileStatus, $first: Int, $after: String) {\n    diff(fromId: $fromId, toId: $toId) {\n      fromSnapshot {\n        id\n        day\n      }\n      toSnapshot {\n        id\n        day\n      }\n      added\n      modified\n      deleted\n      encrypted\n      files(status: $status, first: $first, after: $after) {\n        totalCount\n        edges {\n          cursor\n          node {\n            nodeId\n            path\n            size\n            entropy\n            status\n            modifiedAt\n            modifiedBy\n          }\n        }\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query SnapshotDiff($fromId: ID!, $toId: ID!, $status: FileStatus, $first: Int, $after: String) {\n    diff(fromId: $fromId, toId: $toId) {\n      fromSnapshot {\n        id\n        day\n      }\n      toSnapshot {\n        id\n        day\n      }\n      added\n      modified\n      deleted\n      encrypted\n      files(status: $status, first: $first, after: $after) {\n        totalCount\n        edges {\n          cursor\n          node {\n            nodeId\n            path\n            size\n            entropy\n            status\n            modifiedAt\n            modifiedBy\n          }\n        }\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n      }\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;