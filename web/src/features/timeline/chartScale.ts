/** Square-root scale: keeps quiet days visible next to the attack spike. */
export function sqrtScale(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.sqrt(value) / Math.sqrt(max);
}

export function linearScale(value: number, min: number, max: number): number {
  if (max === min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

/** A deterministic wobbly top edge for the "stain" (no Math.random, so screenshots are stable). */
export function wobblePath(width: number, height: number, seed = 3): string {
  const steps = Math.max(4, Math.round(width / 6));
  let d = `M0 ${String(height)} L0 ${String(height * 0.35)}`;
  for (let i = 1; i <= steps; i += 1) {
    const x = (i / steps) * width;
    const y = height * (0.25 + 0.2 * Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.6)));
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d} L${String(width)} ${String(height)} Z`;
}
