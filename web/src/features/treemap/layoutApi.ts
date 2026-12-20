import * as Comlink from 'comlink';
import { decodeInt32, decodeUint8 } from '../../lib/base64';
import { columnBuffers, decodeBlob } from './columns';
import type { SnapshotColumns, TreeBlobPayload } from './columns';
import { layoutTreemap } from './layout';
import { buildTreeModel, sortChildrenBySize } from './treeModel';
import type { TreeModel } from './treeModel';

/**
 * Decode + layout service. Normally exposed from a Web Worker (layout.worker.ts);
 * the performance lab also serves it on the main thread over a MessageChannel
 * to measure what the worker saves.
 */
export function createLayoutApi() {
  let model: TreeModel | null = null;
  let ordered = false;
  const sumsBySnapshot = new Map<number, Float64Array>();

  function requireModel(): TreeModel {
    if (!model) throw new Error('layout: init() must be called first');
    return model;
  }

  return {
    init(parentB64: string, isDirB64: string): number {
      model = buildTreeModel(decodeInt32(parentB64), decodeUint8(isDirB64));
      ordered = false;
      sumsBySnapshot.clear();
      return model.count;
    },

    /** Decode a snapshot, compute folder aggregates, and hand the columns to the caller. */
    loadSnapshot(blob: TreeBlobPayload): SnapshotColumns & { decodeMs: number } {
      const m = requireModel();
      const t0 = performance.now();
      const columns = decodeBlob(m, blob);
      if (!ordered) {
        sortChildrenBySize(m, columns.sums);
        ordered = true;
      }
      sumsBySnapshot.set(columns.snapshotId, columns.sums.slice());
      const result = { ...columns, decodeMs: performance.now() - t0 };
      return Comlink.transfer(result, columnBuffers(columns));
    },

    hasSnapshot(snapshotId: number): boolean {
      return sumsBySnapshot.has(snapshotId);
    },

    /** Squarified layout of `rootId`'s subtree into width × height, returned as a transferable. */
    layout(
      snapshotId: number,
      rootId: number,
      width: number,
      height: number,
    ): { rects: Float32Array; layoutMs: number } {
      const m = requireModel();
      const sums = sumsBySnapshot.get(snapshotId);
      if (!sums) throw new Error(`layout: snapshot ${String(snapshotId)} not loaded`);
      const t0 = performance.now();
      const rects = layoutTreemap(m, sums, rootId, width, height);
      const layoutMs = performance.now() - t0;
      return Comlink.transfer({ rects, layoutMs }, [rects.buffer]);
    },
  };
}

export type LayoutApi = ReturnType<typeof createLayoutApi>;

/** Something Comlink can talk to and that can be shut down: a Worker or a MessagePort. */
export interface LayoutEndpoint extends Comlink.Endpoint {
  terminate(): void;
}

/** Serve the layout API on the main thread (no worker) — used by the performance lab. */
export function mainThreadEndpoint(): LayoutEndpoint {
  const { port1, port2 } = new MessageChannel();
  Comlink.expose(createLayoutApi(), port2);
  return Object.assign(port1, {
    terminate() {
      port1.close();
      port2.close();
    },
  });
}
