import { error } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadFindings, loadNow, loadRun } from '$lib/mail-review/store.server';
import { stillHeld } from '$lib/mail-review/decide.server';
import { modelChoices } from '$lib/mail-review/model.server';
import { SITE_MODEL, mostCalls, paceOf, sinceOf, totals } from '$lib/mail-review/review';
import type { PageServerLoad } from './$types';

/** /admin/ai/mail-review: the one-off review of his old email. The owner himself only. */
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) error(404, 'Not found');
  event.depends('mail-review');
  const [run, findings, now] = await Promise.all([loadRun(), loadFindings(), loadNow()]);
  const held = await stillHeld(findings.flatMap((f) => (f.memoryId ? [f.memoryId] : [])));
  const choosing = !!run && run.phase !== 'counting';
  return {
    now: run && now, serverTime: new Date().toISOString(),
    models: choosing ? await modelChoices() : [],
    run: run && {
      id: run.id, phase: run.phase, paused: run.paused, stopped: run.stopped, updatedAt: run.updatedAt,
      accounts: run.accounts.map((a) => a.email),
      counts: Object.entries(run.counts).map(([year, c]) => ({ year, ...c })).filter((c) => c.mail + c.marketing > 0).reverse(),
      // Null on an older run until it is counted again, for the twelve months alone.
      total: run.span ?? (run.phase === 'counting' ? totals(run) : null), since: sinceOf(run),
      search: run.search ? { words: run.search.words, toRead: run.search.hits?.length ?? null, done: run.search.done, matched: run.search.matched } : null,
      searches: run.searches ?? [], countingYear: run.count.year,
      lane: run.at.lane, month: run.at.month,
      read: run.read, passed: run.passed, unread: run.unread, marketingSeen: run.marketingSeen, signals: run.signals,
      usd: run.usd, capUsd: run.capUsd, choice: run.choice ?? SITE_MODEL, waiting: run.waiting ?? null, interim: !!run.interim, readAll: !!run.readAll, pace: paceOf(run), mostCalls: mostCalls(run),
    },
    findings: findings.map((f) => ({
      ...f,
      forgotten: f.state === 'yes' && !!f.memoryId && !held.has(f.memoryId),
      evidence: f.evidence.map((e) => ({ ...e, href: run?.accounts[e.a] ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(run.accounts[e.a].email)}#all/${encodeURIComponent(e.id)}` : null })),
    })),
  };
};
