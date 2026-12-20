export const ANNOTATION_ANCHOR = 'pz-annotation-anchor';

/**
 * A hand-drawn-looking curve from (x1, y1) to (x2, y2): a cubic Bézier with
 * small deterministic wobbles added along the way.
 */
export function wobblyCurve(x1: number, y1: number, x2: number, y2: number, seed = 1): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bend = Math.min(120, len * 0.25);
  const c1x = x1 + dx * 0.3 + nx * bend;
  const c1y = y1 + dy * 0.3 + ny * bend;
  const c2x = x1 + dx * 0.75 + nx * bend * 0.4;
  const c2y = y1 + dy * 0.75 + ny * bend * 0.4;
  const steps = Math.max(8, Math.round(len / 18));
  const pts: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    const bx = mt ** 3 * x1 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t ** 3 * x2;
    const by = mt ** 3 * y1 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t ** 3 * y2;
    const wob = i === 0 || i === steps ? 0 : Math.sin(i * 2.3 + seed) * 1.6;
    pts.push(`${i === 0 ? 'M' : 'L'}${(bx + nx * wob).toFixed(1)} ${(by + ny * wob).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Two short strokes forming an arrowhead at (x, y), pointing along angle `a` (radians). */
export function arrowHead(x: number, y: number, a: number, size = 10): string {
  const l = a + Math.PI - 0.45;
  const r = a + Math.PI + 0.45;
  return `M${(x + Math.cos(l) * size).toFixed(1)} ${(y + Math.sin(l) * size).toFixed(1)} L${x.toFixed(1)} ${y.toFixed(1)} L${(x + Math.cos(r) * size).toFixed(1)} ${(y + Math.sin(r) * size * 0.9).toFixed(1)}`;
}
