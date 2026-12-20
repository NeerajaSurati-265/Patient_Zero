import type { KeyboardEvent, ReactNode } from 'react';
import { IconButton } from '../../design-system';
import { useViewStore } from '../../stores/view';
import type { ColourMode, MainView } from '../../stores/view';
import styles from './TreemapToolbar.module.css';

const VIEWS: { id: MainView; label: string }[] = [
  { id: 'map', label: 'Map' },
  { id: 'blast', label: 'Blast radius' },
];

const MODES: { id: ColourMode; label: string }[] = [
  { id: 'change', label: 'Change' },
  { id: 'entropy', label: 'Entropy' },
  { id: 'infection', label: 'Infection' },
];

interface TreemapToolbarProps {
  children: ReactNode;
  viewSwitch?: boolean;
}

export function TreemapToolbar({ children, viewSwitch = false }: TreemapToolbarProps) {
  const mode = useViewStore((s) => s.colourMode);
  const setMode = useViewStore((s) => s.setColourMode);
  const showList = useViewStore((s) => s.showFolderList);
  const toggleList = useViewStore((s) => s.toggleFolderList);
  const view = useViewStore((s) => s.mainView);
  const setView = useViewStore((s) => s.setMainView);

  const onViewKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    setView(view === 'map' ? 'blast' : 'map');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = MODES.findIndex((m) => m.id === mode);
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = MODES[(i + delta + MODES.length) % MODES.length];
    if (next) setMode(next.id);
  };

  return (
    <div className={styles.toolbar}>
      {children}
      <div className={styles.controls}>
        {viewSwitch ? (
          <>
            <span className={styles.groupLabel} id="main-view-label">
              View
            </span>
            <div className={styles.segmented} role="radiogroup" aria-labelledby="main-view-label">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={v.id === view}
                  tabIndex={v.id === view ? 0 : -1}
                  className={styles.segment}
                  onClick={() => setView(v.id)}
                  onKeyDown={onViewKeyDown}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </>
        ) : null}
        <span className={styles.groupLabel} id="colour-mode-label">
          Stain
        </span>
        <div className={styles.segmented} role="radiogroup" aria-labelledby="colour-mode-label">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={m.id === mode}
              tabIndex={m.id === mode ? 0 : -1}
              disabled={viewSwitch && view === 'blast'}
              className={styles.segment}
              onClick={() => setMode(m.id)}
              onKeyDown={onKeyDown}
            >
              {m.label}
            </button>
          ))}
        </div>
        <IconButton
          icon="list"
          size="small"
          label={showList ? 'Hide folder list' : 'Show folder list'}
          pressed={showList}
          onClick={toggleList}
        />
      </div>
    </div>
  );
}
