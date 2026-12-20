// WCAG 2.1 contrast ratios for the colour pairs the UI actually uses, in both themes.
// Reads src/design-system/tokens.css; exits non-zero if a text pair falls below AA.
//   node scripts/contrast.mjs            → table (Markdown)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/design-system/tokens.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`selector ${selector} not found`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('\n}', open);
  const out = {};
  for (const m of css.slice(open + 1, close).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)) {
    out[m[1]] = m[2];
  }
  return out;
}

const themes = {
  light: { ...block(':root'), ...block("[data-theme='light']") },
  dark: { ...block(':root'), ...block("[data-theme='dark']") },
};

const hex = (h) => {
  const s = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join('') : h.slice(1);
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
};
const lum = (h) => {
  const [r, g, b] = hex(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [foreground, background, what it is, minimum]
const PAIRS = [
  ['ink', 'paper', 'body text', 4.5],
  ['ink-2', 'paper', 'secondary text', 4.5],
  ['ink-3', 'paper', 'tertiary labels', 4.5],
  ['ink', 'paper-raised', 'text on panels', 4.5],
  ['ink-2', 'paper-sunk', 'secondary text on sunk areas', 4.5],
  ['infection-ink', 'paper', 'vermilion text (counts, verdict)', 4.5],
  ['on-infection', 'infection', 'text on vermilion tags', 4.5],
  ['ok-ink', 'paper', '"ok" counts', 4.5],
  ['paper', 'ink', 'primary button text', 4.5],
  ['tm-label', 'tm-header', 'treemap folder labels', 4.5],
  ['infection-ink', 'tm-header', 'treemap encrypted counts (canvas text)', 4.5],
  ['stamp', 'paper', 'LAST CLEAN stamp', 3],
  ['focus', 'paper', 'focus ring (non-text)', 3],
  ['tm-encrypted', 'tm-header', 'encrypted tile vs folder frame (non-text)', 3],
];

let failed = 0;
console.log('| Pair | Use | Light | Dark | Minimum |');
console.log('|---|---|---|---|---|');
for (const [fg, bg, use, min] of PAIRS) {
  const cells = Object.values(themes).map((t) => {
    if (!t[fg] || !t[bg]) throw new Error(`missing token --${fg} or --${bg}`);
    const r = ratio(t[fg], t[bg]);
    if (r < min) failed += 1;
    return `${r.toFixed(2)}${r < min ? ' ✗' : ''}`;
  });
  console.log(`| \`--${fg}\` on \`--${bg}\` | ${use} | ${cells.join(' | ')} | ${min}:1 |`);
}
if (failed) {
  console.error(`\n${String(failed)} pair(s) below the minimum`);
  process.exit(1);
}
