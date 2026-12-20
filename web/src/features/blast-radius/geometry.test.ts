import { annularSector, polar } from './geometry';

describe('blast-radius geometry', () => {
  it('puts angle 0 at 12 o’clock and goes clockwise', () => {
    const [x0, y0] = polar(10, 0);
    expect(x0).toBeCloseTo(0);
    expect(y0).toBeCloseTo(-10);
    const [x1, y1] = polar(10, Math.PI / 2);
    expect(x1).toBeCloseTo(10);
    expect(y1).toBeCloseTo(0);
  });

  it('builds a closed ring segment with outer and inner arcs', () => {
    const d = annularSector(20, 40, 0, Math.PI / 2);
    expect(d.startsWith('M0.00 -40.00A40.00 40.00 0 0 1 40.00 0.00')).toBe(true);
    expect(d).toContain('L20.00 0.00A20.00 20.00 0 0 0 0.00 -20.00Z');
  });

  it('sets the large-arc flag for sectors wider than a half turn', () => {
    expect(annularSector(1, 2, 0, Math.PI * 1.5)).toContain(' 0 1 1 ');
  });
});
