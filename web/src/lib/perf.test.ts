import { percentile, recordSample, resetSamples, summarize } from './perf';

describe('perf harness', () => {
  beforeEach(() => resetSamples());

  it('computes nearest-rank percentiles', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(v, 50)).toBe(50);
    expect(percentile(v, 95)).toBe(95);
    expect(percentile([], 50)).toBe(0);
  });

  it('summarises recorded samples', () => {
    [4, 8, 2, 16].forEach((v) => recordSample('draw', v));
    const s = summarize('draw');
    expect(s.count).toBe(4);
    expect(s.last).toBe(16);
    expect(s.max).toBe(16);
    expect(s.p50).toBe(4);
  });
});
