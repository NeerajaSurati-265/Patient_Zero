// Design-system rule (CLAUDE.md §9): components and their styles use tokens, never raw hex colours.
// Scans src/**/*.tsx and src/**/*.css except the token file itself.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const src = new URL('../src', import.meta.url).pathname;
const hex = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b/;
const offenders = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (
      /\.(tsx|css)$/.test(entry.name) &&
      !entry.name.endsWith('.test.tsx') &&
      entry.name !== 'tokens.css'
    ) {
      readFileSync(path, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (hex.test(line.replace(/aria-activedescendant|href="#[\w-]+"|url\(#[\w-]+\)/g, ''))) {
            offenders.push(`${relative(src, path)}:${String(i + 1)}: ${line.trim()}`);
          }
        });
    }
  }
}
walk(src);
if (offenders.length) {
  console.error(`Raw hex colours outside tokens.css:\n${offenders.join('\n')}`);
  process.exit(1);
}
console.log('no raw hex colours in components');
