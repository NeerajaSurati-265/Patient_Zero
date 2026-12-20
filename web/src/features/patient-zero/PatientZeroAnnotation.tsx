import { useCallback, useEffect, useState } from 'react';
import { formatClock } from '../../lib/format';
import { useReplayStore } from '../../stores/replay';
import { useViewStore } from '../../stores/view';
import { useTreemapController, useTreemapStatus } from '../treemap';
import { ANNOTATION_ANCHOR, arrowHead, wobblyCurve } from './annotationPath';
import styles from './PatientZeroAnnotation.module.css';
import { usePatientZero } from './usePatientZero';

interface Geometry {
  d: string;
  head: string;
  len: number;
  labelX: number;
  labelY: number;
  key: string;
}

/**
 * Hand-drawn arrow from the patient-zero card to its cell on the treemap,
 * drawn on with a stroke-dashoffset animation. Pure SVG over the page.
 */
export function PatientZeroAnnotation() {
  const controller = useTreemapController();
  const tab = useViewStore((s) => s.activeTab);
  const frameSnapshotId = useTreemapStatus((s) => s.frameSnapshotId);
  const frameRootId = useTreemapStatus((s) => s.frameRootId);
  const replaying = useReplayStore((s) => s.active);
  const { patientZero } = usePatientZero();
  const [geo, setGeo] = useState<Geometry | null>(null);
  const nodeId = patientZero?.file.nodeId ?? -1;

  const measure = useCallback(() => {
    const anchor = document.getElementById(ANNOTATION_ANCHOR);
    const canvas = document.querySelector('[data-testid="treemap"]');
    const cell = controller.engineRef?.getScreenRect(nodeId);
    if (!anchor || !canvas || !cell || nodeId < 0) {
      setGeo(null);
      return;
    }
    const a = anchor.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    const tx = c.left + cell.x + cell.w / 2;
    const ty = c.top + cell.y + cell.h / 2;
    const sx = a.left - 6;
    const sy = a.top + a.height / 2;
    const offset = Math.max(10, Math.min(cell.w, cell.h) / 2 + 10);
    const ang = Math.atan2(ty - sy, tx - sx);
    const ex = tx - Math.cos(ang) * offset;
    const ey = ty - Math.sin(ang) * offset;
    const d = wobblyCurve(sx, sy, ex, ey, 2);
    const endAngle = Math.atan2(ey - (sy + (ey - sy) * 0.9), ex - (sx + (ex - sx) * 0.9));
    setGeo({
      d,
      head: arrowHead(ex, ey, endAngle),
      len: Math.round(Math.hypot(ex - sx, ey - sy) * 1.4),
      labelX: Math.min(sx - 220, (sx + ex) / 2 - 60),
      labelY: Math.min(sy, ey) - 34,
      key: `${String(Math.round(ex))}-${String(Math.round(ey))}`,
    });
  }, [controller, nodeId]);

  const visible = tab === 'patient-zero' && !replaying && nodeId >= 0;

  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(measure, 320);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, [visible, measure, frameSnapshotId, frameRootId]);

  if (!visible || !geo || !patientZero) return null;
  return (
    <svg className={styles.overlay} aria-hidden="true" data-testid="pz-annotation">
      <g key={geo.key} style={{ ['--len' as string]: String(geo.len) }}>
        <path className={styles.stroke} d={geo.d} />
        <path className={`${styles.stroke} ${styles.head}`} d={geo.head} />
        <text className={styles.label} x={geo.labelX} y={geo.labelY}>
          first sighting, {formatClock(patientZero.infectedAt)}
        </text>
      </g>
    </svg>
  );
}
