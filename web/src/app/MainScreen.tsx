import { useEffect } from 'react';
import { BlastRadius } from '../features/blast-radius';
import { CaseFile } from '../features/casefile';
import { PatientZeroAnnotation } from '../features/patient-zero';
import { Timeline } from '../features/timeline';
import { TreemapProvider, TreemapView } from '../features/treemap';
import { PerfOverlay } from '../features/lab/PerfOverlay';
import { useTimelineStore } from '../stores/timeline';
import { useViewStore } from '../stores/view';
import { Header } from './Header';
import styles from './MainScreen.module.css';

function useInitialSnapshotFromUrl(): void {
  useEffect(() => {
    const day = Number(new URLSearchParams(window.location.search).get('day'));
    if (Number.isInteger(day) && day > 0) useTimelineStore.getState().select(day);
  }, []);
}

export function MainScreen() {
  useInitialSnapshotFromUrl();
  const showPerf = new URLSearchParams(window.location.search).get('perf') === '1';
  const blast = useViewStore((s) => s.mainView === 'blast');
  return (
    <TreemapProvider>
      <div className={styles.app}>
        <a className={styles.skip} href="#case-file">
          Skip to case file
        </a>
        <Header />
        <main className={styles.main}>
          <div className={styles.treemap}>
            <TreemapView viewSwitch overlay={blast ? <BlastRadius /> : null} />
          </div>
          <aside className={styles.casefile} id="case-file" aria-label="Case file">
            <CaseFile />
          </aside>
          <div className={styles.timeline}>
            <Timeline />
          </div>
        </main>
        {blast ? null : <PatientZeroAnnotation />}
        {showPerf ? <PerfOverlay /> : null}
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <filter id="pz-rough">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" />
            <feDisplacementMap in="SourceGraphic" scale="2.2" />
          </filter>
        </svg>
      </div>
    </TreemapProvider>
  );
}
