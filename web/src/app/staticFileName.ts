/**
 * Static demo mode: answers GraphQL operations from pre-exported JSON files
 * (see scripts/export-static.mjs), so the app runs without the Python API.
 * File name = operation name + sorted variables.
 */
export function staticFileName(operation: string, variables: Record<string, unknown>): string {
  const parts = Object.keys(variables)
    .sort()
    .filter((k) => variables[k] !== undefined && variables[k] !== null)
    .map((k) => `${k}-${String(variables[k])}`);
  const safe = [operation, ...parts].join('__').replace(/[^A-Za-z0-9_.-]/g, '_');
  return `${safe}.json`;
}
