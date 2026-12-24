#!/usr/bin/env node
// check-design-system — the design system's ratchet (decision log, 2026-12-12).
//
// Counts, per file, the four ways a page drifts off the system:
//
//   colour  a hex / rgb() / rgba() / hsl() literal in CSS — every colour must be
//           a token, or it cannot follow the theme (night is the default);
//   radius  a border-radius other than 0, 2px, 50% (a dot), 100px / --radius-pill;
//   font    a font-family that is not a role token (var(--font-*), --fs-serif,
//           --prose-font) or inherit;
//   shadow  a box-shadow that is not none, an inset seam, or a sanctioned token
//           (--glow-live, --accent-glow*, --elev-frame, --elev-pop);
//   measure a `ch` cap on max-width (decision 11: text fills its column; to
//           shorten a line, narrow the COLUMN — a grid cell — never the text).
//   grid    a page-local grid-template-columns (layouts, 2026-12-12): page
//           arrangement belongs to the stock layouts ($lib/layout) and the
//           content grids (.sr-grid in sr-layouts.css). A single column, a
//           subgrid, a token (var(--…)) and a component's own anatomy (a
//           content-sized track, a data grid of 7+ columns) are not counted.
//
// Each category ratchets on its own, per file. `--update` also writes
// src/lib/design/system-report.json, which /admin/estate/design-system reads:
// the counts by file and area, and which pages are on <Layout> with which
// layout.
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
//   node scripts/check-design-system.mjs --report     # rewrite the report only
//   node scripts/check-design-system.mjs --check-report  # gate: fail if the report is stale
//
// The report is generated, so the gate checks it is fresh (gate-structural.sh):
// the design studio's "changes N pages" and /admin/estate/design-system read
// it, and nothing else regenerates it. `generatedAt` is left out of the
// comparison, and the output is ordered by name throughout, so the same tree
// gives the same report on any machine.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(ROOT, 'scripts/design-system-baseline.json');
const SCAN = ['src/routes', 'src/lib/components', 'src/lib/styles'];

// Where a literal IS the definition, or the surface is a deliberate dialect
// (decision 8: a dialect may restyle content, never chrome).
const EXEMPT = [
  /^src\/lib\/styles\/sr-tokens\.css$/, // generated token values
  /^src\/lib\/styles\/sr-system\.css$/, // the system itself (night patch values)
  /^src\/lib\/styles\/sr-layouts\.css$/, // the grid system itself
  /^src\/routes\/games\//, // game worlds: boards, pieces, team colours
  /^src\/lib\/components\/games\//,
];

// The illustration dialect (John, 2026-12-13): the landing's rambler and
// /projects' three field studies. Their colours
// ARE the drawing, as the game worlds' are, so colour is not counted there.
// Every other category still is, and chrome inside them (the account banner)
// is not illustration.
const ILLUSTRATION = [
  /^src\/lib\/components\/landing\/(?!AccountSyncBanner\.svelte$)/,
  /^src\/lib\/components\/projects\/(?:place|notes|sentence)\//,
  /^src\/lib\/components\/notes-paper\//,
];

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;
// 2px is in the house rules (CLAUDE.md: "Radius 0, 2px or 100px only").
const ALLOWED_RADIUS = /^(?:0|0px|2px|50%|100px|9999px|var\(--radius-(?:pill|none|card|control|field|sharp|round)\)|inherit|0 0 0 0)$/;
const CATS = ['colour', 'radius', 'font', 'shadow', 'measure', 'grid'];
const ALLOWED_GRID = /^(?:none|inherit|subgrid|1fr|minmax\(0,\s*1fr\)|100%|auto|var\(--[\w-]+\))$/;
const SECTION_TOKENS = [
  ['--layout-card-min', 'cards'],
  ['--layout-figure-min', 'figures'],
  ['--layout-chip-min', 'chips'],
  ['--layout-picture-min', 'pictures'],
  ['--layout-label', 'labelled'],
  ['--layout-trio-start', 'trio'],
];
const REPORT = join(ROOT, 'src/lib/design/system-report.json');
/** A grid that is a component's own anatomy, not a page arrangement, and so
 *  not the stock layouts' business (2026-12-12, after reading all 471):
 *   - a track sized to its content (`auto`, `max-content`, `min-content`,
 *     `fit-content()`): an icon | text | action row, a label column;
 *   - a data grid of 7+ columns (`repeat(7|12|40, …)`, `repeat(var(--n), …)`):
 *     a calendar, a heatmap, a chart's bins;
 *   - a gutter (2026-12-13): a fixed track of 140px or less (or a ch-bounded
 *     one) beside flexible ones, as a time, icon, label or figure column in a
 *     row. It is a content-sized track written as a number. A wider fixed
 *     track is a sidebar, which is arrangement and still counts. */
