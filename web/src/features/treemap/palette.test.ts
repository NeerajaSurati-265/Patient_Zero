import { STATUS } from './columns';
import {
  aggregateBucket,
  BUCKET,
  buildPalette,
  entropyBucket,
  extGroupOf,
  leafBucket,
  mix,
  parseColour,
  shareBucket,
} from './palette';

describe('colour scales', () => {
  it('always paints encrypted files vermilion, in every mode', () => {
    for (const mode of ['change', 'entropy', 'infection'] as const) {
      expect(leafBucket(mode, STATUS.ENCRYPTED, 255, 0)).toBe(BUCKET.ENCRYPTED);
    }
  });

  it('change mode distinguishes modified, added and deleted', () => {
    expect(leafBucket('change', STATUS.MODIFIED, 160, 0)).toBe(BUCKET.MODIFIED);
    expect(leafBucket('change', STATUS.ADDED, 160, 0)).toBe(BUCKET.ADDED);
    expect(leafBucket('change', STATUS.DELETED, 160, 0)).toBe(BUCKET.DELETED);
    expect(leafBucket('change', STATUS.CLEAN, 160, 2)).toBe(BUCKET.CLEAN_0 + 2);
  });

  it('infection mode ignores ordinary changes', () => {
    expect(leafBucket('infection', STATUS.MODIFIED, 160, 1)).toBe(BUCKET.CLEAN_0 + 1);
  });

  it('entropy buckets increase with entropy and clamp', () => {
    const buckets = [0, 4, 5, 6, 7, 7.9].map((bits) => entropyBucket(bits * 32));
    expect(buckets).toEqual([...buckets].sort((a, b) => a - b));
    expect(entropyBucket(0)).toBe(BUCKET.ENTROPY_0);
    expect(entropyBucket(255)).toBe(BUCKET.ENTROPY_0 + 7);
  });

  it('aggregate blocks use the infected share', () => {
    expect(shareBucket(0)).toBe(BUCKET.SHARE_0);
    expect(shareBucket(0.01)).toBe(BUCKET.SHARE_0 + 1);
    expect(shareBucket(1)).toBe(BUCKET.SHARE_0 + 7);
    expect(aggregateBucket('change', 0.5, 0, 5)).toBe(shareBucket(0.5));
    expect(aggregateBucket('change', 0, 0.5, 5)).toBe(BUCKET.MODIFIED);
    expect(aggregateBucket('infection', 0, 0.5, 5)).toBe(BUCKET.CLEAN_0 + 1);
  });

  it('groups extensions into specimen shades', () => {
    expect(extGroupOf('/finance/a.xlsx')).toBe(0);
    expect(extGroupOf('/eng/x/main.ts')).toBe(1);
    expect(extGroupOf('/marketing/v.mp4')).toBe(2);
    expect(extGroupOf('/it/backup.gz')).toBe(3);
    expect(extGroupOf('/no-extension')).toBe(1);
  });

  it('parses and mixes token colours', () => {
    expect(parseColour('#d7261e')).toEqual({ r: 215, g: 38, b: 30, a: 1 });
    expect(parseColour('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColour('rgb(215 38 30 / 0.1)')).toEqual({ r: 215, g: 38, b: 30, a: 0.1 });
    const a = parseColour('#000000');
    const b = parseColour('#ffffff');
    expect(mix(a, b, 0.5)).toBe('rgb(128 128 128)');
    expect(mix(a, b, 2)).toBe('rgb(255 255 255)');
  });

  it('builds a full palette from design tokens', () => {
    const p = buildPalette((name) => (name === '--tm-encrypted' ? '#d7261e' : '#808080'));
    expect(p.fills).toHaveLength(28);
    expect(p.fills[BUCKET.ENCRYPTED]).toBe('#d7261e');
    expect(p.encrypted).toBe('#d7261e');
  });
});
