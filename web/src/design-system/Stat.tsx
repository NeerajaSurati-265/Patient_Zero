import type { ReactNode } from 'react';
import { cx } from './cx';
import styles from './Stat.module.css';

export function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
  compact = false,
  testId,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'neutral' | 'infection';
  compact?: boolean;
  testId?: string;
}) {
  return (
    <div
      className={cx(
        styles.stat,
        tone === 'infection' && styles.infection,
        compact && styles.compact,
      )}
    >
      <span className={styles.label}>{label}</span>
      <span className={styles.value} data-testid={testId}>
        {value}
      </span>
      {sub ? <span className={styles.sub}>{sub}</span> : null}
    </div>
  );
}
