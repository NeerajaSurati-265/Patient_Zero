/**
 * Orchestrates data → worker → engine for the treemap.
 *
 * - Fetches tree payloads through a fetcher (Apollo in the app, fixtures in tests).
 * - Decodes them and computes layouts in the Web Worker.
 * - Keeps the 100k-element arrays here, outside React. React only stores ids.
 * - "Latest request wins": while scrubbing quickly, stale results are dropped.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { decodeInt32, decodeUint8 } from '../../lib/base64';
import { recordSample } from '../../lib/perf';
import type { SnapshotColumns, TreeBlobPayload } from './columns';
import type { LayoutApi, LayoutEndpoint } from './layoutApi';
import type { Frame, Transition, TreemapEngine, Viewport } from './TreemapEngine';
import { extGroupOf } from './palette';
import { buildTreeModel, isAncestor } from './treeModel';
import type { TreeModel } from './treeModel';

export interface TreeStructurePayload {
  count: number;
  paths: string[];
  parent: string;
  isDir: string;
  users: string[];
}

export interface Fetchers {
  structure: () => Promise<TreeStructurePayload>;
  blob: (snapshotId: number) => Promise<TreeBlobPayload>;
}

/** Small reactive status so React can show loading states and breadcrumbs. */
export interface TreemapStatus {
  ready: boolean;
  error: string | null;
  frameSnapshotId: number | null;
  frameRootId: number;
  loading: boolean;
}

export const useTreemapStatus = create<TreemapStatus>()(() => ({
  ready: false,
  error: null,
  frameSnapshotId: null,
  frameRootId: 0,
  loading: false,
}));

const LAYOUT_CACHE = 16;

export class TreemapController {
  model: TreeModel | null = null;
  paths: string[] = [];
  users: string[] = [];
  extGroup: Uint8Array = new Uint8Array(0);

