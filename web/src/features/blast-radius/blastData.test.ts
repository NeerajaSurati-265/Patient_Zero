import { buildBlastData, departmentOf } from './blastData';

describe('buildBlastData', () => {
  const steps = [
    { day: 19, newlyInfectedFolders: ['/finance/invoices', '/finance/invoices/2025'] },
    { day: 20, newlyInfectedFolders: ['/finance/apr', '/shared/printer', '/hr/benefits'] },
    { day: 21, newlyInfectedFolders: ['/shared/templates', '/shared/templates/q1'] },
  ];

  it('reads the department from a path', () => {
    expect(departmentOf('/finance/invoices/2025')).toBe('finance');
    expect(departmentOf('/')).toBe('');
  });

  it('counts newly infected folders per department and day', () => {
    const data = buildBlastData(steps, ['it', 'finance', 'hr', 'shared']);
    expect(data.days).toEqual([19, 20, 21]);
    const row = (d: string) => data.counts[data.departments.indexOf(d)];
    expect(row('finance')).toEqual([2, 1, 0]);
    expect(row('shared')).toEqual([0, 1, 2]);
    expect(row('it')).toEqual([0, 0, 0]);
    expect(data.max).toBe(2);
  });

  it('orders departments by first infection; untouched ones last', () => {
    const data = buildBlastData(steps, ['it', 'legal', 'finance', 'hr', 'shared']);
    expect(data.departments).toEqual(['finance', 'hr', 'shared', 'it', 'legal']);
  });

  it('handles no spread at all', () => {
    const data = buildBlastData([], ['finance']);
    expect(data).toEqual({ departments: ['finance'], days: [], counts: [[]], max: 0 });
  });
});
