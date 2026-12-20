import { linearScale, sqrtScale, wobblePath } from './chartScale';

describe('chart scales', () => {
  it('sqrt scale keeps small values visible', () => {
    expect(sqrtScale(0, 100)).toBe(0);
    expect(sqrtScale(25, 100)).toBe(0.5);
    expect(sqrtScale(100, 100)).toBe(1);
    expect(sqrtScale(5, 0)).toBe(0);
  });

  it('linear scale clamps', () => {
    expect(linearScale(5, 0, 10)).toBe(0.5);
    expect(linearScale(20, 0, 10)).toBe(1);
    expect(linearScale(1, 1, 1)).toBe(0);
  });

  it('wobble path is deterministic and closed', () => {
    expect(wobblePath(300, 20)).toBe(wobblePath(300, 20));
    expect(wobblePath(300, 20).endsWith('Z')).toBe(true);
  });
});
