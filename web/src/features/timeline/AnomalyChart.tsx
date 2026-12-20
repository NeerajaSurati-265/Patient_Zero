import { memo } from 'react';
import { linearScale, sqrtScale } from './chartScale';
import styles from './Timeline.module.css';
import type { AnomalyInfo } from './useSnapshots';

const COL = 10;
const H = 100;

/**
 * Bars: legitimate changes (modified + added + deleted) in grey, newly
 * encrypted files stacked on top in vermilion. Square-root scale so quiet
 * days stay visible next to the spike. Line: average entropy.
 */
export const AnomalyChart = memo(function AnomalyChart({
  anomalies,
  selectedIndex,
  attackIndex,
  snapshotDays,
}: {
  anomalies: AnomalyInfo[];
  selectedIndex: number;
  attackIndex: number;
  snapshotDays: string[];
}) {
  const n = anomalies.length;
  if (n === 0) return null;
  const totals = anomalies.map(
    (a) => a.modifiedCount + a.addedCount + a.deletedCount + a.newlyEncryptedCount,
  );
  const max = Math.max(...totals, 1);
  const entropies = anomalies.map((a) => a.avgEntropy);
  const eMin = Math.min(...entropies) - 0.15;
  const eMax = 8;
  const width = n * COL;

  const line = anomalies
    .map((a, i) => {
      const x = i * COL + COL / 2;
      const y = H - 6 - linearScale(a.avgEntropy, eMin, eMax) * (H - 14);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      className={styles.chartSvg}
      viewBox={`0 0 ${String(width)} ${String(H)}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Anomaly chart: files changed and average entropy for ${String(n)} snapshots. Encryption starts on day ${String(attackIndex + 1)}.`}
    >
      {selectedIndex >= 0 ? (
        <rect
          className={styles.selectedBand}
          x={selectedIndex * COL}
          y={0}
          width={COL}
          height={H}
        />
      ) : null}
      {anomalies.map((a, i) => {
        const legit = a.modifiedCount + a.addedCount + a.deletedCount;
        const total = legit + a.newlyEncryptedCount;
        const hTotal = sqrtScale(total, max) * (H - 8);
        const hLegit = total > 0 ? (hTotal * legit) / total : 0;
        const x = i * COL + 2;
        const weekend = [0, 6].includes(new Date(snapshotDays[i] ?? '').getUTCDay());
        return (
          <g key={a.snapshot.id}>
            <rect
              className={weekend ? styles.barWeekend : styles.bar}
              x={x}
              y={H - hLegit}
              width={COL - 4}
              height={hLegit}
            />
            {a.newlyEncryptedCount > 0 ? (
              <rect
                className={styles.barInfected}
                x={x}
                y={H - hTotal}
                width={COL - 4}
                height={hTotal - hLegit}
              />
            ) : null}
          </g>
        );
      })}
      <path className={styles.entropyLine} d={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
});
