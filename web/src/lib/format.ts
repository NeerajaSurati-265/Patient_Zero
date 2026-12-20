const COUNT = new Intl.NumberFormat('en-US');

export function formatCount(n: number): string {
  return COUNT.format(Math.round(n));
}

export function formatCompact(n: number): string {
  if (Math.abs(n) < 1000) return String(Math.round(n));
  if (Math.abs(n) < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Decimal (SI) units, like macOS Finder: 1 KB = 1000 B. */
export function formatBytes(bytes: number): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const label = BYTE_UNITS[unit] ?? 'B';
  if (unit === 0) return `${String(Math.round(value))} ${label}`;
  return `${value.toFixed(value < 10 ? 1 : 0)} ${label}`;
}

export function formatEntropy(bitsPerByte: number): string {
  return `${bitsPerByte.toFixed(2)} bits/byte`;
}

export function formatPercent(fraction: number, digits = 0): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** "Nov 30" in UTC. The dataset is UTC so the demo reads the same everywhere. */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()] ?? ''} ${String(d.getUTCDate())}`;
}

/** "Nov 30, 04:12" in UTC. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${formatDay(iso)}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "04:12" in UTC. */
export function formatClock(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function formatEpoch(seconds: number): string {
  return seconds > 0 ? formatDateTime(new Date(seconds * 1000).toISOString()) : '—';
}

export function formatHours(hours: number): string {
  if (hours < 1) return `${String(Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)} h`;
  return `${(hours / 24).toFixed(1)} days`;
}

/** Truncate a path from the left, keeping the file name: "…/Q3/vendors/a.pdf". */
export function truncatePath(path: string, maxChars: number): string {
  if (path.length <= maxChars) return path;
  const parts = path.split('/');
  let out = parts.pop() ?? '';
  while (parts.length > 0) {
    const next = `${parts[parts.length - 1] ?? ''}/${out}`;
    if (next.length + 2 > maxChars) break;
    out = next;
    parts.pop();
  }
  return `…/${out}`.slice(-maxChars);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}
