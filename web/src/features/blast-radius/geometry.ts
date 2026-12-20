/** Polar → SVG coordinates with angle 0 at 12 o'clock, increasing clockwise. */
export function polar(r: number, angle: number): [number, number] {
  return [r * Math.sin(angle), -r * Math.cos(angle)];
}

const f = (n: number) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);

/** SVG path for the ring segment between radii r0 < r1 and angles a0 < a1 (radians). */
export function annularSector(r0: number, r1: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = polar(r1, a0);
  const [x1, y1] = polar(r1, a1);
  const [x2, y2] = polar(r0, a1);
  const [x3, y3] = polar(r0, a0);
  return (
    `M${f(x0)} ${f(y0)}A${f(r1)} ${f(r1)} 0 ${String(large)} 1 ${f(x1)} ${f(y1)}` +
    `L${f(x2)} ${f(y2)}A${f(r0)} ${f(r0)} 0 ${String(large)} 0 ${f(x3)} ${f(y3)}Z`
  );
}
