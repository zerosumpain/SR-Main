#!/usr/bin/env node
// check-design-system — the design system's ratchet (decision log, 2026-12-12).
//
// Counts, per file, the four ways a page drifts off the system:
//
//   colour  a hex / rgb() / rgba() / hsl() literal in CSS — every colour must be
//           a token, or it cannot follow the theme (night is the default);
//   radius  a border-radius other than 0, 50% (a dot), 100px / --radius-pill;
//   font    a font-family that is not a role token (var(--font-*)) or inherit;
//   shadow  a box-shadow that is not none, an inset seam, or a sanctioned token
//           (--glow-live, --accent-glow*, --elev-frame, --elev-pop);
//   measure a `ch` cap on max-width (decision 11: text fills its column; to
//           shorten a line, narrow the COLUMN — a grid cell — never the text).
//
// Only CSS is read: <style> blocks, style="" attributes and .css files. An SVG
// fill in markup is drawing, not styling, and is left alone.
//
// RATCHET, not a wall: `scripts/design-system-baseline.json` records today's
// count per file; the check fails when a file goes UP or a new file starts
// above zero. `--update` rewrites the baseline after a cleanup, so the floor
// only ever drops.
//
//   node scripts/check-design-system.mjs              # ratchet check
//   node scripts/check-design-system.mjs --update     # record the new floor
//   node scripts/check-design-system.mjs --files a b  # per-file detail
//   node scripts/check-design-system.mjs --summary    # totals by area
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const BASELINE = join(ROOT, 'scripts/design-system-baseline.json');
const SCAN = ['src/routes', 'src/lib/components', 'src/lib/styles'];

// Where a literal IS the definition, or the surface is a deliberate dialect
// (decision 8: a dialect may restyle content, never chrome).
const EXEMPT = [
  /^src\/lib\/styles\/sr-tokens\.css$/, // generated token values
  /^src\/lib\/styles\/sr-system\.css$/, // the system itself (night patch values)
  /^src\/routes\/games\//, // game worlds: boards, pieces, team colours
  /^src\/lib\/components\/games\//,
];

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;
const ALLOWED_RADIUS = /^(?:0|0px|50%|100px|9999px|var\(--radius-(?:pill|none)\)|inherit|0 0 0 0)$/;
const ALLOWED_SHADOW = /^(?:none|inherit|var\(--(?:glow-live|accent-glow(?:-lg)?|elev-frame|elev-pop)\))$/;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    const full = join(dir, e);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(svelte|css)$/.test(e)) out.push(full);
  }
  return out;
}

/** The CSS of a file: <style> blocks and style="" attributes, or the whole .css. */
function cssOf(file, text) {
  if (file.endsWith('.css')) return text;
  const parts = [];
  for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) parts.push(m[1]);
  for (const m of text.matchAll(/\sstyle="([^"]*)"/g)) parts.push(m[1]);
  return parts.join('\n');
}

/** Drop comments, the fallbacks inside var(--x, fallback), which are inert, and
 *  relative colours built FROM a token (`rgb(from var(--accent) r g b / 8%)`),
 *  which follow the theme like the token does. */
function clean(css) {
  return css
    .replace(/\b(?:rgba?|hsla?|oklch|oklab)\(\s*from\s+var\(--[\w-]+\)[^()]*\)/g, 'var(--derived)')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\((--[\w-]+)\s*,[^()]*(?:\([^()]*\)[^()]*)*\)/g, 'var($1)');
}

