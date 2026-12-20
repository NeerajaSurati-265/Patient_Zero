/**
 * Colour buckets for the canvas. Colours come from CSS custom properties
 * (design tokens), so the treemap follows the theme without hard-coded hex.
 *
 * The renderer batches rectangles by bucket index: one fillStyle change per
 * bucket per frame instead of one per rectangle.
 */
import { ENTROPY_SCALE, STATUS } from './columns';

export type ColourMode = 'change' | 'entropy' | 'infection';

export const BUCKET = {
  CLEAN_0: 0,
  MODIFIED: 4,
  ADDED: 5,
  DELETED: 6,
  ENCRYPTED: 7,
  ENTROPY_0: 8,
  SHARE_0: 16,
  FRAME: 24,
  FRAME_ALT: 25,
  HEADER: 26,
  GAP: 27,
} as const;
export const BUCKET_COUNT = 28;
const ENTROPY_STEPS = 8;
const SHARE_STEPS = 8;

export interface Palette {
  fills: (string | CanvasPattern)[];
  label: string;
  labelMuted: string;
  hover: string;
  pulse: string;
  encrypted: string;
  /** Vermilion for small text (encrypted counts): darker than `encrypted` so it passes AA. */
  encryptedText: string;
  glow: string;
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColour(value: string): Rgb {
  const v = value.trim();
  if (v.startsWith('#')) {
    const hex = v.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: 1,
    };
  }
  const nums = v.match(/[\d.]+/g)?.map(Number) ?? [];
  return { r: nums[0] ?? 0, g: nums[1] ?? 0, b: nums[2] ?? 0, a: nums[3] ?? 1 };
}

export function mix(a: Rgb, b: Rgb, t: number): string {
  const k = Math.min(1, Math.max(0, t));
  const r = Math.round(a.r + (b.r - a.r) * k);
  const g = Math.round(a.g + (b.g - a.g) * k);
  const bl = Math.round(a.b + (b.b - a.b) * k);
  return `rgb(${String(r)} ${String(g)} ${String(bl)})`;
}

type TokenReader = (name: string) => string;

export function cssTokenReader(el: Element = document.documentElement): TokenReader {
  const styles = getComputedStyle(el);
  return (name) => styles.getPropertyValue(name).trim() || '#808080';
}

function hatchPattern(base: string, hatch: string): CanvasPattern | string {
  if (typeof document === 'undefined') return base;
  const tile = document.createElement('canvas');
  tile.width = 6;
  tile.height = 6;
  const ctx = tile.getContext('2d');
  if (!ctx) return base;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 6, 6);
  ctx.strokeStyle = hatch;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-1, 7);
  ctx.lineTo(7, -1);
  ctx.moveTo(-1, 1);
  ctx.lineTo(1, -1);
  ctx.moveTo(5, 7);
  ctx.lineTo(7, 5);
  ctx.stroke();
  return ctx.createPattern(tile, 'repeat') ?? base;
}

export function buildPalette(read: TokenReader = cssTokenReader()): Palette {
  const fills: (string | CanvasPattern)[] = new Array<string>(BUCKET_COUNT).fill('#808080');
  for (let i = 0; i < 4; i += 1) fills[BUCKET.CLEAN_0 + i] = read(`--tm-clean-${String(i)}`);
  fills[BUCKET.MODIFIED] = read('--tm-modified');
  fills[BUCKET.ADDED] = read('--tm-added');
  fills[BUCKET.DELETED] = hatchPattern(read('--tm-deleted'), read('--tm-deleted-hatch'));
  fills[BUCKET.ENCRYPTED] = read('--tm-encrypted');
  for (let i = 0; i < ENTROPY_STEPS; i += 1) {
    fills[BUCKET.ENTROPY_0 + i] = read(`--tm-entropy-${String(i)}`);
  }
  const clean = parseColour(read('--tm-clean-1'));
  const hot = parseColour(read('--tm-encrypted'));
  for (let i = 0; i < SHARE_STEPS; i += 1) {
    fills[BUCKET.SHARE_0 + i] = mix(
      clean,
      hot,
      i === 0 ? 0 : 0.25 + (0.75 * i) / (SHARE_STEPS - 1),
    );
  }
  fills[BUCKET.FRAME] = read('--tm-frame');
  fills[BUCKET.FRAME_ALT] = read('--tm-frame-alt');
  fills[BUCKET.HEADER] = read('--tm-header');
  fills[BUCKET.GAP] = read('--tm-gap');
  return {
    fills,
    label: read('--tm-label'),
    labelMuted: read('--ink-3'),
    hover: read('--tm-hover'),
    pulse: read('--tm-pulse'),
    encrypted: read('--tm-encrypted'),
    encryptedText: read('--infection-ink'),
    glow: read('--infection-glow'),
  };
}

/** Map a file extension to one of four clean-specimen shades, for texture. */
const EXT_GROUP: Record<string, number> = {
  xlsx: 0,
  docx: 0,
  pdf: 0,
  pptx: 0,
  csv: 0,
  eml: 0,
  ts: 1,
  tsx: 1,
  py: 1,
  md: 1,
  json: 1,
  yaml: 1,
  sql: 1,
  sh: 1,
  log: 1,
  txt: 1,
  svg: 1,
  png: 2,
  jpg: 2,
  psd: 2,
  mp4: 2,
  zip: 3,
  gz: 3,
};

export function extGroupOf(path: string): number {
  const dot = path.lastIndexOf('.');
  if (dot < 0) return 1;
  return EXT_GROUP[path.slice(dot + 1)] ?? 1;
}

export function entropyBucket(entropyByte: number): number {
  const bits = entropyByte / ENTROPY_SCALE;
  const step = Math.floor(((bits - 3.5) / 4.5) * ENTROPY_STEPS);
  return BUCKET.ENTROPY_0 + Math.min(ENTROPY_STEPS - 1, Math.max(0, step));
}

export function leafBucket(
  mode: ColourMode,
  status: number,
  entropyByte: number,
  extGroup: number,
): number {
  if (status === STATUS.ENCRYPTED) return BUCKET.ENCRYPTED;
  if (mode === 'entropy') return entropyBucket(entropyByte);
  if (mode === 'change') {
    if (status === STATUS.MODIFIED) return BUCKET.MODIFIED;
    if (status === STATUS.ADDED) return BUCKET.ADDED;
    if (status === STATUS.DELETED) return BUCKET.DELETED;
  }
  return BUCKET.CLEAN_0 + extGroup;
}

export function shareBucket(share: number): number {
  if (share <= 0) return BUCKET.SHARE_0;
  return (
    BUCKET.SHARE_0 + Math.max(1, Math.min(SHARE_STEPS - 1, Math.round(share * (SHARE_STEPS - 1))))
  );
}

/** Colour of a folder drawn as one block because its files are too small to see. */
export function aggregateBucket(
  mode: ColourMode,
  infectedShare: number,
  changedShare: number,
  meanEntropy: number,
): number {
  if (infectedShare > 0) return shareBucket(infectedShare);
  if (mode === 'entropy') return entropyBucket(meanEntropy * ENTROPY_SCALE);
  if (mode === 'change' && changedShare > 0.2) return BUCKET.MODIFIED;
  return BUCKET.CLEAN_0 + 1;
}
