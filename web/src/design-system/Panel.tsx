import type { ReactNode } from 'react';
import styles from './Panel.module.css';

export function Panel({
  title,
  exhibit,
  actions,
  children,
}: {
  title: ReactNode;
  exhibit?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <header className={styles.label}>
        <h2 className={styles.title}>{title}</h2>
        {actions ?? (exhibit ? <span className={styles.exhibit}>{exhibit}</span> : null)}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}

export function PanelSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className={styles.section}>
      {title ? <h3 className={styles.sectionTitle}>{title}</h3> : null}
      {children}
    </div>
  );
}