function audit(file) {
  const css = clean(cssOf(file, readFileSync(file, 'utf8')));
  const hits = { colour: [], radius: [], font: [], shadow: [], measure: [] };
  css.split('\n').forEach((line, i) => {
    // Custom-property DEFINITIONS are the one place a literal may live — a
    // component's private palette is still a token its rules read. Count them
    // anyway, but only once per value, under colour.
    for (const m of line.matchAll(COLOUR)) hits.colour.push(`${i + 1}: ${line.trim().slice(0, 100)}`);
    const r = line.match(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/);
    if (r) {
      const vals = r[1].trim().replace(/\s*!important/, '');
      if (!vals.split(/\s+/).every((v) => ALLOWED_RADIUS.test(v))) hits.radius.push(`${i + 1}: ${line.trim()}`);
    }
    const f = line.match(/font-family\s*:\s*([^;}]+)/);
    if (f && !/^(?:var\(--font-[\w-]+\)|inherit)$/.test(f[1].trim().replace(/\s*!important/, ''))) hits.font.push(`${i + 1}: ${line.trim()}`);
    if (/max-(?:width|inline-size)\s*:[^;}]*\b\d+(?:\.\d+)?ch\b/.test(line)) hits.measure.push(`${i + 1}: ${line.trim()}`);
    const s = line.match(/box-shadow\s*:\s*([^;}]+)/);
    if (s) {
      const v = s[1].trim().replace(/\s*!important/, '');
      if (!ALLOWED_SHADOW.test(v) && !/^inset\b/.test(v)) hits.shadow.push(`${i + 1}: ${line.trim()}`);
    }
  });
  return hits;
}

const total = (h) => h.colour.length + h.radius.length + h.font.length + h.shadow.length + h.measure.length;

const args = process.argv.slice(2);
const files = [];
if (args.includes('--files')) {
  files.push(...args.slice(args.indexOf('--files') + 1).map((f) => resolve(f)));
} else {
  for (const d of SCAN) walk(join(ROOT, d), files);
}

const results = new Map();
for (const f of files) {
  const rel = relative(ROOT, f);
  if (EXEMPT.some((re) => re.test(rel))) continue;
  const h = audit(f);
  results.set(rel, h);
}

if (args.includes('--files')) {
  let sum = 0;
  for (const [rel, h] of results) {
    const n = total(h);
    sum += n;
    console.log(`${n === 0 ? 'ok  ' : 'DRIFT'} ${rel}  colour=${h.colour.length} radius=${h.radius.length} font=${h.font.length} shadow=${h.shadow.length} measure=${h.measure.length}`);
    for (const k of ['colour', 'radius', 'font', 'shadow', 'measure']) for (const l of h[k]) console.log(`      ${k.padEnd(6)} ${l}`);
  }
  console.log(`\n${sum} off-system declarations in ${results.size} file(s).`);
  process.exit(0);
}

const counts = Object.fromEntries([...results].map(([rel, h]) => [rel, total(h)]).filter(([, n]) => n > 0).sort());
const grand = Object.values(counts).reduce((a, b) => a + b, 0);

if (args.includes('--summary')) {
  const byArea = {};
  for (const [rel, n] of Object.entries(counts)) {
    const area = rel.replace(/^src\/(routes|lib\/components|lib\/styles)\/?/, '$1:').split('/').slice(0, 2).join('/');
    byArea[area] = (byArea[area] ?? 0) + n;
  }
  for (const [a, n] of Object.entries(byArea).sort((x, y) => y[1] - x[1])) console.log(`${String(n).padStart(6)}  ${a}`);
  console.log(`${String(grand).padStart(6)}  TOTAL in ${Object.keys(counts).length} files`);
  process.exit(0);
}

if (args.includes('--update')) {
  writeFileSync(BASELINE, JSON.stringify({ $comment: 'check-design-system ratchet: off-system declarations per file. Only ever lower it (--update after a cleanup).', total: grand, files: counts }, null, 2) + '\n');
  console.log(`check-design-system: baseline written — ${grand} across ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const base = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')).files : {};
const worse = Object.entries(counts).filter(([rel, n]) => n > (base[rel] ?? 0));
if (worse.length) {
  console.error('check-design-system: off-system CSS went UP. Use tokens (see docs/design/design-system.md):');
  for (const [rel, n] of worse) console.error(`  ${rel}: ${base[rel] ?? 0} -> ${n}   (detail: node scripts/check-design-system.mjs --files ${rel})`);
  process.exit(1);
}
const baseTotal = Object.values(base).reduce((a, b) => a + b, 0);
console.log(`check-design-system: OK — ${grand} off-system declarations (baseline ${baseTotal}).${grand < baseTotal ? ' Lower than the floor: run with --update to lock it in.' : ''}`);
