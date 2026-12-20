/**
 * Imperative canvas renderer for the treemap. React mounts it once and talks
 * to it through methods; hover, zoom tweens and transitions never re-render React.
 *
 * Three stacked canvases:
 *   main — the treemap itself
 *   fade — the previous frame, faded or wiped away on snapshot change
 *   fx   — hover outline, patient-zero marker, pulse rings (cheap to redraw)
 */
import { easeOutCubic, prefersReducedMotion } from '../../lib/motion';
import { recordSample } from '../../lib/perf';
import type { SnapshotColumns } from './columns';
import { STATUS } from './columns';
import type { HitGrid, HitItems } from './hitGrid';
import { buildHitGrid, createHitItems, hitTest, pushHitItem } from './hitGrid';
import type { Inset } from './layout';
import { contentInset, hasHeader } from './layout';
import type { ColourMode, Palette } from './palette';
import { aggregateBucket, BUCKET, BUCKET_COUNT, leafBucket } from './palette';
import type { TreeModel } from './treeModel';

export interface Frame {
  snapshotId: number;
  rootId: number;
  width: number;
  height: number;
  rects: Float32Array;
  cols: SnapshotColumns;
}

export interface Viewport {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Transition = 'none' | 'fade' | 'ripple';

export interface EngineCallbacks {
  onHover: (id: number, clientX: number, clientY: number) => void;
  onClick: (id: number) => void;
}

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Files smaller than this (CSS px) are not drawn; their folder shows an aggregate colour. */
export const MIN_LEAF_PX = 2;
/** Folders smaller than this are drawn as one aggregated block. */
export const MIN_FOLDER_PX = 5;
const MAX_LAYERS = 40;
const LEAF_LAYER = MAX_LAYERS - 1;
const FADE_MS = 200;
const RIPPLE_MS = 620;
const PULSE_MS = 1400;

interface Pulse {
  id: number;
  start: number;
}

export class TreemapEngine {
  private readonly main: HTMLCanvasElement;
  private readonly fade: HTMLCanvasElement;
  private readonly fx: HTMLCanvasElement;
  private readonly prev: HTMLCanvasElement;
  private readonly callbacks: EngineCallbacks;

  private model: TreeModel | null = null;
  private names: string[] = [];
  private extGroup: Uint8Array = new Uint8Array(0);
  private palette: Palette | null = null;
  private mode: ColourMode = 'change';
  private frame: Frame | null = null;
  private viewport: Viewport = { x: 0, y: 0, w: 1, h: 1 };
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;

  private batchRects = new Float32Array(0);
  private batchKeys = new Uint16Array(0);
  private batchOrder = new Int32Array(0);
  private batchCount = 0;
  private aggStamp = new Uint32Array(0);
  private drawCounter = 0;
  private hitItems: HitItems = createHitItems(0);
  private hitGrid: HitGrid | null = null;
  private labels: { id: number; x: number; y: number; w: number; rel: number }[] = [];
  private charW = 6.2;
  private fontFamily = 'monospace';
  private readonly inset: Inset = { x: 0, y: 0, w: 0, h: 0 };

  private hoverId = -1;
  private markerId = -1;
  private pulses: Pulse[] = [];
  private ripple: { x: number; y: number; start: number } | null = null;
  private tween: {
    from: Viewport;
    to: Viewport;
    start: number;
    dur: number;
    resolve: () => void;
  } | null = null;
  private rafId = 0;
  private pointer: { x: number; y: number; cx: number; cy: number } | null = null;
  private pointerRaf = 0;
  private fadeTimer = 0;
  private disposed = false;

