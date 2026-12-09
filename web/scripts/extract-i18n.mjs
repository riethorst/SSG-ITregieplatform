#!/usr/bin/env node
/**
 * Extracts translatable Dutch source strings from web/src and compares them with the EN dictionary.
 *
 *   node scripts/extract-i18n.mjs            -> print keys missing from EN (JSON array) + stats
 *   node scripts/extract-i18n.mjs --check    -> exit 1 if any key is missing
 *   node scripts/extract-i18n.mjs --unused   -> also list EN keys no longer found in the source
 *   node scripts/extract-i18n.mjs --json     -> print all extracted keys as a JSON array
 *
 * Sources:
 *  1. t('...') / translate('...') calls with a literal first argument.
 *  2. String literals inside a non-literal first argument, e.g. t(x ? 'A' : 'B') or t(['A', 'B'][i]).
 *  3. Label maps whose values are translated at runtime via t(map[key]) (see LABEL_SOURCES).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const enFile = join(srcDir, 'lib', 'en.ts');

/** [file relative to src, regex that marks the start of the object/array, only collect `label:` values?] */
const LABEL_SOURCES = [
  ['lib/labels.ts', /export const [A-Z_]+ = /g, false],
  ['pages/Import.tsx', /const FIELD_LABELS\b[^=]*= /g, false],
  ['pages/settings/Settings.tsx', /const TASK_LABELS\b[^=]*= /g, false],
  ['pages/Compliance.tsx', /const ISSUE\b[^=]*= /g, false],
  ['pages/Compliance.tsx', /const SEV\b[^=]*= /g, true],
  ['pages/Capabilities.tsx', /function coverage\(/g, true],
  ['components/Layout.tsx', /const groups\b[^=]*= /g, true],
];

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) && !/\.d\.ts$/.test(n) ? [p] : [];
});

/** Read a quoted JS string starting at s[i] (the quote). Returns [value, endIndex] or null for templates with ${}. */
function readString(s, i) {
  const q = s[i]; let out = ''; let j = i + 1;
  while (j < s.length && s[j] !== q) {
    if (s[j] === '\\') {
      const c = s[j + 1];
      out += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'u' ? String.fromCharCode(parseInt(s.slice(j + 2, j + 6), 16)) : c;
      j += c === 'u' ? 6 : 2; continue;
    }
    if (q === '`' && s[j] === '$' && s[j + 1] === '{') return [null, skipTemplate(s, i)];
    out += s[j++];
  }
  return [out, j + 1];
}
function skipTemplate(s, i) {
  let j = i + 1;
  while (j < s.length && s[j] !== '`') { if (s[j] === '\\') j++; else if (s[j] === '$' && s[j + 1] === '{') { j = balanced(s, j + 1, () => {}); continue; } j++; }
  return j + 1;
}
/** Walk from an opening bracket at s[i] to its matching close; calls onString(value) for each string literal. */
function balanced(s, i, onString) {
  let depth = 0; let j = i;
  while (j < s.length) {
    const c = s[j];
    if (c === "'" || c === '"' || c === '`') { const [v, e] = readString(s, j); if (v != null) onString(v, j); j = e; continue; }
    if (c === '/' && s[j + 1] === '/') { j = s.indexOf('\n', j); if (j < 0) return s.length; continue; }
    if (c === '/' && s[j + 1] === '*') { j = s.indexOf('*/', j) + 2; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return j + 1; }
    j++;
  }
  return j;
}

const keys = new Map(); // key -> first location
const add = (k, file) => { if (k.trim() && !keys.has(k)) keys.set(k, relative(root, file)); };

