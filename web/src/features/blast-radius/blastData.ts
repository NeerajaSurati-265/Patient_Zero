export interface SpreadInput {
  day: number;
  newlyInfectedFolders: readonly string[];
}

export interface BlastData {
  /** Departments, ordered by when they were first hit (never-hit ones last, alphabetically). */
  departments: string[];
  /** One entry per spread step (day of first encryption onwards). */
  days: number[];
  /** counts[d][s] = folders in department d newly infected on step s. */
  counts: number[][];
  max: number;
}

export function departmentOf(path: string): string {
  return path.split('/')[1] ?? '';
}

/** Bucket the spread's newly infected folders by department and day. */
export function buildBlastData(
  steps: readonly SpreadInput[],
  allDepartments: readonly string[],
): BlastData {
  const days = steps.map((s) => s.day);
  const firstHit = new Map<string, number>();
  const raw = new Map<string, number[]>();
  const ensure = (dept: string) => {
    let row = raw.get(dept);
    if (!row) {
      row = new Array<number>(steps.length).fill(0);
      raw.set(dept, row);
    }
    return row;
  };
  for (const d of allDepartments) ensure(d);
  steps.forEach((step, s) => {
    for (const path of step.newlyInfectedFolders) {
      const dept = departmentOf(path);
      if (!dept) continue;
      const row = ensure(dept);
      row[s] = (row[s] ?? 0) + 1;
      if (!firstHit.has(dept)) firstHit.set(dept, s);
    }
  });
  const departments = [...raw.keys()].sort((a, b) => {
    const fa = firstHit.get(a) ?? Infinity;
    const fb = firstHit.get(b) ?? Infinity;
    return fa === fb ? a.localeCompare(b) : fa - fb;
  });
  const counts = departments.map((d) => raw.get(d) ?? []);
  const max = Math.max(0, ...counts.flat());
  return { departments, days, counts, max };
}
