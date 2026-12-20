// Verifies code pointers in LEARNING.md and README.md written as  `path:line` `symbol`
// — the symbol text must appear on that line of that file. Run: npm run check-docs
// With --fix, a pointer is moved to the symbol's new line when it occurs exactly once.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(new URL('.', import.meta.url).pathname, '../..');
const docs = ['LEARNING.md', 'README.md'];
const ref = /`([\w./-]+\.\w+):(\d+)`\s+`([^`]+)`/g;

const fix = process.argv.includes('--fix');
let checked = 0;
let fixed = 0;
const problems = [];
for (const doc of docs) {
  const path = resolve(root, doc);
  if (!existsSync(path)) continue;
  let text = readFileSync(path, 'utf8');
  const original = text;
  for (const m of readFileSync(path, 'utf8').matchAll(ref)) {
    const [, file, lineText, symbol] = m;
    checked += 1;
    const target = resolve(root, file);
    if (!existsSync(target)) {
      problems.push(`${doc}: ${file} does not exist`);
      continue;
    }
    const line = readFileSync(target, 'utf8').split('\n')[Number(lineText) - 1] ?? '';
    if (!line.includes(symbol)) {
      const lines = readFileSync(target, 'utf8').split('\n');
      const hits = lines.flatMap((l, i) => (l.includes(symbol) ? [i] : []));
      const at = hits[0] ?? -1;
      if (fix && hits.length === 1) {
        text = text.replace(
          m[0],
          m[0].replace(`${file}:${lineText}\``, `${file}:${String(at + 1)}\``),
        );
        fixed += 1;
        continue;
      }
      problems.push(
        `${doc}: ${file}:${lineText} does not contain \`${symbol}\`` +
          (at >= 0 ? ` (found on line ${String(at + 1)})` : ' (not found in file)'),
      );
    }
  }
  if (text !== original) writeFileSync(path, text);
}
if (fixed) console.log(`moved ${String(fixed)} pointer(s) to their symbol's new line`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`doc references ok (${String(checked)} checked)`);
