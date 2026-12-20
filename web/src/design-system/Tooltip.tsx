import type { ReactNode } from 'react';
import { useId } from 'react';
import styles from './Tooltip.module.css';

/** Hover/focus hint for a control that already has an accessible name. */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className={styles.wrap}>
      {children}
      <span role="tooltip" id={id} className={styles.tip}>
        {text}
      </span>
    </span>
  );
}