function isGutterTrack(t) {
  const m = t.match(/^([\d.]+)(px|rem|em)$/);
  if (m) return Number(m[1]) * (m[2] === 'px' ? 1 : 16) <= 140;
  return /^minmax\([^,]+,\s*[\d.]+ch\)$|^minmax\(0,\s*[\d.]+ch\)$|^minmax\([\d.]+ch,\s*[\d.]+ch\)$/.test(t);
}
function splitTracks(v) {
  const out = []; let depth = 0, cur = '';
  for (const c of v) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ' ' && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
function isComponentGrid(v) {
  const tracks = v.replace(/repeat\(\s*auto-(?:fit|fill)/g, 'repeat(AUTOFLOW');
  if (/\b(?:auto|max-content|min-content)\b|fit-content\(/.test(tracks)) return true;
  const parts = splitTracks(v.trim());
  // 7+ tracks in all (`7rem repeat(24, 1fr)`, a label then six columns): a data grid.
  const count = parts.reduce((n, t) => { const r = t.match(/^repeat\(\s*(\d+)\s*,/); return n + (r ? Number(r[1]) : 1); }, 0);
  if (count >= 7) return true;
  // Sized by tokens (`var(--margin) minmax(0, 1fr)`, `repeat(auto-fill,
  // minmax(var(--rg-min), 1fr))`): the sizes are already on the system.
  if (/var\(--/.test(v) && parts.every((t) => /^var\(--[\w-]+\)$/.test(t) || /fr\)?$/.test(t) || /^repeat\(\s*auto-f(?:it|ill),\s*minmax\((?:min\(\s*100%\s*,\s*)?(?:min\()?[^,]*var\(--[\w-]+\)/.test(t))) return true;
  if (parts.length > 1 && parts.some(isGutterTrack) && parts.every((t) => isGutterTrack(t) || /fr\)?$/.test(t))) return true;
  const rep = v.match(/^repeat\(\s*([^,]+),/);
  if (rep && (/var\(/.test(rep[1]) || Number(rep[1]) >= 7)) return true;
  return false;
}
/** Frames that put the page on <Layout> for it. */
const LAYOUT_FRAMES = ['HomeFrame', 'LegalPage', 'WelcomeFrame', 'DaydreamShell', 'DevelopmentWorkspace', 'ReleasesHub', 'CostDesk', 'RepositoriesDesk', 'PullsDesk'];
const ALLOWED_SHADOW = /^(?:none|inherit|var\(--(?:glow-live|accent-glow(?:-lg)?|elev-frame|elev-pop)\)|var\(--card-shadow(?:, none)?\))$/;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir).sort()) {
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

/** For each line of the CSS, the selector of the rule it sits in. */
function selectorsByLine(css) {
  const out = [];
  const stack = [];
  let line = 0;
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '\n') { out[line] ??= stack.at(-1) ?? ''; line++; }
    else if (c === '{') { stack.push(css.slice(start, i).trim()); start = i + 1; if (!/^@/.test(stack.at(-1))) out[line] = stack.at(-1); }
    else if (c === '}') { stack.pop(); start = i + 1; }
    else if (c === ';') start = i + 1;
  }
  out[line] ??= stack.at(-1) ?? '';
  return out;
}
/**
 * A row's anatomy (2026-12-13): the grid of one item in a list or table (a
 * li, tr, button or label, or a class named *-row / *-rows / *-hd / *-head)
 * with at least one track of fixed size, like a time | name | figure row.
 * It lays out one row's cells, not the page, so it is not counted; the list
 * those rows sit in still is.
 */
function isRowGrid(selector, v) {
  const last = selector.split(',').map((x) => x.trim().split(/[\s>+~]+/).at(-1) ?? '');
  const rowish = last.some((c) => /^(?:li|tr|button|label|dt|dd)\b/.test(c) || /\.[\w-]*(?:-row|-rows|-hd|-head)\b|\.row\b/.test(c));
  if (!rowish) return false;
  return splitTracks(v).some((t) => !/^(?:minmax\(0,\s*[\d.]+fr\)|[\d.]+fr)$/.test(t));
}

function audit(file) {
  const css = clean(cssOf(file, readFileSync(file, 'utf8')));
  const hits = { colour: [], radius: [], font: [], shadow: [], measure: [], grid: [] };
  const selectors = selectorsByLine(css);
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
    // Role tokens: --font-*, the field studies' --fs-serif (CLAUDE.md), and
    // --prose-font, the reading face ProseContent sets from a role token.
    if (f && !/^(?:var\(--(?:font-[\w-]+|fs-serif|prose-font)\)|inherit)$/.test(f[1].trim().replace(/\s*!important/, ''))) hits.font.push(`${i + 1}: ${line.trim()}`);
    // A ch cap beside text-overflow: ellipsis is a truncation width (a table
    // cell, a one-line label), not a reading measure.
    if (/max-(?:width|inline-size)\s*:[^;}]*\b\d+(?:\.\d+)?ch\b/.test(line) && !/text-overflow\s*:\s*ellipsis/.test(line)) hits.measure.push(`${i + 1}: ${line.trim()}`);
    for (const g of line.matchAll(/grid-template-columns\s*:\s*([^;}]+)/g)) {
      const v = g[1].trim().replace(/\s*!important/, '');
      if (!ALLOWED_GRID.test(v) && !isComponentGrid(v) && !isRowGrid(selectors[i] ?? '', v)) hits.grid.push(`${i + 1}: ${line.trim().slice(0, 120)}`);
    }
    const s = line.match(/box-shadow\s*:\s*([^;}]+)/);
    if (s) {
      const v = s[1].trim().replace(/\s*!important/, '');
      if (!ALLOWED_SHADOW.test(v) && !/^inset\b/.test(v)) hits.shadow.push(`${i + 1}: ${line.trim()}`);
    }
  });
  return hits;
}

const total = (h) => CATS.reduce((n, k) => n + h[k].length, 0);
const tally = (h) => Object.fromEntries(CATS.map((k) => [k, h[k].length]).filter(([, n]) => n > 0));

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
  // In a drawing the colours and the line lengths are the picture (a sticky
  // note, a ruled sheet), so neither counts. Shadows, radii and grids still do.
  if (ILLUSTRATION.some((re) => re.test(rel))) {
    h.colour = [];
    h.measure = [];
  }
  results.set(rel, h);
}

