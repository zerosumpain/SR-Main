#!/usr/bin/env node
// studio-make-permanent — move what the design studio has published into the
// code, so the code holds the design and the studio's override can go.
//
// The studio (/admin/estate/design-system/studio, History tab, "Make it
// permanent") downloads a file of edits, written by `permanentExport` in
// src/lib/design/studio-permanent.ts. This applies them to this checkout:
//
//   css-token     a custom property in a CSS rule (src/lib/styles/sr-layouts.css
//                 :root; the night accent's copy in src/app.css)
//   layout-token  a token one stock layout carries (src/lib/layout/layouts.ts)
//   page-layout   a route's layout (src/lib/layout/page-layouts.ts)
//   json-token    a shared token in SR-Infra's design/tokens.json: only with
//                 --infra <SR-Infra checkout>. Those tokens are shared with
//                 SR-Health and the iOS app, so the change reaches them too.
//
// It also moves the studio's own record of the stock values
// (GRID_TOKENS `initial` in studio.ts, STOCK_ACCENT in themes.ts) so the studio and its
// tests agree with the sheets, and regenerates the design report when the
// registry changes. Each edit names the value it expects to replace: if the
// code has moved since the export, nothing is written.
//
//   node scripts/studio-make-permanent.mjs design-studio.json             apply
//   node scripts/studio-make-permanent.mjs design-studio.json --dry-run   show, write nothing
//   node scripts/studio-make-permanent.mjs design-studio.json --infra ../SR-Infra
//
// Then: npm test, open a pull request, and once the release is live choose
// "Start again from the original design" in the studio and publish.

// @ts-nocheck — a standalone node script run by `node`, never bundled, like
// scripts/studio-gate.mjs: studio-make-permanent.test.ts imports applyPermanent
// from it, which would otherwise pull it into svelte-check as untyped JS.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO = 'src/lib/design/studio.ts';
const THEMES = 'src/lib/design/themes.ts';
/** SR-Infra token paths that are a studio grid token, so its `initial` moves with them. */
const GRID_PATHS = { 'space.tile-gap': '--tile-gap', 'layout.page-max-wide.css': '--page-max-wide' };
const SR_TOKENS = 'src/lib/styles/sr-tokens.css';
const INFRA_TOKENS = 'design/tokens.json';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Comments blanked to spaces, so offsets still line up with the text. */
const blank = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

/** Replace `token: value;` inside the first rule whose selector list holds `selector` and declares it. */
function setCssToken(css, selector, token, from, to) {
  const masked = blank(css);
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  for (let m; (m = rule.exec(masked)); ) {
    const selectors = m[1].split(',').map((x) => x.trim());
    if (!selectors.includes(selector)) continue;
    const decl = new RegExp(`(^|[\\s;])(${esc(token)}\\s*:\\s*)([^;]+?)(\\s*;)`);
    const d = decl.exec(m[2]);
    if (!d) continue;
    if (from !== null && d[3].trim() !== from) return { error: `${token} in ${selector} is ${d[3].trim()}, expected ${from}` };
    const at = m.index + m[1].length + 1 + d.index + d[1].length + d[2].length;
    return { text: css.slice(0, at) + to + css.slice(at + d[3].length) };
  }
  return { error: `no ${token} declared in a rule for ${selector}` };
}

/** The text span of one layout's entry in LAYOUTS (layouts.ts). */
function layoutSpan(ts, layout) {
  const head = new RegExp(`\\n  (?:${esc(layout)}|'${esc(layout)}'): \\{\\n`);
  const m = head.exec(ts);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = ts.indexOf('\n  },', start);
  return end < 0 ? null : { start, end };
}

/** Set a token in a layout's `tokens: { … }` line, adding the line if it has none. */
function setLayoutToken(ts, layout, token, from, to) {
  const span = layoutSpan(ts, layout);
  if (!span) return { error: `no layout ${layout} in LAYOUTS` };
  const body = ts.slice(span.start, span.end);
  const line = body.match(/^(\s*)tokens: \{(.*)\},$/m);
  const entries = line ? [...line[2].matchAll(/'(--[\w-]+)':\s*'([^']*)'/g)].map((x) => [x[1], x[2]]) : [];
  const now = entries.find(([k]) => k === token)?.[1] ?? null;
  if (from !== now) return { error: `${layout} has ${token} ${now ?? 'unset'}, expected ${from ?? 'unset'}` };
  const next = now === null ? [...entries, [token, to]] : entries.map(([k, v]) => [k, k === token ? to : v]);
  const text = `tokens: { ${next.map(([k, v]) => `${quote(k)}: ${quote(v)}`).join(', ')} },`;
  const nextBody = line ? body.replace(/^(\s*)tokens: \{.*\},$/m, `$1${text}`) : `${body}\n    ${text}`;
  return { text: ts.slice(0, span.start) + nextBody + ts.slice(span.end) };
}

