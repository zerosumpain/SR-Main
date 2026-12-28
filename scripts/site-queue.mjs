#!/usr/bin/env node
// The queue of ideas John has said yes to, from the machine Claude Code runs on.
//
//   site-queue list [--live]            what is waiting, furthest on first
//   site-queue show <slug>              the whole brief
//   site-queue take <slug>              start it (state: building)
//   site-queue release <slug> [note]    give it back
//   site-queue ready <slug> --pr <url> --link <preview> [--note <text>]   (one of the two will do)
//   site-queue live <slug> [--pr <url>] only for a repository the release log cannot see
//   site-queue set <slug> --repo <name> | --pr <url> | --note <text>
//
// Reads CLAUDE_CHANGELOG_TOKEN from the environment or ~/.claude-changelog.env.
// SITE_QUEUE_URL points it at a local preview.

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const [cmd = 'list', ...rest] = process.argv.slice(2);
const flags = {};
const words = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
  else words.push(rest[i]);
}
const [slug, ...tail] = words;

function token() {
  if (process.env.CLAUDE_CHANGELOG_TOKEN) return process.env.CLAUDE_CHANGELOG_TOKEN;
  try {
    const line = readFileSync(`${homedir()}/.claude-changelog.env`, 'utf8').split('\n').find((l) => /^(export )?CLAUDE_CHANGELOG_TOKEN=/.test(l));
    return line?.replace(/^[^=]*=/, '').replace(/^["']|["']$/g, '') ?? '';
  } catch {
    return '';
  }
}

async function call(body) {
  const url = process.env.SITE_QUEUE_URL ?? 'https://strangeramblings.com/api/site-queue';
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  const out = await res.json().catch(() => ({ error: `the site answered ${res.status}` }));
  if (!res.ok) {
    console.error(out.error ?? `the site answered ${res.status}`);
    process.exit(1);
  }
  return out;
}

const said = (h) => (h.approvedAt ? 'He tried it and said it is good: merge its pull request, or open one.' : '');
// 'started' is the worker's: he pressed Start, and it is about to take it.
const line = (i) => `${(i.handoff.approvedAt ? 'approved' : i.handoff.startAt ? 'started' : i.handoff.state).padEnd(9)} ${i.handoff.repo.padEnd(22)} ${i.slug}\n          ${i.title}`;
const move = async (change) => {
  if (!slug) return usage();
  const { handoff } = await call({ action: 'move', slug, ...change });
  console.log(`${slug}: ${handoff.state}, ${handoff.repo}${handoff.prUrl ? `, ${handoff.prUrl}` : ''}${handoff.link ? `, ${handoff.link}` : ''}`);
};
const text = (v) => (typeof v === 'string' ? v : undefined);
function usage() {
  console.error('site-queue list | show <slug> | take <slug> | release <slug> [note] | ready <slug> --pr <url> --link <url> | live <slug> | set <slug> --repo|--pr|--note');
  process.exit(2);
}

switch (cmd) {
  case 'list': {
    const { items } = await call({ action: 'list', live: flags.live === true });
    console.log(items.length ? items.map(line).join('\n') : 'Nothing is waiting.');
    break;
  }
  case 'show': {
    if (!slug) usage();
    const { item } = await call({ action: 'show', slug });
    const h = item.handoff;
    console.log([`# ${item.title}`, `${h.state} · ${h.repo}${h.page ? ` · ${h.page}` : ''} · accepted ${item.acceptedAt.slice(0, 10)}`, item.detail, item.criteria.length ? `Must have:\n${item.criteria.map((c) => `- ${c}`).join('\n')}` : '', said(h), h.note ? `Note: ${h.note}` : '', item.notes.length ? `Notes on the idea:\n${item.notes.map((n) => `- ${n}`).join('\n')}` : ''].filter(Boolean).join('\n\n'));
    break;
  }
  case 'take':
    await move({ state: 'building' });
    break;
  case 'release':
    await move({ state: 'queued', note: tail.join(' ') || text(flags.note) });
    break;
  case 'ready':
    await move({ state: 'ready', link: text(flags.link), prUrl: text(flags.pr), note: text(flags.note) });
    break;
  case 'live':
    await move({ state: 'live', prUrl: text(flags.pr), note: text(flags.note) });
    break;
  case 'set':
    await move({ repo: text(flags.repo), prUrl: text(flags.pr), link: text(flags.link), note: text(flags.note) });
    break;
  default:
    usage();
}