  constructor(
    canvases: { main: HTMLCanvasElement; fade: HTMLCanvasElement; fx: HTMLCanvasElement },
    callbacks: EngineCallbacks,
  ) {
    this.main = canvases.main;
    this.fade = canvases.fade;
    this.fx = canvases.fx;
    this.prev = document.createElement('canvas');
    this.callbacks = callbacks;
    this.fx.addEventListener('pointermove', this.onPointerMove);
    this.fx.addEventListener('pointerleave', this.onPointerLeave);
    this.fx.addEventListener('click', this.onClick);
  }

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    cancelAnimationFrame(this.pointerRaf);
    window.clearTimeout(this.fadeTimer);
    this.fx.removeEventListener('pointermove', this.onPointerMove);
    this.fx.removeEventListener('pointerleave', this.onPointerLeave);
    this.fx.removeEventListener('click', this.onClick);
  }

  // --- configuration ------------------------------------------------------------

  setModel(model: TreeModel, paths: string[], extGroup: Uint8Array): void {
    this.model = model;
    this.names = paths.map((p) => p.slice(p.lastIndexOf('/') + 1) || '/');
    this.extGroup = extGroup;
    this.aggStamp = new Uint32Array(model.count);
    this.hitItems = createHitItems(model.count);
    this.ensureBatchCapacity(model.count * 2 + 16);
  }

  setPalette(palette: Palette, fontFamily: string): void {
    this.palette = palette;
    this.fontFamily = fontFamily;
    const ctx = this.main.getContext('2d');
    if (ctx) {
      ctx.font = `500 10px ${fontFamily}`;
      this.charW = ctx.measureText('MMMMMMMMMM').width / 10 || 6.2;
    }
    this.redraw();
  }

  setColourMode(mode: ColourMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.redraw();
  }

  resize(width: number, height: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssW = Math.max(1, Math.floor(width));
    this.cssH = Math.max(1, Math.floor(height));
    this.dpr = dpr;
    for (const c of [this.main, this.fade, this.fx, this.prev]) {
      c.width = Math.round(this.cssW * dpr);
      c.height = Math.round(this.cssH * dpr);
      if (c !== this.prev) {
        c.style.width = `${String(this.cssW)}px`;
        c.style.height = `${String(this.cssH)}px`;
      }
    }
  }

  get size(): { width: number; height: number } {
    return { width: this.cssW, height: this.cssH };
  }

  get currentFrame(): Frame | null {
    return this.frame;
  }

  // --- frames & transitions ---------------------------------------------------------

  setFrame(frame: Frame, transition: Transition = 'none', viewport?: Viewport): void {
    const reduced = prefersReducedMotion();
    const kind: Transition = reduced || !this.frame ? 'none' : transition;
    if (kind !== 'none') this.snapshotPrevious();
    this.frame = frame;
    this.viewport = viewport ?? { x: 0, y: 0, w: frame.width, h: frame.height };
    this.draw(true);
    if (kind === 'fade') this.startFade();
    if (kind === 'ripple') this.startRipple();
    this.drawFx();
  }

  /** Re-render the current frame (colour mode or theme changed). No new layout. */
  redraw(): void {
    if (this.frame) this.draw(true);
    this.drawFx();
  }

  /** Animate the viewport (zoom). Resolves when the tween ends. */
  animateViewport(to: Viewport, durationMs = 250): Promise<void> {
    if (!this.frame || prefersReducedMotion()) {
      this.viewport = to;
      this.draw(true);
      return Promise.resolve();
    }
    this.tween?.resolve();
    return new Promise((resolve) => {
      this.tween = {
        from: { ...this.viewport },
        to,
        start: performance.now(),
        dur: durationMs,
        resolve,
      };
      this.schedule();
    });
  }