const STUDIO_GROUP = '  // ——— Chosen in the design studio and made permanent.';

/** Set a route's layout in PAGE_LAYOUTS, keeping its section style; add a line if it is not listed. */
function setPageLayout(ts, route, from, to) {
  const line = new RegExp(`^(  ${esc(quote(route))}:\\s*\\{\\s*layout:\\s*)'([\\w-]+)'`, 'm');
  const m = ts.match(line);
  const now = m ? m[2] : null;
  if (from !== now) return { error: `${route} is ${now ?? 'not listed'}, expected ${from ?? 'not listed'}` };
  if (m) return { text: ts.replace(line, `$1'${to}'`) };
  const end = ts.indexOf('\n};', ts.indexOf('export const PAGE_LAYOUTS'));
  if (end < 0) return { error: 'PAGE_LAYOUTS not found' };
  const group = ts.includes(STUDIO_GROUP) ? '' : `\n\n${STUDIO_GROUP}`;
  return { text: `${ts.slice(0, end)}${group}\n  ${quote(route)}: { layout: '${to}' },${ts.slice(end)}` };
}

function setJsonToken(json, path, from, to) {
  let node = json;
  for (const k of path.slice(0, -1)) {
    if (!node || typeof node[k] !== 'object') return { error: `no ${path.join('.')} in tokens.json` };
    node = node[k];
  }
  const last = path.at(-1);
  if (!(last in node)) return { error: `no ${path.join('.')} in tokens.json` };
  if (from !== null && node[last] !== from) return { error: `${path.join('.')} is ${node[last]}, expected ${from}` };
  node[last] = to;
  return {};
}

/** Keep studio.ts's record of a token's stock value in step with its sheet. */
function setStudioInitial(ts, token, to) {
  const at = ts.indexOf(`name: ${quote(token)},`);
  if (at < 0) return { error: `${token} is not in GRID_TOKENS` };
  const end = ts.indexOf('\n  },', at);
  let entry = ts.slice(at, end).replace(/initial: '[^']*',/, `initial: ${quote(to)},`);
  // A plain length now: the slider reads its spot from it, and it no longer "grows with the screen".
  if (/^[\d.]+px$/.test(to)) entry = entry.replace(/, at: [\d.]+/, '').replace(/\n\s*defaultLabel: '[^']*',/, '');
  return { text: ts.slice(0, at) + entry + ts.slice(end) };
}

/**
 * Apply an export's edits to file texts. `files` maps a path (SR-Main paths as
 * they are, SR-Infra's tokens.json as `infra:design/tokens.json`) to its text.
 * Returns the changed texts and anything that did not apply; a caller writes
 * nothing unless `problems` is empty.
 */
export function applyPermanent(files, exp, { infra = false } = {}) {
  const out = new Map(files);
  const problems = [];
  const skipped = [];
  if (exp?.kind !== 'sr-design-studio/permanent' || exp.version !== 1 || !Array.isArray(exp.edits)) {
    return { files: out, problems: ['not a design studio export (kind sr-design-studio/permanent, version 1)'], skipped };
  }
  const read = (f) => {
    if (!out.has(f)) throw new Error(`missing ${f}`);
    return out.get(f);
  };
  let json = null;
  const step = (edit, fn) => {
    try {
      const r = fn();
      if (r.error) problems.push(`${edit.say}: ${r.error}`);
      return r;
    } catch (e) {
      problems.push(`${edit.say}: ${e.message}`);
      return {};
    }
  };
  for (const e of exp.edits) {
    // The accent and the shared tile gap live in SR-Infra; the night accent's
    // copy in app.css goes with them, never alone.
    const shared = e.kind === 'json-token' || (e.kind === 'css-token' && e.file !== 'src/lib/styles/sr-layouts.css');
    if (shared && !infra) {
      skipped.push(e.say);
      continue;
    }
    if (e.kind === 'css-token') {
      const r = step(e, () => setCssToken(read(e.file), e.selector, e.token, e.from, e.to));
      if (r.text) out.set(e.file, r.text);
      if (r.text && e.file === 'src/lib/styles/sr-layouts.css') {
        const s = step(e, () => setStudioInitial(read(STUDIO), e.token, e.to));
        if (s.text) out.set(STUDIO, s.text);
      }
    } else if (e.kind === 'layout-token') {
      const r = step(e, () => setLayoutToken(read(e.file), e.layout, e.token, e.from, e.to));
      if (r.text) out.set(e.file, r.text);
    } else if (e.kind === 'page-layout') {
      const r = step(e, () => setPageLayout(read(e.file), e.route, e.from, e.to));
      if (r.text) out.set(e.file, r.text);
    } else if (e.kind === 'json-token') {
      json ??= JSON.parse(read(`infra:${INFRA_TOKENS}`));
      const r = step(e, () => setJsonToken(json, e.path, e.from, e.to));
      if (r.error) continue;
      // Move the studio's record of the stock value with it.
      if (e.css) {
        const ts = read(STUDIO);
        const line = `${quote(e.css.token)}: ${quote(e.css.from)},`;
        if (!ts.includes(line)) problems.push(`${e.say}: ${line} not found in ${STUDIO}`);
        else out.set(STUDIO, ts.replace(line, `${quote(e.css.token)}: ${quote(e.to)},`));
      }
      const grid = GRID_PATHS[e.path.join('.')];
      if (grid) {
        const s = step(e, () => setStudioInitial(read(STUDIO), grid, e.to));
        if (s.text) out.set(STUDIO, s.text);
      }
      const accent = e.path[1] === 'accent' && e.path[0] === 'color' ? (e.path[2] === 'light' ? 'day' : 'night') : null;
      if (accent) {
        const ts = read(THEMES);
        const re = new RegExp(`(STOCK_ACCENT = \\{[^}]*\\b${accent}: )'#[0-9a-f]{6}'`);
        if (!re.test(ts)) problems.push(`${e.say}: STOCK_ACCENT not found in ${THEMES}`);
        else out.set(THEMES, ts.replace(re, `$1'${e.to}'`));
      }
    } else problems.push(`unknown edit kind ${e.kind}`);
  }
  if (json) out.set(`infra:${INFRA_TOKENS}`, `${JSON.stringify(json, null, 2)}\n`);
  return { files: out, problems, skipped };
}

