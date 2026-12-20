import { arrowHead, wobblyCurve } from './annotationPath';

describe('annotation path', () => {
  it('starts and ends exactly at the given points', () => {
    const d = wobblyCurve(10, 20, 400, 300);
    expect(d.startsWith('M10.0 20.0')).toBe(true);
    expect(d.endsWith('L400.0 300.0')).toBe(true);
  });

  it('draws an arrowhead with its tip at the target', () => {
    expect(arrowHead(50, 60, 0)).toContain('L50.0 60.0');
  });
});
