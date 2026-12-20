import { decodeFloat32, decodeUint32, decodeUint8 } from '../../lib/base64';
import type { TreeModel } from './treeModel';
import { subtreeSums } from './treeModel';

export const STATUS = { CLEAN: 0, MODIFIED: 1, ADDED: 2, DELETED: 3, ENCRYPTED: 4 } as const;
export const ENTROPY_SCALE = 32;
export const NO_USER = 255;

/** The base64 fields of a `tree(snapshotId)` response. */
export interface TreeBlobPayload {
  snapshotId: string;
  count: number;
  size: string;
  entropy: string;
  status: string;
  modifiedAt: string;
  modifiedBy: string;
}

/** Decoded per-snapshot columns, indexed by node id. Never stored in React state. */
export interface SnapshotColumns {
  snapshotId: number;
  size: Float32Array;
  entropy: Uint8Array;
  status: Uint8Array;
  modifiedAt: Uint32Array;
  modifiedBy: Uint8Array;
  /** Subtree byte totals (files: own size). */
  sums: Float64Array;
  /** Per folder: share of files in the subtree that are encrypted (0..1). */
  infectedShare: Float32Array;
  /** Per folder: share of files modified or added in this snapshot (0..1). */
  changedShare: Float32Array;
  /** Per folder: mean entropy of files in the subtree, bits/byte. */
  meanEntropy: Float32Array;
  /** Per folder: number of live files in the subtree. */
  fileCount: Uint32Array;
  /** Per folder: number of encrypted files in the subtree. */
  encryptedCount: Uint32Array;
}

export function decodeBlob(model: TreeModel, blob: TreeBlobPayload): SnapshotColumns {
  const size = decodeFloat32(blob.size);
  const entropy = decodeUint8(blob.entropy);
  const status = decodeUint8(blob.status);
  const modifiedAt = decodeUint32(blob.modifiedAt);
  const modifiedBy = decodeUint8(blob.modifiedBy);
  if (size.length !== model.count || status.length !== model.count) {
    throw new Error(
      `Tree blob has ${String(size.length)} nodes, structure has ${String(model.count)}`,
    );
  }
  return {
    snapshotId: Number(blob.snapshotId),
    size,
    entropy,
    status,
    modifiedAt,
    modifiedBy,
    ...aggregate(model, size, entropy, status),
  };
}

export function aggregate(
  model: TreeModel,
  size: Float32Array,
  entropy: Uint8Array,
  status: Uint8Array,
): Pick<
  SnapshotColumns,
  'sums' | 'infectedShare' | 'changedShare' | 'meanEntropy' | 'fileCount' | 'encryptedCount'
> {
  const n = model.count;
  const sums = subtreeSums(model, size);
  const files = new Uint32Array(n);
  const enc = new Uint32Array(n);
  const changed = new Uint32Array(n);
  const entropySum = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    if (model.isDir[i] || (size[i] ?? 0) <= 0) continue;
    const st = status[i] ?? 0;
    if (st === STATUS.DELETED) continue;
    files[i] = 1;
    if (st === STATUS.ENCRYPTED) enc[i] = 1;
    if (st === STATUS.MODIFIED || st === STATUS.ADDED) changed[i] = 1;
    entropySum[i] = (entropy[i] ?? 0) / ENTROPY_SCALE;
  }
  for (let i = n - 1; i > 0; i -= 1) {
    const p = model.parent[i] ?? 0;
    files[p] = (files[p] ?? 0) + (files[i] ?? 0);
    enc[p] = (enc[p] ?? 0) + (enc[i] ?? 0);
    changed[p] = (changed[p] ?? 0) + (changed[i] ?? 0);
    entropySum[p] = (entropySum[p] ?? 0) + (entropySum[i] ?? 0);
  }
  const infectedShare = new Float32Array(n);
  const changedShare = new Float32Array(n);
  const meanEntropy = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const f = files[i] ?? 0;
    if (f === 0) continue;
    infectedShare[i] = (enc[i] ?? 0) / f;
    changedShare[i] = (changed[i] ?? 0) / f;
    meanEntropy[i] = (entropySum[i] ?? 0) / f;
  }
  return { sums, infectedShare, changedShare, meanEntropy, fileCount: files, encryptedCount: enc };
}

/** Every buffer in the columns, for transferring them out of a worker without copying. */
export function columnBuffers(c: SnapshotColumns): ArrayBuffer[] {
  return [
    c.size,
    c.entropy,
    c.status,
    c.modifiedAt,
    c.modifiedBy,
    c.sums,
    c.infectedShare,
    c.changedShare,
    c.meanEntropy,
    c.fileCount,
    c.encryptedCount,
  ].map((a) => a.buffer as ArrayBuffer);
}
