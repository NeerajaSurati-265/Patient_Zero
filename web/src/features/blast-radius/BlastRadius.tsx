import { useQuery } from '@apollo/client';
import { useMemo } from 'react';
import { CASE_SUMMARY_QUERY, PATIENT_ZERO_QUERY } from '../../graphql/documents';
import { formatCompact, formatCount } from '../../lib/format';
import { useTimelineStore } from '../../stores/timeline';
import { buildBlastData } from './blastData';
import styles from './BlastRadius.module.css';
import { annularSector, polar } from './geometry';

const R_INNER = 46;
const R_OUTER = 250;
const GAP = 0.012; // radians between department sectors

/**
 * Blast radius: patient zero at the centre, one ring per day since the first
 * encryption, one sector per department. Shade = folders newly infected that day.
 */
export function BlastRadius() {
  const selected = useTimelineStore((s) => s.selectedSnapshotId);
  const pz = useQuery(PATIENT_ZERO_QUERY);
  const summary = useQuery(CASE_SUMMARY_QUERY, { variables: { snapshotId: String(selected) } });
  const patientZero = pz.data?.patientZero ?? null;
  const summaryData = summary.data ?? summary.previousData;
  const deptStatus = summaryData?.caseSummary.departments;

  const data = useMemo(() => {
    if (!patientZero) return null;
    return buildBlastData(
      patientZero.spread.map((s) => ({
        day: s.snapshot.day,
        newlyInfectedFolders: s.newlyInfectedFolders,
      })),
      (deptStatus ?? []).map((d) => d.name),
    );
  }, [patientZero, deptStatus]);

  if (pz.error) {
    return (
      <div className={styles.wrap} role="alert">
        Could not load the spread: {pz.error.message}
      </div>
    );
  }
  if (!data || !patientZero) {
    return (
      <div className={styles.wrap} role="status">
        Tracing the spread…
      </div>
    );
  }

  const nDept = data.departments.length;
  const nDays = data.days.length;
  const ringW = (R_OUTER - R_INNER) / Math.max(1, nDays);
  const sector = (2 * Math.PI) / Math.max(1, nDept);
  const firstDay = data.days[0] ?? 0;
  const lockedBy = new Map((deptStatus ?? []).map((d) => [d.name, d.encryptedCount]));
  const before = selected < firstDay;

  return (
    <div className={styles.wrap} data-testid="blast-radius">
      <svg
        className={styles.svg}
        viewBox="-330 -300 660 600"
        role="img"
        aria-labelledby="blast-title blast-desc"
      >
        <title id="blast-title">Blast radius centred on patient zero</title>
        <desc id="blast-desc">
          Rings are days since the first encryption on Day {firstDay}; sectors are departments;
          darker means more folders newly infected that day. A table with the same numbers follows.
        </desc>
        {data.departments.map((dept, d) => {
          const a0 = d * sector + GAP;
          const a1 = (d + 1) * sector - GAP;
          const mid = (a0 + a1) / 2;
          const [lx, ly] = polar(R_OUTER + 22, mid);
          const locked = lockedBy.get(dept) ?? 0;
          return (
            <g key={dept}>
              {data.days.map((day, s) => {
                const count = data.counts[d]?.[s] ?? 0;
                const future = day > selected;
                const intensity = data.max > 0 ? Math.sqrt(count / data.max) : 0;
                return (
                  <path
                    key={day}
                    d={annularSector(R_INNER + s * ringW, R_INNER + (s + 1) * ringW - 1, a0, a1)}
                    className={styles.cell}
                    data-future={future || undefined}
                    data-today={day === selected || undefined}
                    fillOpacity={count > 0 ? 0.12 + 0.88 * intensity : 0}
                  >
                    <title>
                      {`/${dept} · Day ${String(day)}: ${formatCount(count)} folders newly infected`}
                    </title>
                  </path>
                );
              })}
              <text
                x={lx}
                y={ly}
                className={styles.deptLabel}
                textAnchor={Math.abs(lx) < 20 ? 'middle' : lx > 0 ? 'start' : 'end'}
                dominantBaseline="middle"
              >
                <tspan>/{dept}</tspan>
                <tspan x={lx} dy="1.25em" className={locked > 0 ? styles.locked : styles.ok}>
                  {locked > 0 ? `${formatCompact(locked)} locked` : 'clean'}
                </tspan>
              </text>
            </g>
          );
        })}
        {data.days.map((day, s) =>
          s % 3 === 0 || s === nDays - 1 ? (
            <text
              key={day}
              x={4}
              y={-(R_INNER + (s + 0.5) * ringW)}
              className={styles.dayLabel}
              dominantBaseline="middle"
            >
              D{day}
            </text>
          ) : null,
        )}
        <circle r={R_INNER - 8} className={styles.core} data-active={!before || undefined} />
        <text y={-6} className={styles.coreLabel} textAnchor="middle">
          patient zero
        </text>
        <text y={12} className={styles.coreSub} textAnchor="middle">
          {patientZero.actor}
        </text>
      </svg>
      <p className={styles.caption}>
        {before
          ? `Day ${String(selected)}: no encryption yet. The outbreak starts on Day ${String(firstDay)}.`
          : `Rings: Day ${String(firstDay)} (centre) to Day ${String(data.days[nDays - 1] ?? firstDay)}. Shade: folders newly infected. Faded rings are after Day ${String(selected)}.`}
      </p>
      <table className="sr-only">
        <caption>Folders newly infected, by department and day</caption>
        <thead>
          <tr>
            <th scope="col">Department</th>
            {data.days.map((day) => (
              <th key={day} scope="col">
                Day {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.departments.map((dept, d) => (
            <tr key={dept}>
              <th scope="row">/{dept}</th>
              {data.days.map((day, s) => (
                <td key={day}>{data.counts[d]?.[s] ?? 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