if (args.includes('--files')) {
  let sum = 0;
  for (const [rel, h] of results) {
    const n = total(h);
    sum += n;
    console.log(`${n === 0 ? 'ok  ' : 'DRIFT'} ${rel}  ${CATS.map((k) => `${k}=${h[k].length}`).join(' ')}`);
    for (const k of CATS) for (const l of h[k]) console.log(`      ${k.padEnd(7)} ${l}`);
  }
  console.log(`\n${sum} off-system declarations in ${results.size} file(s).`);
  process.exit(0);
}

const counts = Object.fromEntries([...results].map(([rel, h]) => [rel, tally(h)]).filter(([, t]) => Object.keys(t).length).sort());
const sumOf = (t) => Object.values(t).reduce((a, b) => a + b, 0);
const grand = Object.values(counts).reduce((a, t) => a + sumOf(t), 0);
const byCat = Object.fromEntries(CATS.map((k) => [k, Object.values(counts).reduce((a, t) => a + (t[k] ?? 0), 0)]));

if (args.includes('--summary')) {
  const byArea = {};
  for (const [rel, t] of Object.entries(counts)) {
    const area = areaOf(rel);
    byArea[area] = (byArea[area] ?? 0) + sumOf(t);
  }
  for (const [a, n] of Object.entries(byArea).sort((x, y) => y[1] - x[1])) console.log(`${String(n).padStart(6)}  ${a}`);
  console.log(`${String(grand).padStart(6)}  TOTAL in ${Object.keys(counts).length} files`);
  process.exit(0);
}

if (args.includes('--check-report')) {
  const prev = existsSync(REPORT) ? JSON.parse(readFileSync(REPORT, 'utf8')) : null;
  const next = buildReport();
  if (prev && JSON.stringify({ ...prev, generatedAt: '' }) === JSON.stringify({ ...next, generatedAt: '' })) {
    console.log(`check-design-report: OK — ${next.pages.length} pages, in step with the code.`);
    process.exit(0);
  }
  console.error(
    'check-design-report: src/lib/design/system-report.json is STALE (the design studio and /admin/estate/design-system read it).\n' +
      '  Run: node scripts/check-design-system.mjs --report   then commit the result.',
  );
  process.exit(1);
}