  private snapshotPrevious(): void {
    const ctx = this.prev.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.prev.width, this.prev.height);
    ctx.drawImage(this.main, 0, 0);
  }

  private startFade(): void {
    const ctx = this.fade.getContext('2d');
    if (!ctx) return;
    this.ripple = null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.fade.width, this.fade.height);
    ctx.drawImage(this.prev, 0, 0);
    const style = this.fade.style;
    style.transition = 'none';
    style.opacity = '1';
    this.fade.getBoundingClientRect(); // force a style flush so the transition starts from 1
    style.transition = `opacity ${String(FADE_MS)}ms var(--ease-out)`;
    style.opacity = '0';
    window.clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => {
      ctx.clearRect(0, 0, this.fade.width, this.fade.height);
    }, FADE_MS + 40);
  }

  private startRipple(): void {
    const origin = this.markerId >= 0 ? this.getScreenRect(this.markerId) : null;
    const x = origin ? origin.x + origin.w / 2 : this.cssW * 0.3;
    const y = origin ? origin.y + origin.h / 2 : this.cssH * 0.3;
    this.fade.style.transition = 'none';
    this.fade.style.opacity = '1';
    this.ripple = { x, y, start: performance.now() };
    this.schedule();
  }

  // --- markers ---------------------------------------------------------------------

  setHover(id: number): void {
    if (id === this.hoverId) return;
    this.hoverId = id;
    this.drawFx();
  }

  setMarker(id: number | null): void {
    this.markerId = id ?? -1;
    this.drawFx();
  }

  pulse(id: number): void {
    this.pulses.push({ id, start: performance.now() });
    this.schedule();
  }

  // --- geometry ----------------------------------------------------------------------

  getScreenRect(id: number): ScreenRect | null {
    const f = this.frame;
    if (!f || id < 0 || id >= f.rects.length / 4) return null;
    const o = id * 4;
    const w = f.rects[o + 2] ?? 0;
    const h = f.rects[o + 3] ?? 0;
    if (w <= 0 || h <= 0) return null;
    const v = this.viewport;
    const sx = this.cssW / v.w;
    const sy = this.cssH / v.h;
    return {
      x: ((f.rects[o] ?? 0) - v.x) * sx,
      y: ((f.rects[o + 1] ?? 0) - v.y) * sy,
      w: w * sx,
      h: h * sy,
    };
  }

  /** Layout-space rect of a node in the current frame (for zoom tweens). */
  getLayoutRect(id: number): Viewport | null {
    const f = this.frame;
    if (!f) return null;
    const o = id * 4;
    const w = f.rects[o + 2] ?? 0;
    const h = f.rects[o + 3] ?? 0;
    if (w <= 0 || h <= 0) return null;
    return { x: f.rects[o] ?? 0, y: f.rects[o + 1] ?? 0, w, h };
  }

  hitTestAt(x: number, y: number): number {
    if (!this.hitGrid) return -1;
    const t0 = performance.now();
    const id = hitTest(this.hitGrid, x, y);
    recordSample('hitTest', performance.now() - t0);
    return id;
  }

  // --- animation loop -------------------------------------------------------------------

  private schedule(): void {
    if (this.rafId || this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.rafId = 0;
    let again = false;
    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.dur);
      const e = easeOutCubic(t);
      const { from, to } = this.tween;
      this.viewport = {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        w: from.w + (to.w - from.w) * e,
        h: from.h + (to.h - from.h) * e,
      };
      const done = t >= 1;
      this.draw(done);
      if (done) {
        const resolve = this.tween.resolve;
        this.tween = null;
        resolve();
      } else {
        again = true;
      }
    }
    if (this.ripple) again = this.drawRipple(now) || again;
    if (this.pulses.length > 0) {
      this.pulses = this.pulses.filter((p) => now - p.start < PULSE_MS * 3);
      again = again || this.pulses.length > 0;
    }
    this.drawFx(now);
    if (again) this.schedule();
  };

  private drawRipple(now: number): boolean {
    const r = this.ripple;
    const ctx = this.fade.getContext('2d');
    if (!r || !ctx) return false;
    const t = Math.min(1, (now - r.start) / RIPPLE_MS);
    const maxR = Math.hypot(Math.max(r.x, this.cssW - r.x), Math.max(r.y, this.cssH - r.y));
    const radius = easeOutCubic(t) * maxR;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.fade.width, this.fade.height);
    if (t < 1) {
      ctx.drawImage(this.prev, 0, 0);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      const g = ctx.createRadialGradient(r.x, r.y, Math.max(0, radius - 60), r.x, r.y, radius + 1);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      if (this.palette) {
        ctx.strokeStyle = this.palette.pulse;
        ctx.globalAlpha = 0.55 * (1 - t);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      return true;
    }
    this.ripple = null;
    return false;
  }

  // --- main draw ---------------------------------------------------------------------------

  private ensureBatchCapacity(n: number): void {
    if (this.batchKeys.length >= n) return;
    this.batchRects = new Float32Array(n * 4);
    this.batchKeys = new Uint16Array(n);
    this.batchOrder = new Int32Array(n);
  }

  private push(layer: number, bucket: number, x: number, y: number, w: number, h: number): void {
    const i = this.batchCount;
    if (i >= this.batchKeys.length) this.growBatch();
    this.batchKeys[i] = Math.min(layer, LEAF_LAYER) * BUCKET_COUNT + bucket;
    const o = i * 4;
    this.batchRects[o] = x;
    this.batchRects[o + 1] = y;
    this.batchRects[o + 2] = w;
    this.batchRects[o + 3] = h;
    this.batchCount = i + 1;
  }

  private growBatch(): void {
    const rects = new Float32Array(this.batchRects.length * 2);
    rects.set(this.batchRects);
    const keys = new Uint16Array(this.batchKeys.length * 2);
    keys.set(this.batchKeys);
    this.batchRects = rects;
    this.batchKeys = keys;
    this.batchOrder = new Int32Array(keys.length);
  }

  private draw(buildHits: boolean): void {
    const f = this.frame;
    const model = this.model;
    const palette = this.palette;
    const ctx = this.main.getContext('2d');
    if (!f || !model || !palette || !ctx) return;
    const t0 = performance.now();

    this.drawCounter = (this.drawCounter + 1) >>> 0;
    const stamp = this.drawCounter;
    this.batchCount = 0;
    this.labels = [];
    const hits = this.hitItems;
    hits.count = 0;

    const { rects, cols } = f;
    const { status, entropy, infectedShare, changedShare, meanEntropy } = cols;
    const v = this.viewport;
    const sx = this.cssW / v.w;
    const sy = this.cssH / v.h;
    const W = this.cssW;
    const H = this.cssH;
    const mode = this.mode;
    const rootDepth = model.depth[f.rootId] ?? 0;
    const end = model.subtreeEnd[f.rootId] ?? f.rootId + 1;
    const inset = this.inset;

    let i = f.rootId + 1;
    while (i < end) {
      const o = i * 4;
      const lw = rects[o + 2] ?? 0;
      const lh = rects[o + 3] ?? 0;
      if (lw <= 0 || lh <= 0) {
        i = model.subtreeEnd[i] ?? i + 1;
        continue;
      }
      const x = ((rects[o] ?? 0) - v.x) * sx;
      const y = ((rects[o + 1] ?? 0) - v.y) * sy;
      const w = lw * sx;
      const h = lh * sy;
      if (x >= W || y >= H || x + w <= 0 || y + h <= 0) {
        i = model.subtreeEnd[i] ?? i + 1;
        continue;
      }
      const rel = (model.depth[i] ?? 0) - rootDepth;
      if (model.isDir[i]) {
        if (w < MIN_FOLDER_PX || h < MIN_FOLDER_PX) {
          const b = aggregateBucket(
            mode,
            infectedShare[i] ?? 0,
            changedShare[i] ?? 0,
            meanEntropy[i] ?? 0,
          );
          this.push(LEAF_LAYER, b, x, y, w, h);
          if (buildHits) pushHitItem(hits, i, x, y, w, h);
          i = model.subtreeEnd[i] ?? i + 1;
          continue;
        }
        const frameBucket =
          rel === 1 ? BUCKET.GAP : rel % 2 === 0 ? BUCKET.FRAME : BUCKET.FRAME_ALT;
        this.push(rel * 2, frameBucket, x, y, w, h);
        if (hasHeader(rel, lw, lh)) {
          contentInset(rel, lw, lh, inset);
          const hh = inset.y * sy;
          if (rel > 1) this.push(rel * 2 + 1, BUCKET.HEADER, x, y, w, hh);
          if (buildHits) pushHitItem(hits, i, x, y, w, hh);
          if (w > 40 && hh > 9) this.labels.push({ id: i, x, y, w, rel });
        }
        i += 1;
        continue;
      }
      if (w < MIN_LEAF_PX || h < MIN_LEAF_PX) {
        const p = model.parent[i] ?? 0;
        if (this.aggStamp[p] !== stamp) {
          this.aggStamp[p] = stamp;
          const po = p * 4;
          contentInset(rel - 1, rects[po + 2] ?? 0, rects[po + 3] ?? 0, inset);
          const b = aggregateBucket(
            mode,
            infectedShare[p] ?? 0,
            changedShare[p] ?? 0,
            meanEntropy[p] ?? 0,
          );
          this.push(
            (rel - 1) * 2 + 1,
            b,
            ((rects[po] ?? 0) + inset.x - v.x) * sx,
            ((rects[po + 1] ?? 0) + inset.y - v.y) * sy,
            inset.w * sx,
            inset.h * sy,
          );
        }
        i += 1;
        continue;
      }
      const bucket = leafBucket(mode, status[i] ?? 0, entropy[i] ?? 0, this.extGroup[i] ?? 1);
      const gap = w > 4 && h > 4 ? 1 : w > 2.5 && h > 2.5 ? 0.5 : 0;
      this.push(LEAF_LAYER, bucket, x, y, w - gap, h - gap);
      if (buildHits) pushHitItem(hits, i, x, y, w, h);
      i += 1;
    }

    this.flushBatches(ctx, palette);
    this.drawLabels(ctx, palette, cols);
    if (buildHits) this.hitGrid = buildHitGrid(hits, W, H);
    recordSample('draw', performance.now() - t0);
    recordSample('rects', this.batchCount);
  }

  private flushBatches(ctx: CanvasRenderingContext2D, palette: Palette): void {
    const n = this.batchCount;
    const keys = this.batchKeys;
    const KEYS = MAX_LAYERS * BUCKET_COUNT;
    // Counting sort by (layer, colour): parents under children, one fillStyle per bucket.
    const counts = new Int32Array(KEYS + 1);
    for (let i = 0; i < n; i += 1) {
      const k = (keys[i] ?? 0) + 1;
      counts[k] = (counts[k] ?? 0) + 1;
    }
    for (let k = 1; k <= KEYS; k += 1) counts[k] = (counts[k] ?? 0) + (counts[k - 1] ?? 0);
    const order = this.batchOrder;
    const fill = counts.slice(0, KEYS);
    for (let i = 0; i < n; i += 1) {
      const k = keys[i] ?? 0;
      const slot = fill[k] ?? 0;
      order[slot] = i;
      fill[k] = slot + 1;
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.fills[BUCKET.GAP] ?? '#000';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    const r = this.batchRects;
    for (let k = 0; k < KEYS; k += 1) {
      const from = counts[k] ?? 0;
      const to = counts[k + 1] ?? 0;
      if (from === to) continue;
      ctx.fillStyle = palette.fills[k % BUCKET_COUNT] ?? '#000';
      for (let s = from; s < to; s += 1) {
        const o = (order[s] ?? 0) * 4;
        ctx.fillRect(r[o] ?? 0, r[o + 1] ?? 0, r[o + 2] ?? 0, r[o + 3] ?? 0);
      }
    }
  }

  private drawLabels(ctx: CanvasRenderingContext2D, palette: Palette, cols: SnapshotColumns): void {
    if (this.labels.length === 0) return;
    ctx.textBaseline = 'middle';
    const charW = this.charW;
    for (const l of this.labels) {
      const top = l.rel === 1;
      ctx.font = top ? `600 10px ${this.fontFamily}` : `500 10px ${this.fontFamily}`;
      const raw = this.names[l.id] ?? '';
      const name = top ? raw.toUpperCase() : raw;
      const enc = cols.encryptedCount[l.id] ?? 0;
      const tag = enc > 0 ? ` ${formatShort(enc)}` : '';
      const room = Math.floor((l.w - 8) / (charW * (top ? 1.06 : 1)));
      if (room < 3) continue;
      const text = name.length > room ? `${name.slice(0, Math.max(1, room - 1))}…` : name;
      ctx.fillStyle = palette.label;
      ctx.fillText(text, l.x + 4, l.y + 8);
      if (tag && room > text.length + tag.length + 2) {
        const tx = l.x + 4 + (text.length + 1) * charW;
        ctx.fillStyle = palette.encrypted;
        ctx.fillRect(tx, l.y + 5, 6, 6);
        ctx.fillStyle = palette.encryptedText;
        ctx.fillText(tag, tx + 7, l.y + 8);
      }
    }
  }

  // --- fx layer --------------------------------------------------------------------------------

  private drawFx(now = performance.now()): void {
    const ctx = this.fx.getContext('2d');
    const palette = this.palette;
    if (!ctx || !palette) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.fx.width, this.fx.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.markerId >= 0) {
      const r = this.getScreenRect(this.markerId);
      if (r) {
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const size = Math.max(10, Math.min(r.w, r.h) + 6);
        ctx.strokeStyle = palette.pulse;
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
        ctx.beginPath();
        ctx.moveTo(cx - size, cy);
        ctx.lineTo(cx - size / 2 - 2, cy);
        ctx.moveTo(cx + size / 2 + 2, cy);
        ctx.lineTo(cx + size, cy);
        ctx.moveTo(cx, cy - size);
        ctx.lineTo(cx, cy - size / 2 - 2);
        ctx.moveTo(cx, cy + size / 2 + 2);
        ctx.lineTo(cx, cy + size);
        ctx.stroke();
      }
    }
    for (const p of this.pulses) {
      const r = this.getScreenRect(p.id);
      if (!r) continue;
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      for (let k = 0; k < 3; k += 1) {
        const t = (now - p.start - k * (PULSE_MS / 3)) / PULSE_MS;
        if (t < 0 || t > 1) continue;
        ctx.strokeStyle = palette.pulse;
        ctx.globalAlpha = 1 - t;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 6 + easeOutCubic(t) * 70, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (this.hoverId >= 0) {
      const r = this.getScreenRect(this.hoverId);
      if (r) {
        ctx.strokeStyle = palette.hover;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(r.x + 0.75, r.y + 0.75, Math.max(1, r.w - 1.5), Math.max(1, r.h - 1.5));
      }
    }
  }

  // --- pointer -----------------------------------------------------------------------------------

  private readonly onPointerMove = (e: PointerEvent): void => {
    const box = this.fx.getBoundingClientRect();
    this.pointer = {
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      cx: e.clientX,
      cy: e.clientY,
    };
    if (this.pointerRaf) return;
    this.pointerRaf = requestAnimationFrame(() => {
      this.pointerRaf = 0;
      const p = this.pointer;
      if (!p) return;
      const id = this.tween ? -1 : this.hitTestAt(p.x, p.y);
      this.setHover(id);
      this.callbacks.onHover(id, p.cx, p.cy);
    });
  };

  private readonly onPointerLeave = (): void => {
    this.pointer = null;
    this.setHover(-1);
    this.callbacks.onHover(-1, 0, 0);
  };

  private readonly onClick = (e: MouseEvent): void => {
    const box = this.fx.getBoundingClientRect();
    const id = this.hitTestAt(e.clientX - box.left, e.clientY - box.top);
    if (id >= 0) this.callbacks.onClick(id);
  };

  /** Status of a node in the current frame, for the tooltip. */
  statusOf(id: number): number {
    return this.frame?.cols.status[id] ?? STATUS.CLEAN;
  }
}

function formatShort(n: number): string {
  if (n < 1000) return String(n);
  return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
}