// ——— command line ——————————————————————————————————————————————————————————

function main(argv) {
  const args = argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--infra');
  const dry = args.includes('--dry-run');
  const infraDir = args.includes('--infra') ? resolve(args[args.indexOf('--infra') + 1] ?? '') : null;
  if (!file) {
    console.error('usage: node scripts/studio-make-permanent.mjs <export.json> [--dry-run] [--infra <SR-Infra checkout>]');
    return 2;
  }
  const exp = JSON.parse(readFileSync(resolve(file), 'utf8'));
  const files = new Map();
  for (const e of exp.edits ?? []) if (e.repo === 'SR-Main') files.set(e.file, readFileSync(join(ROOT, e.file), 'utf8'));
  files.set(STUDIO, readFileSync(join(ROOT, STUDIO), 'utf8'));
  files.set(THEMES, readFileSync(join(ROOT, THEMES), 'utf8'));
  if (infraDir) {
    const src = join(infraDir, INFRA_TOKENS);
    if (!existsSync(src)) {
      console.error(`studio-make-permanent: ${src} not found: --infra must be an SR-Infra checkout.`);
      return 2;
    }
    files.set(`infra:${INFRA_TOKENS}`, readFileSync(src, 'utf8'));
  }
  const { files: next, problems, skipped } = applyPermanent(files, exp, { infra: !!infraDir });
  if (problems.length) {
    console.error('studio-make-permanent: nothing written. The code has moved since the export, or the export is not one:');
    for (const p of problems) console.error(`  ${p}`);
    return 1;
  }
  const changed = [...next].filter(([f, t]) => files.get(f) !== t);
  for (const [f] of changed) console.log(`${dry ? 'would change' : 'changed'}  ${f.startsWith('infra:') ? join(infraDir, f.slice(6)) : f}`);
  // One line per setting: an accent's shades and copies come with it.
  const main = exp.edits.filter((e) => skipped.includes(e.say) && !e.follows);
  for (const e of main) console.log(`left alone (needs --infra <SR-Infra checkout>)  ${e.say}`);
  if (skipped.length > main.length) console.log(`  and ${skipped.length - main.length} values that go with them`);
  for (const s of exp.stays ?? []) console.log(`stays a studio setting  ${s}`);
  if (dry) return 0;
  for (const [f, t] of changed) writeFileSync(f.startsWith('infra:') ? join(infraDir, f.slice(6)) : join(ROOT, f), t);
  if (changed.some(([f]) => f.startsWith('infra:'))) {
    // Rebuild the shared sheet and take the new copy, as the adoption did (#1132).
    const built = spawnSync(process.execPath, ['scripts/build-tokens.mjs'], { cwd: infraDir, stdio: 'inherit' });
    if (built.status !== 0) return built.status ?? 1;
    copyFileSync(join(infraDir, 'design/dist/sr-tokens.css'), join(ROOT, SR_TOKENS));
    console.log(`changed  ${SR_TOKENS} (from SR-Infra design/dist; commit SR-Infra too)`);
  }
  if (changed.some(([f]) => f === 'src/lib/layout/page-layouts.ts')) {
    // The registry feeds the design report; keep it fresh for the gate.
    const r = spawnSync(process.execPath, ['scripts/check-design-system.mjs', '--report'], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) return r.status ?? 1;
  }
  console.log('\nNext: npm test, open a pull request, and once it is live choose "Start again from the original design" in the studio and publish.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv));
