import styles from './Skeleton.module.css';

export function Skeleton({
  width = '100%',
  height = 12,
}: {
  width?: number | string;
  height?: number | string;
}) {
  return <span className={styles.skeleton} style={{ width, height }} aria-hidden="true" />;
}

/** A labelled loading placeholder: screen readers hear the label, sighted users see shapes. */
export function SkeletonBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.stack} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
