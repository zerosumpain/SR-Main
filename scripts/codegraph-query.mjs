#!/usr/bin/env node
/**
 * codegraph-query.mjs: ask the build-history graph a question from a shell.
 *
 *   node scripts/codegraph-query.mjs 'file:src/lib/jkai/sandbox.ts'
 *   node scripts/codegraph-query.mjs 'topic:"how the tool bridge authenticates"'
 *
 * Needs CLAUDE_CHANGELOG_SECRET. JKAI_API_URL names the site (default: this box).
 * Exit codes: 0 served or empty (both are answers), 2 misconfigured, 1 failed.
 */
const API =
  process.env.JKAI_API_URL?.replace(/\/$/, '') || 'http://127.0.0.1:4173';
const TOKEN = process.env.CLAUDE_CHANGELOG_SECRET || '';

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : null;
};
const query = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1]?.startsWith('--') !== true).join(' ').trim();

if (!query) {
  console.error(`Ask the build-history graph what this codebase already knows.

  codegraph-query.mjs 'file:src/lib/jkai/sandbox.ts'
  codegraph-query.mjs 'fingerprint:typecheck:TS2345 | episodes limit=3'
  codegraph-query.mjs 'topic:"the tool bridge" | lessons limit=5'

Seeds: file:PATH[,PATH]  gate:NAME  fingerprint:FP  topic:"text"
Stages: | hops 1|2  | lessons  | episodes verdict=verified,landed limit=N  | budget N`);
  process.exit(2);
}

if (!TOKEN) {
  console.error('codegraph: no credential in the environment. Set CLAUDE_CHANGELOG_SECRET.');
  process.exit(2);
}

const res = await fetch(`${API}/api/jkai/codegraph/query`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
  body: JSON.stringify({
    query,
    channel: 'pull',
    buildId: flag('build') || process.env.JKAI_BUILD_ID || null,
  }),
}).catch((e) => {
  console.error(`codegraph: cannot reach ${API} — ${e.message}`);
  process.exit(1);
});

const text = await res.text();
if (!res.ok) {
  console.error(`codegraph: ${res.status} — ${text.slice(0, 400)}`);
  process.exit(res.status === 400 ? 2 : 1);
}

const data = JSON.parse(text);
// Print the rendered block: it already says "NO PRECEDENT" when empty, which is
// an answer the agent should act on rather than an absence it should ignore.
console.log(data.block);
console.log(`\n[${data.outcome} · ${data.lessons?.length ?? 0} lessons · ${data.episodes?.length ?? 0} episodes · ${data.durationMs}ms]`);
