// Static demo export: runs every GraphQL operation the app needs against the live API and
// writes the responses to public/static-data/<operation>__<vars>.json. `npm run build:static`
// then builds the app with VITE_STATIC=1, which reads those files instead of calling an API.
//
// It loads the app's own documents and file-naming function through Vite, so the exported
// requests are exactly the ones the app makes (including the __typename fields Apollo adds).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const API = process.env.PZ_API_URL ?? 'http://127.0.0.1:8000';
const root = resolve(new URL('.', import.meta.url).pathname, '..');
const out = resolve(root, 'public/static-data');

const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
let files = 0;
let bytes = 0;
try {
  const docs = await vite.ssrLoadModule('/src/graphql/documents.ts');
  const { staticFileName } = await vite.ssrLoadModule('/src/app/staticFileName.ts');
  // Apollo Client 3 ships its subpaths as CommonJS only.
  const require = createRequire(import.meta.url);
  const { addTypenameToDocument, getOperationName } = require('@apollo/client/utilities');
  const { print } = require('graphql');

  async function run(doc, variables = {}) {
    const query = print(addTypenameToDocument(doc));
    const operationName = getOperationName(doc);
    const res = await fetch(`${API}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables, operationName }),
    });
    if (!res.ok) throw new Error(`${operationName}: HTTP ${String(res.status)}`);
    const json = await res.json();
    if (json.errors?.length) throw new Error(`${operationName}: ${json.errors[0].message}`);
    const text = JSON.stringify(json);
    writeFileSync(resolve(out, staticFileName(operationName, variables)), text);
    files += 1;
    bytes += text.length;
    return json.data;
  }

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  const snaps = await run(docs.SNAPSHOTS_QUERY);
  await run(docs.TREE_STRUCTURE_QUERY);
  await run(docs.PATIENT_ZERO_QUERY);
  const ids = snaps.snapshots.map((s) => s.id);
  const lastClean = snaps.lastCleanSnapshot?.id ?? ids[0];
  for (const snapshotId of ids) {
    await run(docs.TREE_QUERY, { snapshotId });
    await run(docs.CASE_SUMMARY_QUERY, { snapshotId });
    await run(docs.RESTORE_PREVIEW_QUERY, { snapshotId });
  }

  // Diffs: every day against the last clean day (the panel's default) and against the day before.
  const pairs = new Set();
  ids.forEach((id, i) => {
    if (id !== lastClean) pairs.add(`${lastClean}>${id}`);
    if (i > 0) pairs.add(`${ids[i - 1]}>${id}`);
  });
  for (const pair of pairs) {
    const [fromId, toId] = pair.split('>');
    for (const status of [null, 'ENCRYPTED', 'MODIFIED', 'ADDED', 'DELETED']) {
      await run(docs.DIFF_QUERY, { fromId, toId, status, first: 100 });
    }
  }
  console.log(`exported ${String(files)} responses (${(bytes / 1e6).toFixed(1)} MB) to ${out}`);
} finally {
  await vite.close();
}