  private worker: LayoutEndpoint | null = null;
  private remote: Comlink.Remote<LayoutApi> | null = null;
  private readonly fetchers: Fetchers;
  private readonly workerFactory: () => LayoutEndpoint;
  private engine: TreemapEngine | null = null;
  private readonly columns = new Map<number, SnapshotColumns>();
  private readonly pending = new Map<number, Promise<SnapshotColumns>>();
  private readonly layouts = new Map<string, Float32Array>();
  private structurePromise: Promise<void> | null = null;
  private requestToken = 0;
  private snapshotId: number | null = null;
  private rootId = 0;
  constructor(fetchers: Fetchers, workerFactory?: () => LayoutEndpoint) {
    this.fetchers = fetchers;
    this.workerFactory =
      workerFactory ??
      (() => new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' }));
  }

  /** The worker is created lazily, so constructing a controller is cheap and side-effect free. */
  private get api(): Comlink.Remote<LayoutApi> {
    if (!this.remote) {
      this.worker = this.workerFactory();
      this.remote = Comlink.wrap<LayoutApi>(this.worker);
    }
    return this.remote;
  }

  attach(engine: TreemapEngine): void {
    this.engine = engine;
    if (this.model) engine.setModel(this.model, this.paths, this.extGroup);
  }

  /**
   * Stop the worker and forget everything derived from it. The controller can
   * be used again afterwards (React StrictMode unmounts and remounts once in dev).
   */
  dispose(): void {
    this.remote?.[Comlink.releaseProxy]();
    this.worker?.terminate();
    this.remote = null;
    this.worker = null;
    this.structurePromise = null;
    this.columns.clear();
    this.pending.clear();
    this.layouts.clear();
    this.requestToken += 1;
    useTreemapStatus.setState({ ready: false, frameSnapshotId: null });
  }

  get currentColumns(): SnapshotColumns | null {
    return this.engine?.currentFrame?.cols ?? null;
  }

  columnsFor(snapshotId: number): SnapshotColumns | null {
    return this.columns.get(snapshotId) ?? null;
  }

  // --- loading ------------------------------------------------------------------------------

  loadStructure(): Promise<void> {
    this.structurePromise ??= (async () => {
      try {
        const s = await this.fetchers.structure();
        const parent = decodeInt32(s.parent);
        const isDir = decodeUint8(s.isDir);
        this.model = buildTreeModel(parent, isDir);
        this.paths = s.paths;
        this.users = s.users;
        this.extGroup = Uint8Array.from(s.paths, (p) => extGroupOf(p));
        await this.api.init(s.parent, s.isDir);
        this.engine?.setModel(this.model, this.paths, this.extGroup);
        useTreemapStatus.setState({ ready: true, error: null });
      } catch (err) {
        this.structurePromise = null;
        useTreemapStatus.setState({ error: errorMessage(err) });
        throw err;
      }
    })();
    return this.structurePromise;
  }

  ensureSnapshot(snapshotId: number): Promise<SnapshotColumns> {
    const have = this.columns.get(snapshotId);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(snapshotId);
    if (!p) {
      p = (async () => {
        await this.loadStructure();
        const blob = await this.fetchers.blob(snapshotId);
        const cols = await this.api.loadSnapshot(blob);
        recordSample('decode', cols.decodeMs);
        this.columns.set(snapshotId, cols);
        return cols;
      })().finally(() => this.pending.delete(snapshotId));
      this.pending.set(snapshotId, p);
    }
    return p;
  }

  private async layoutFor(
    snapshotId: number,
    rootId: number,
    width: number,
    height: number,
  ): Promise<Float32Array> {
    const key = `${String(snapshotId)}:${String(rootId)}:${String(width)}x${String(height)}`;
    const hit = this.layouts.get(key);
    if (hit) {
      this.layouts.delete(key);
      this.layouts.set(key, hit);
      return hit;
    }
    await this.ensureSnapshot(snapshotId);
    const { rects, layoutMs } = await this.api.layout(snapshotId, rootId, width, height);
    recordSample('layout', layoutMs);
    this.layouts.set(key, rects);
    while (this.layouts.size > LAYOUT_CACHE) {
      const oldest = this.layouts.keys().next().value;
      if (oldest === undefined) break;
      this.layouts.delete(oldest);
    }
    return rects;
  }

  private async buildFrame(snapshotId: number, rootId: number): Promise<Frame | null> {
    const engine = this.engine;
    if (!engine) return null;
    const { width, height } = engine.size;
    const [cols, rects] = await Promise.all([
      this.ensureSnapshot(snapshotId),
      this.layoutFor(snapshotId, rootId, width, height),
    ]);
    return { snapshotId, rootId, width, height, rects, cols };
  }

  // --- showing -------------------------------------------------------------------------------

  /** Show a snapshot at the current zoom root. */
  async showSnapshot(snapshotId: number, transition: Transition = 'fade'): Promise<void> {
    this.snapshotId = snapshotId;
    const token = ++this.requestToken;
    useTreemapStatus.setState({ loading: true });
    try {
      const frame = await this.buildFrame(snapshotId, this.rootId);
      if (!frame || token !== this.requestToken) return;
      this.engine?.setFrame(frame, transition);
      useTreemapStatus.setState({
        frameSnapshotId: snapshotId,
        frameRootId: this.rootId,
        loading: false,
        error: null,
      });
    } catch (err) {
      if (token === this.requestToken) {
        useTreemapStatus.setState({ loading: false, error: errorMessage(err) });
      }
    }
  }

  /** Zoom to a folder: tween the viewport, then swap in a fresh layout of that subtree. */
  async zoomTo(rootId: number): Promise<void> {
    const engine = this.engine;
    const model = this.model;
    if (!engine || !model || this.snapshotId === null || rootId === this.rootId) return;
    const from = this.rootId;
    this.rootId = rootId;
    const sid = this.snapshotId;
    const token = ++this.requestToken;
    const zoomingIn = isAncestor(model, from, rootId);

    if (zoomingIn) {
      const target = engine.getLayoutRect(rootId);
      const framePromise = this.buildFrame(sid, rootId);
      if (target) await engine.animateViewport(target, 250);
      const frame = await framePromise;
      if (!frame || token !== this.requestToken) return;
      engine.setFrame(frame, 'fade');
    } else {
      const frame = await this.buildFrame(sid, rootId);
      if (!frame || token !== this.requestToken) return;
      const o = from * 4;
      const start: Viewport | undefined =
        (frame.rects[o + 2] ?? 0) > 0
          ? {
              x: frame.rects[o] ?? 0,
              y: frame.rects[o + 1] ?? 0,
              w: frame.rects[o + 2] ?? 1,
              h: frame.rects[o + 3] ?? 1,
            }
          : undefined;
      engine.setFrame(frame, 'none', start);
      if (start) await engine.animateViewport({ x: 0, y: 0, w: frame.width, h: frame.height });
    }
    useTreemapStatus.setState({ frameSnapshotId: sid, frameRootId: rootId });
  }

  async resize(width: number, height: number): Promise<void> {
    const engine = this.engine;
    if (!engine) return;
    const { width: w0, height: h0 } = engine.size;
    if (Math.floor(width) === w0 && Math.floor(height) === h0 && engine.currentFrame) return;
    engine.resize(width, height);
    if (this.snapshotId !== null) await this.showSnapshot(this.snapshotId, 'none');
  }

  /** Warm the caches for snapshots we are likely to show next. */
  prefetch(snapshotIds: number[]): void {
    const engine = this.engine;
    if (!engine) return;
    const { width, height } = engine.size;
    const root = this.rootId;
    const run = (): void => {
      for (const id of snapshotIds) {
        void this.layoutFor(id, root, width, height).catch(() => undefined);
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 500 });
    } else {
      setTimeout(run, 50);
    }
  }

  get currentRoot(): number {
    return this.rootId;
  }

  get engineRef(): TreemapEngine | null {
    return this.engine;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
