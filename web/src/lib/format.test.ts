import {
  formatBytes,
  formatClock,
  formatCompact,
  formatCount,
  formatDateTime,
  formatDay,
  formatEntropy,
  formatHours,
  formatPercent,
  plural,
  truncatePath,
} from './format';

describe('formatters', () => {
  it('formats counts with thousands separators', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatCount(0)).toBe('0');
  });

  it('formats compact counts', () => {
    expect(formatCompact(999)).toBe('999');
    expect(formatCompact(1530)).toBe('1.5k');
    expect(formatCompact(45109)).toBe('45k');
    expect(formatCompact(2_300_000)).toBe('2.3M');
  });

  it('formats bytes in decimal units', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1500)).toBe('1.5 KB');
    expect(formatBytes(61_300_000_000)).toBe('61 GB');
    expect(formatBytes(-5)).toBe('0 B');
  });

  it('formats entropy and percentages', () => {
    expect(formatEntropy(7.954)).toBe('7.95 bits/byte');
    expect(formatPercent(0.444)).toBe('44%');
    expect(formatPercent(0.4444, 1)).toBe('44.4%');
  });

  it('formats UTC dates regardless of the local time zone', () => {
    expect(formatDay('2026-11-30T04:12:07+00:00')).toBe('Nov 30');
    expect(formatDateTime('2026-11-30T04:12:07+00:00')).toBe('Nov 30, 04:12');
    expect(formatClock('2026-12-01T23:05:00Z')).toBe('23:05');
  });

  it('formats durations', () => {
    expect(formatHours(0.5)).toBe('30 min');
    expect(formatHours(5.2)).toBe('5.2 h');
    expect(formatHours(30)).toBe('30 h');
    expect(formatHours(91)).toBe('3.8 days');
  });

  it('truncates paths from the left and keeps the file name', () => {
    const p = '/finance/invoices/2025/Q1/feb/reconciliations/spec-review-79.pdf';
    expect(truncatePath(p, 100)).toBe(p);
    const short = truncatePath(p, 32);
    expect(short.startsWith('…/')).toBe(true);
    expect(short.endsWith('spec-review-79.pdf')).toBe(true);
    expect(short.length).toBeLessThanOrEqual(32);
  });

  it('pluralises', () => {
    expect(plural(1, 'file')).toBe('1 file');
    expect(plural(2, 'file')).toBe('2 files');
  });
});