for (const file of walk(srcDir)) {
  if (file === enFile) continue;
  const s = readFileSync(file, 'utf8');
  // 1 + 2: t( / translate( calls (not part of a longer identifier or member like .t( / foo.translate()
  const re = /(?<![\w$.])(t|translate)\(/g;
  for (let m; (m = re.exec(s));) {
    const open = m.index + m[0].length - 1;
    const line = s.slice(s.lastIndexOf('\n', m.index) + 1, m.index).trim();
    if (/^(\/\/|\/\*|\*)/.test(line)) continue; // inside a comment
    let k = open + 1; while (/\s/.test(s[k])) k++;
    if (s[k] === "'" || s[k] === '"' || s[k] === '`') {
      const [v, e] = readString(s, k);
      let n = e; while (/\s/.test(s[n])) n++;
      if (v != null && (s[n] === ',' || s[n] === ')')) { add(v, file); continue; }
    }
    // Non-literal argument: collect literals inside the first argument only.
    const end = balanced(s, open, () => {});
    const inner = s.slice(open + 1, end - 1);
    let depth = 0; let cut = inner.length;
    for (let j = 0; j < inner.length; j++) {
      const c = inner[j];
      if (c === "'" || c === '"' || c === '`') { j = readString(inner, j)[1] - 1; continue; }
      if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
      else if (c === ',' && depth === 0) { cut = j; break; }
    }
    const arg = inner.slice(0, cut);
    // Skip comparands such as x === 'admin' ? ... (enum values, not UI text).
    const wrapped = `(${arg})`;
    balanced(wrapped, 0, (v, pos) => { if (/[A-Za-zÀ-ÿ]/.test(v) && !/[!=]==?\s*$/.test(wrapped.slice(0, pos))) add(v, file); });
  }
}

// 3: label maps
for (const [rel, anchor, onlyLabel] of LABEL_SOURCES) {
  const file = join(srcDir, rel);
  const s = readFileSync(file, 'utf8');
  for (let m; (m = anchor.exec(s));) {
    let k = m.index + m[0].length; while (k < s.length && !'{['.includes(s[k])) k++;
    balanced(s, k, (v, pos) => {
      const before = s.slice(Math.max(0, pos - 40), pos);
      if (onlyLabel ? /\blabel:\s*$/.test(before) : /[\w'"]:\s*$/.test(before)) add(v, file);
    });
  }
}

const enSrc = readFileSync(enFile, 'utf8');
const body = enSrc.slice(enSrc.indexOf('{'), enSrc.lastIndexOf('}') + 1);
let EN;
try { EN = new Function(`return (${body});`)(); } catch (e) { console.error(`Could not parse ${relative(root, enFile)}: ${e.message}`); process.exit(2); }

const all = [...keys.keys()].sort((a, b) => a.localeCompare(b, 'nl'));
const missing = all.filter((k) => !(k in EN));
const args = process.argv.slice(2);

if (args.includes('--json')) { console.log(JSON.stringify(all, null, 2)); process.exit(0); }

const placeholderMismatch = all.filter((k) => k in EN && [...k.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join() !== [...EN[k].matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join());

if (args.includes('--check')) {
  if (missing.length || placeholderMismatch.length) {
    if (missing.length) { console.error(`i18n: ${missing.length} key(s) missing from src/lib/en.ts:`); for (const k of missing) console.error(`  ${JSON.stringify(k)}  (${keys.get(k)})`); }
    if (placeholderMismatch.length) { console.error(`i18n: ${placeholderMismatch.length} translation(s) with mismatched {placeholders}:`); for (const k of placeholderMismatch) console.error(`  ${JSON.stringify(k)}`); }
    process.exit(1);
  }
  console.log(`i18n: all ${all.length} keys translated.`);
  process.exit(0);
}

console.log(JSON.stringify(missing, null, 2));
console.error(`i18n: ${all.length} keys extracted, ${missing.length} missing, ${placeholderMismatch.length} placeholder mismatch(es).`);
if (args.includes('--unused')) {
  const unused = Object.keys(EN).filter((k) => !keys.has(k));
  console.error(`i18n: ${unused.length} unused EN key(s):`); for (const k of unused) console.error(`  ${JSON.stringify(k)}`);
}
