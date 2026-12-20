import { useViewStore } from '../../stores/view';
import styles from './Legend.module.css';

export function Legend({ hidden = false }: { hidden?: boolean }) {
  const mode = useViewStore((s) => s.colourMode);
  return (
    <div className={styles.legend} aria-label="Colour key" data-hidden={hidden || undefined}>
      {mode === 'entropy' ? (
        <span className={styles.item}>
          <span className={`${styles.swatch} ${styles.ramp}`} aria-hidden="true" />
          entropy 3.5 → 8 bits/byte
        </span>
      ) : (
        <span className={styles.item}>
          <span className={`${styles.swatch} ${styles.clean}`} aria-hidden="true" />
          clean (by file type)
        </span>
      )}
      {mode === 'change' ? (
        <>
          <span className={styles.item}>
            <span className={`${styles.swatch} ${styles.modified}`} aria-hidden="true" />
            modified
          </span>
          <span className={styles.item}>
            <span className={`${styles.swatch} ${styles.added}`} aria-hidden="true" />
            added
          </span>
          <span className={styles.item}>
            <span className={`${styles.swatch} ${styles.deleted}`} aria-hidden="true" />
            deleted
          </span>
        </>
      ) : null}
      <span className={styles.item}>
        <span className={`${styles.swatch} ${styles.encrypted}`} aria-hidden="true" />
        encrypted
      </span>
      <span className={styles.note}>area = bytes · click a folder to zoom</span>
    </div>
  );
}