if (args.includes('--update') || args.includes('--report')) {
  if (args.includes('--update')) {
    writeFileSync(
      BASELINE,
      JSON.stringify(
        {
          $comment: 'check-design-system ratchet: off-system declarations per file, per category. Only ever lower it (--update after a cleanup).',
          total: grand,
          byCategory: byCat,
          files: counts,
        },
        null,
        2,
      ) + '\n',
    );
  }
  // Same content as before: keep the old time, so a re-run makes no diff.
  const report = buildReport();
  const prev = existsSync(REPORT) ? JSON.parse(readFileSync(REPORT, 'utf8')) : null;
  if (prev && JSON.stringify({ ...prev, generatedAt: '' }) === JSON.stringify({ ...report, generatedAt: '' })) report.generatedAt = prev.generatedAt;
  writeFileSync(REPORT, JSON.stringify(report, null, 1) + '\n');
  console.log(`check-design-system: ${args.includes('--update') ? 'baseline and ' : ''}report written — ${grand} across ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const rawBase = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')).files : {};
// An old baseline held one number per file: read it as that file's total.
const base = Object.fromEntries(Object.entries(rawBase).map(([rel, v]) => [rel, typeof v === 'number' ? { total: v } : v]));
const worse = [];
for (const [rel, t] of Object.entries(counts)) {
  const b = base[rel] ?? {};
  if ('total' in b && !CATS.some((k) => k in b)) {
    if (sumOf(t) > b.total) worse.push(`  ${rel}: ${b.total} -> ${sumOf(t)}`);
    continue;
  }
  for (const k of Object.keys(t)) if (t[k] > (b[k] ?? 0)) worse.push(`  ${rel}: ${k} ${b[k] ?? 0} -> ${t[k]}`);
}
if (worse.length) {
  console.error('check-design-system: off-system CSS went UP. Use tokens and the stock layouts (docs/design/design-system.md, docs/design/layouts.md):');
  for (const w of worse) console.error(`${w}   (detail: node scripts/check-design-system.mjs --files ${w.trim().split(':')[0]})`);
  process.exit(1);
}
const baseTotal = Object.values(base).reduce((a, b) => a + ('total' in b && !CATS.some((k) => k in b) ? b.total : sumOf(b)), 0);
console.log(`check-design-system: OK — ${grand} off-system declarations (baseline ${baseTotal}).${grand < baseTotal ? ' Lower than the floor: run with --update to lock it in.' : ''}`);

// ——— the report /admin/estate/design-system reads ———————————————————————————

function areaOf(rel) {
  return rel.replace(/^src\/(routes|lib\/components|lib\/styles)\/?/, '$1:').split('/').slice(0, 2).join('/');
}

/** Route id of a +page.svelte path: src/routes/a/(g)/[id]/+page.svelte -> /a/[id]. */
function routeOf(rel) {
  return (
    rel
      .replace(/^src\/routes/, '')
      .replace(/\/\+page\.svelte$/, '')
      .replace(/\/\([^/]+\)/g, '') || '/'
  );
}

/** The .sr-grid kinds a page renders: its own and those of every file it
 *  reaches through static imports ($lib or relative, barrels included), as
 *  `kind` or `kind/ratio` -> count. Read by the design studio to show which
 *  pages a grid change reaches. */
function fileNode(abs) {
  const memo = (fileNode.memo ??= new Map());
  if (memo.has(abs)) return memo.get(abs);
  const text = readFileSync(abs, 'utf8');
  const own = {};
  for (const m of text.matchAll(/<[a-z][^<>]*?\bsr-grid\b[^<>]*>/g)) {
    const kind = m[0].match(/data-kind="([\w-]+)"/)?.[1];
    if (!kind) continue;
    const ratio = m[0].match(/data-ratio="([\w-]+)"/)?.[1];
    const k = ratio ? `${kind}/${ratio}` : kind;
    own[k] = (own[k] ?? 0) + 1;
  }
  // Section types picked by token (`--layout-tile-min: var(--layout-figure-min)`,
  // a label column), and the shared `.grid` of cards.
  // The system's own stylesheets, the layout registry and the design studio
  // ($lib/design, which <Layout> and the root layout import) define the tokens
  // for everyone; a page reaches a type only through a component using it.
  const system = /src\/(?:app\.css|lib\/styles\/|lib\/layout\/|lib\/design\/)/.test(abs);
  if (!system) for (const [token, kind] of SECTION_TOKENS) {
    const n = text.split(`var(${token})`).length - 1;
    if (n) own[kind] = (own[kind] ?? 0) + n;
  }
  const cards = (text.match(/class="grid[\s"]/g) ?? []).length;
  if (cards) own.cards = (own.cards ?? 0) + cards;
  const deps = [];
  // Side-effect stylesheet imports (`import './post-prose.css'`).
  for (const m of text.matchAll(/import\s+'((?:\$lib|\.{1,2})\/[^']+\.css)'/g)) {
    const css = m[1].startsWith('$lib') ? join(ROOT, 'src/lib', m[1].slice(5)) : join(dirname(abs), m[1]);
    if (existsSync(css)) deps.push(css);
  }
  // Static imports and re-exports, and literal dynamic import('./X.svelte')
  // (lazy views count: they render on the page).
  for (const m of text.matchAll(/(?:(?:import|export)\s+(?:type\s+)?[\w{}\s,*$]+\s+from\s+|import\(\s*)'((?:\$lib|\.{1,2})\/[^']+)'/g)) {
    if (/^(?:import|export)\s+type\b/.test(m[0])) continue;
    const base = m[1].startsWith('$lib') ? join(ROOT, 'src/lib', m[1].slice(5)) : join(dirname(abs), m[1]);
    const target = [base, `${base}.ts`, `${base}.js`, join(base, 'index.ts'), join(base, 'index.js')].find(
      (c) => /\.(svelte|ts|js)$/.test(c) && !/\.(server|test)\.ts$/.test(c) && existsSync(c) && statSync(c).isFile(),
    );
    if (target) deps.push(target);
  }
  const node = { own, deps };
  memo.set(abs, node);
  return node;
}
function gridsOf(roots) {
  const seen = new Set();
  const out = {};
  const stack = [...roots];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    const { own, deps } = fileNode(f);
    for (const [k, n] of Object.entries(own)) out[k] = (out[k] ?? 0) + n;
    stack.push(...deps);
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function buildReport() {
  const registry = readFileSync(join(ROOT, 'src/lib/layout/page-layouts.ts'), 'utf8');
  const listed = {};
  for (const m of registry.matchAll(/'([^']+)':\s*\{\s*layout:\s*'([\w-]+)'(?:,\s*sections:\s*'([\w-]+)')?/g)) listed[m[1]] = { layout: m[2], sections: m[3] ?? null };
  const pages = [];
  for (const f of walk(join(ROOT, 'src/routes'))) {
    const rel = relative(ROOT, f);
    if (!rel.endsWith('/+page.svelte') || rel.startsWith('src/routes/games/')) continue;
    const text = readFileSync(f, 'utf8');
    // A page with no markup (a redirect stub) is not a page to migrate.
    if (!text.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').trim()) continue;
    const frame =
      ['PageWrap', 'PageFrame', ...LAYOUT_FRAMES, 'SrScope', 'HealthShell'].find((c) => new RegExp(`<${c}\\b`).test(text)) ?? null;
    // A shell can come from the page or from a +layout.svelte above it.
    const layouts = [];
    const layoutFiles = [];
    for (let d = dirname(f); d.startsWith(join(ROOT, 'src/routes')); d = dirname(d)) {
      const l = join(d, '+layout.svelte');
      if (existsSync(l)) { layouts.push(readFileSync(l, 'utf8')); layoutFiles.push(l); }
    }
    const shells = [text, ...layouts];
    const grids = gridsOf([f, ...layoutFiles]);
    const onLayout = shells.some(
      (t) => /<Layout\b/.test(t) || /\{#snippet head\(\)\}/.test(t) || LAYOUT_FRAMES.some((c) => new RegExp(`<${c}\\b`).test(t)),
    );
    const route = routeOf(rel);
    const t = counts[rel] ?? {};
    pages.push({ route, file: rel, frame, onLayout, layout: listed[route] ?? null, grids, grid: t.grid ?? 0, offSystem: sumOf(t) });
  }
  pages.sort((a, b) => a.route.localeCompare(b.route, 'en') || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const byArea = {};
  for (const [rel, t] of Object.entries(counts)) {
    const a = (byArea[areaOf(rel)] ??= { total: 0 });
    for (const [k, n] of Object.entries(t)) a[k] = (a[k] ?? 0) + n;
    a.total += sumOf(t);
  }
  return {
    $comment: 'Written by scripts/check-design-system.mjs --update / --report. Read by /admin/estate/design-system.',
    generatedAt: new Date().toISOString(),
    total: grand,
    byCategory: byCat,
    byArea,
    files: Object.entries(counts)
      .map(([file, t]) => ({ file, total: sumOf(t), ...t }))
      .sort((a, b) => b.total - a.total),
    pages,
  };
}
