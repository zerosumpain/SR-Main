import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';

// Every read and write here is real, against an isolated local database: the
// subject lookups (jsonb containment on the evidence), the fold, the
// supersession, interest coverage, the reasons and the correlation ledger.
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
import { db } from '$lib/db';
import { daydreamThoughts } from '$lib/db/schema';
import { foldInto, interestCoverage, loadSubjectNotes, recentSubjects, supersedeOnSubject } from './subjects.server';
import { THINK_CADENCE_MS, questionAt } from './questions';
import { readSeenAgain } from './subjects';
import { readReplaces } from './topics';
import { readCheck } from '../second-look';
import { loadLedger, saveTests } from './ledger.server';
import { recordReason, loadTaste } from '../reasons.server';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { LEDGER_SETTING } from './ledger';

const database = process.env.DATABASE_URL ?? '';
const enabled = process.env.DAYDREAM_SUBJECT_TESTS === '1' && /(?:127\.0\.0\.1|localhost):15435\/(?:daydream_insight_local|connected_test)$/.test(database);

const ids: string[] = [];
const NOW = new Date();
// Per run, so a seeded preview database never shares a subject with the test.
const RUN = randomUUID().replace(/[^a-f]/g, '').slice(0, 6);
const sub = (key: string) => `${key}${RUN}`;
let ledgerBefore: unknown = null;
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

async function note(o: { kind?: string; title?: string; subject?: string; channel?: string; created?: Date; status?: string; feedback?: string | null; feedbackNote?: string | null }) {
  const id = `uiseed-subject-${randomUUID()}`;
  ids.push(id);
  await db.insert(daydreamThoughts).values({
    id,
    kind: o.kind ?? 'think_money_analysis',
    title: o.title ?? 'Sky TV monthly charge increased by £1.69',
    explanation: 'Read 1 card',
    narrative: 'From £38.00 to £39.69.',
    score: 1,
    components: { audited: 1 },
    evidence: [
      { kind: 'think-card', id: `spend:[]@${id}` },
      { kind: 'think-question', id: o.channel ?? 'money', note: 'x' },
      ...(o.subject ? [{ kind: 'think-subject', id: o.subject, note: 'subject' }] : []),
    ],
    dedupeKey: `think:test:${id}`,
    status: o.status ?? 'delivered',
    feedback: o.feedback ?? null,
    feedbackNote: o.feedbackNote ?? null,
    feedbackAt: o.feedback || o.feedbackNote ? NOW : null,
    proposedActions: [],
    createdAt: o.created ?? ago(1),
    updatedAt: NOW,
  });
  return id;
}

async function get(id: string) {
  const [r] = await db.select().from(daydreamThoughts).where(sql`${daydreamThoughts.id} = ${id}`);
  return r;
}

// File scope, so it runs after BOTH blocks — the cycle's rows are known only
// once it has written them.
beforeAll(async () => {
  if (enabled) ledgerBefore = await getSetting(LEDGER_SETTING);
});
afterAll(async () => {
  if (!enabled) return;
  if (ids.length) await db.delete(daydreamThoughts).where(inArray(daydreamThoughts.id, ids));
  // Whatever a cycle wrote under this run's subjects, even if it failed midway.
  await db.delete(daydreamThoughts).where(sql`${daydreamThoughts.evidence}::text like ${`%${RUN}%`}`);
  await setSetting(LEDGER_SETTING, ledgerBefore ?? {});
});

