import { Kbd } from '../../design-system';
import { useViewStore } from '../../stores/view';
import styles from './Breadcrumb.module.css';
import { useTreemapController } from './context';
import { useTreemapStatus } from './TreemapController';

export function Breadcrumb() {
  const controller = useTreemapController();
  const zoomPath = useViewStore((s) => s.zoomPath);
  const zoomToLevel = useViewStore((s) => s.zoomToLevel);
  const ready = useTreemapStatus((s) => s.ready);
  const name = (id: number): string => {
    if (id === 0) return 'all shares';
    const p = controller.paths[id] ?? '';
    return p.slice(p.lastIndexOf('/') + 1);
  };

  return (
    <nav aria-label="Zoom level" style={{ minWidth: 0, display: 'flex', alignItems: 'center' }}>
      <ol className={styles.crumbs}>
        {zoomPath.map((id, i) => {
          const last = i === zoomPath.length - 1;
          return (
            <li key={id} className={styles.item}>
              <button
                type="button"
                className={`${styles.crumb} ${last ? styles.current : ''}`}
                aria-current={last ? 'location' : undefined}
                onClick={() => zoomToLevel(i)}
                disabled={!ready}
              >
                {ready ? name(id) : '…'}
              </button>
            </li>
          );
        })}
      </ol>
      {zoomPath.length > 1 ? (
        <span className={styles.escape}>
          <Kbd>Esc</Kbd> up
        </span>
      ) : null}
    </nav>
  );
}
