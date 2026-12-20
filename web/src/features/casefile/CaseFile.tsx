import { Tabs, TabPanel } from '../../design-system';
import type { TabItem } from '../../design-system/Tabs';
import { useTimelineStore } from '../../stores/timeline';
import { useViewStore } from '../../stores/view';
import type { CaseTab } from '../../stores/view';
import { DiffPanel } from '../diff';
import { PatientZeroPanel } from '../patient-zero';
import { RestorePanel } from '../restore';
import { useSnapshots } from '../timeline';
import styles from './CaseFile.module.css';
import { CaseSummary } from './CaseSummary';

export function CaseFile() {
  const tab = useViewStore((s) => s.activeTab);
  const setTab = useViewStore((s) => s.setActiveTab);
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const { snapshots } = useSnapshots();
  const infected = snapshots.some((s) => Number(s.id) <= selected && !s.isClean);

  const items: TabItem<CaseTab>[] = [
    { id: 'summary', label: 'Case summary' },
    { id: 'patient-zero', label: 'Patient zero', alert: infected },
    { id: 'restore', label: 'Restore' },
    { id: 'diff', label: 'Diff' },
  ];

  return (
    <div className={styles.casefile}>
      <div className={styles.folderTab}>
        <span>
          <strong>Case file</strong> · 0419-R
        </span>
        <span>Field investigator: on call</span>
      </div>
      <Tabs
        items={items}
        value={tab}
        onChange={setTab}
        label="Case file sections"
        idPrefix="case"
      />
      {items.map((item) => (
        <TabPanel
          key={item.id}
          id={item.id}
          idPrefix="case"
          active={tab === item.id}
          className={styles.sheet}
        >
          {item.id === 'summary' ? <CaseSummary snapshotId={selected} /> : null}
          {item.id === 'patient-zero' ? <PatientZeroPanel /> : null}
          {item.id === 'restore' ? <RestorePanel /> : null}
          {item.id === 'diff' ? <DiffPanel /> : null}
        </TabPanel>
      ))}
    </div>
  );
}