describe.skipIf(!enabled)('subjects against the local database', () => {

  it('finds notes by subject in every status, and nothing else', async () => {
    const a = await note({ subject: sub('merchant:sky'), status: 'expired', created: ago(100) });
    const b = await note({ subject: sub('merchant:sky') });
    await note({ subject: sub('merchant:github') });
    await note({});
    const rows = await loadSubjectNotes([sub('merchant:sky')], NOW);
    expect(rows.map((r) => r.id).sort()).toEqual([a, b].sort());
    expect(rows.find((r) => r.id === a)).toMatchObject({ open: false, answered: false, key: sub('merchant:sky') });
    expect(rows.find((r) => r.id === b)).toMatchObject({ open: true });
  });

  it('folds a repeat into the earlier note', async () => {
    const a = await note({ subject: sub('merchant:postcode-lottery') });
    await foldInto(a, '2026-10-15', NOW);
    await foldInto(a, '2026-10-16', NOW);
    const r = await get(a);
    expect(readSeenAgain(r.proposedActions)).toEqual(['2026-10-15', '2026-10-16']);
    expect(r.recurrenceCount).toBeGreaterThanOrEqual(2);
  });

  it('archives the older notes under a revision, and records what it replaced', async () => {
    const old = await note({ subject: sub('merchant:sky-2'), created: ago(50) });
    const fresh = await note({ subject: sub('merchant:sky-2'), title: 'Sky rose again, to £41.50' });
    expect(await supersedeOnSubject(fresh, [{ id: old, title: 'Sky TV monthly charge increased by £1.69' }], NOW)).toBe(1);
    expect(await get(old)).toMatchObject({ status: 'archived', suppressedReason: `superseded: ${fresh}` });
    expect(readReplaces((await get(fresh)).proposedActions)).toEqual([{ id: old, title: 'Sky TV monthly charge increased by £1.69' }]);
  });

  it('lists recent subjects, and only topic subjects for a research cycle', async () => {
    await note({ kind: 'think_research', subject: sub('topic:ember-1'), channel: 'research', title: 'Blind names in Ember-1' });
    const all = await recentSubjects(NOW);
    const research = await recentSubjects(NOW, { prefix: 'topic:' });
    expect(all.some((s) => s.key === sub('merchant:sky'))).toBe(true);
    expect(research.every((s) => s.key.startsWith('topic:'))).toBe(true);
    expect(research.some((s) => s.key === sub('topic:ember-1'))).toBe(true);
  });

  it('counts his verdicts on an interest, reasons included', async () => {
    await note({ kind: 'think_research', subject: sub('topic:barns-ness'), channel: 'research', feedback: 'not_useful', created: ago(30) });
    await note({ kind: 'think_research', subject: sub('topic:barns-ness'), channel: 'research', feedback: 'not_useful', feedbackNote: 'already_knew', created: ago(10) });
    const cov = await interestCoverage(NOW);
    expect(cov.get(sub('topic:barns-ness'))).toMatchObject({ verdicts: [true, true] });
  });

  it('files "not now" with no verdict, and keeps the taste from "already knew"', async () => {
    const a = await note({ title: 'Steps are up this week' });
    const b = await note({ title: 'Read Wild Mind tonight', kind: 'think_research', channel: 'research' });
    await recordReason(a, 'already_knew');
    await recordReason(b, 'not_now');
    expect(await get(a)).toMatchObject({ feedback: 'not_useful', feedbackNote: 'already_knew', status: 'dismissed' });
    expect(await get(b)).toMatchObject({ feedback: null, feedbackNote: 'not_now', status: 'expired', suppressedReason: 'owner: not now' });
    const taste = await loadTaste(NOW, { researchOnly: false });
    expect(taste.some((t) => t.title === 'Steps are up this week' && t.reason === 'already_knew')).toBe(true);
    // A research cycle never sees a private note's title.
    expect((await loadTaste(NOW, { researchOnly: true })).some((t) => t.title === 'Steps are up this week')).toBe(false);
  });

  it('keeps the correlation ledger across saves', async () => {
    await setSetting(LEDGER_SETTING, {});
    const e = { a: 'sleepMinutes', b: 'recoveryScore', days: 90, n: 62, tests: [{ label: 'same day', r: 0.04, n: 62, p: 0.78 }], at: NOW.toISOString() };
    await saveTests([e]);
    await saveTests([{ ...e, a: 'steps', at: new Date(NOW.getTime() + 1000).toISOString() }]);
    const l = await loadLedger();
    expect(Object.keys(l).sort()).toEqual(['correlate:recoveryScore~sleepMinutes', 'correlate:recoveryScore~steps']);
  });
});

// ── One think cycle end to end: the model and the spend tool are stubbed, the
// rest — audit, subject rule, persistence, fold, supersession — is real.
const cycle = vi.hoisted(() => ({ reply: '', spend: '', check: '' }));
vi.mock('./reads', async (orig) => ({ ...(await orig<typeof import('./reads')>()), spendTool: async () => cycle.spend }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: async () => ({ client: {}, model: 'stub' }) }));
vi.mock('../model', () => ({ resolveDaydreamModel: async () => ({ provider: 'openrouter', modelId: 'stub' }) }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: async () => ({ raised: false, reason: 'test' }) }));
vi.mock('./profile', () => ({ buildProfileLines: async () => [] }));
vi.mock('$lib/llm/tool-loop', () => ({
  runToolLoop: async (o: { messages: Array<{ content: string }>; execute: (c: { name: string; args: Record<string, unknown> }) => Promise<string> }) => {
    // The second look, which is given the note and what it rests on.
    if (o.messages[0].content.includes('HE HAS NOT SEEN THIS NOTE')) return { reply: cycle.check, rounds: 1, usage: { prompt: 7, completion: 1 } };
    // Cited by the id it came back with: the cycle deals cards of its own first.
    const card = /\[(C\d+)\]/.exec(await o.execute({ name: 'spend', args: { days: 30 } }))?.[1];
    return { reply: cycle.reply.replace('"SPEND"', JSON.stringify(card)), rounds: 1, usage: { prompt: 0, completion: 0 } };
  },
}));

describe.skipIf(!enabled)('a think cycle against the local database', () => {
  // A merchant name unique to this run, so a seeded database cannot answer for it.
  const shop = `Skyqa${RUN}`;
  const sky = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ notes: [{ outcome: 'money_analysis', title: `Sky TV went up by £1.69 ${RUN}`, body: 'Sky now takes £39.69 a month, up £1.69 from September.', cites: ['SPEND'], subject: `merchant:${shop}`, ...over }] });

  it('writes the first note, folds the repeat, and revises on a new figure', async () => {
    const { runThink } = await import('./run');
    const t0 = new Date(NOW.getTime() + 60_000);
    // The slot decides the channel; a private one is all this needs.
    const at = (h: number) => {
      let d = new Date(t0.getTime() + h * 3_600_000);
      while (questionAt(d).channel === 'research') d = new Date(d.getTime() + THINK_CADENCE_MS);
      return d;
    };

    cycle.spend = `${shop.toUpperCase()}: 1 payment\n  2026-10-10 ${shop.toUpperCase()} DIGITAL £39.69 [bank]`;
    cycle.reply = sky();
    cycle.check = JSON.stringify({ verdict: 'holds', matters: 'yes', reasoning: 'The bank line says so.', challenges: [] });
    const first = await runThink({ now: at(0) });
    expect(first.error).toBeNull();
    expect(first.notes.created).toBe(1);
    expect(first.checks).toMatchObject([{ verdict: 'holds', matters: 'yes', went: 'tell' }]);

    cycle.reply = sky({ title: `Sky charge rose £1.69 this month ${RUN}` });
    const second = await runThink({ now: at(5) });
    expect(second.subjects.folded).toBe(1);
    expect(second.notes.created).toBe(0);

    cycle.spend = `${shop.toUpperCase()}: 1 payment\n  2026-11-10 ${shop.toUpperCase()} DIGITAL £41.50 [bank]`;
    cycle.reply = sky({ title: `Sky rose again, to £41.50 ${RUN}`, body: 'Sky now takes £41.50 a month, a second rise.', changed: 'a second rise, to £41.50' });
    // Knocked down: he never sees it, and the note it would have replaced stays.
    cycle.check = JSON.stringify({ verdict: 'wrong', matters: 'yes', reasoning: 'The £41.50 is one bill for two boxes.', lesson: 'I check what a bill covers before calling it a rise.', challenges: [{ doubt: 'Is it one box?', finding: 'It is two.', survives: false }] });
    cycle.spend = `${shop.toUpperCase()}: 1 payment\n  2026-11-01 ${shop.toUpperCase()} DIGITAL £40.10 [bank]`;
    cycle.reply = sky({ title: `Sky is £40.10 now ${RUN}`, body: 'Sky now takes £40.10 a month, up again.', changed: 'up again, to £40.10' });
    const down = await runThink({ now: at(8) });
    expect(down).toMatchObject({ subjects: { revised: 0, superseded: 0 }, checks: [{ went: 'held', verdict: 'wrong' }], notified: 0, acted: 0 });
    const [held] = await db.select().from(daydreamThoughts).where(eq(daydreamThoughts.title, `Sky is £40.10 now ${RUN}`));
    expect(held).toMatchObject({ status: 'suppressed', reviewVerdict: 'refuted', reviewNarrative: 'I check what a bill covers before calling it a rise.' });
    expect(held.suppressedReason).toMatch(/^second_look: wrong/);
    expect(readCheck(held.proposedActions)).toMatchObject({ went: 'held' });

    cycle.check = JSON.stringify({ verdict: 'holds', matters: 'yes', reasoning: 'Two bank lines.', challenges: [], step: { fits: false, instead: 'Call Sky about the £41.50' } });
    cycle.spend = `${shop.toUpperCase()}: 1 payment\n  2026-11-10 ${shop.toUpperCase()} DIGITAL £41.50 [bank]`;
    cycle.reply = sky({ title: `Sky rose again, to £41.50 ${RUN}`, body: 'Sky now takes £41.50 a month, a second rise.', changed: 'a second rise, to £41.50' });
    const third = await runThink({ now: at(10) });
    expect(third.subjects).toMatchObject({ revised: 1, superseded: 1 });

    const rows = await db
      .select({ id: daydreamThoughts.id, status: daydreamThoughts.status, narrative: daydreamThoughts.narrative, actions: daydreamThoughts.proposedActions, title: daydreamThoughts.title })
      .from(daydreamThoughts)
      .where(sql`${daydreamThoughts.evidence} @> ${JSON.stringify([{ kind: 'think-subject', id: `merchant:${shop.toLowerCase()}` }])}::jsonb`);
    for (const r of rows) ids.push(r.id);
    // Checked is not answered: it could still be replaced.
    expect(rows.find((r) => r.title === `Sky TV went up by £1.69 ${RUN}`)).toMatchObject({ status: 'archived' });
    const orig = rows.find((r) => r.title === `Sky TV went up by £1.69 ${RUN}`)!;
    const rev = rows.find((r) => r.title === `Sky rose again, to £41.50 ${RUN}`)!;
    expect(orig.status).toBe('archived');
    expect(readSeenAgain(orig.actions)).toHaveLength(1);
    expect(rev.narrative).toMatch(/^What changed: a second rise, to £41\.50/);
    expect(rev.narrative).toContain('Next: Call Sky about the £41.50');
    expect(readReplaces(rev.actions).map((r) => r.id)).toEqual([orig.id]);
  });
});
