// src/lib/brain/look.server.ts
//
// One look at one ambition, in three calls so that rule 7 holds: INSIDE reads
// his own record with no web, OUTSIDE is given the web and one scrubbed question
// and nothing else, SETTLE has no tools and code checks what it says
// (`settle.ts`). Every call is tagged so it counts against the thinking cap.

import type OpenAI from 'openai';
import { and, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { withActivity } from '$lib/context/activity';
import { db } from '$lib/db';
import { jkaiAmbition, jkaiAmbitionLog, jkaiPlan, jkaiRun } from '$lib/db/schema';
import { quotaGuard } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { parseReply } from '$lib/daydream/think/audit';
import { createToolbox, renderCard, type Card, type Toolbox } from '$lib/daydream/think/tools';
import { actCalendar } from '$lib/daydream/act/act.server';
import { roundUpDay } from '$lib/daydream/act/loops';
import { DAYDREAM_CHANNELS } from '$lib/daydream/think/notes';
import { runsOutFirst } from '$lib/daydream/think/ring';
import { DEFAULT_SUBJECT, errMsg } from '$lib/daydream/types';
import { weigh, type Tokens } from '$lib/daydream/usage';
import { weighedSince } from '$lib/daydream/usage.server';
import { getLLMClient } from '$lib/llm/client';
import { runToolLoop } from '$lib/llm/tool-loop';
import { localDay } from '$lib/owner-data/day';
import { resolveChatWorkModel } from '$lib/server/models/workload-settings';
import { notifyOwner } from '$lib/server/notify';
import { thinkingRequestParams } from '$lib/models/thinking';
import { DONE_ASK, STILL_ASK, nextLook, rhythm, type Ambition, type Ask, type Under } from './ambitions';
import { AmbitionError, changeAmbition, getAmbition, logAmbition, silenceOf, type Entry } from './ambitions.server';
import { flowCards, flowsFor, type FlowCard } from './flows.server';
import { isHeld } from './hold.server';
import { MEASURE_SERIES, readMeasure, seriesList, type Reading } from './measure.server';
import { forOutside, type His } from './outside';
import { his } from './outside.server';
import { offerPlan } from './plans.server';
import { researchFor, startResearch } from './research.server';
import { withRun, type Made } from './runs.server';
import {
  FRAME_SYSTEM, OUTSIDE_SYSTEM, PLAN_READS, SETTLE_SYSTEM, SIDES, applyVerdict, budgetGiven, framePrompt, insideSystem, outsidePrompt, planTools, readSettle, saidByHim, settlePrompt, sideAt, toolWords,
  type Applied, type Side, type Verdict,
} from './settle';
import type { PlanView } from './types';

// ── What a look costs ───────────────────────────────────────────────────────

/** One activity tag for every call: `daydream-*` is what counts against the cap. */
const TAG = 'daydream-ambition';
/** Weighed tokens (new input 1, cached a tenth, output 6). Past these a part stops reading and answers. About 100,000 in all. */
const INSIDE_MOST = 45_000;
const OUTSIDE_MOST = 80_000;
/** Each search is a model call of its own, which the figures above do not see. */
const SEARCHES_MOST = 5;
const INSIDE_CALLS = 12;
const CLAIM_MS = 4 * 3_600_000;
const AGAIN_MS = 2 * 60_000;

export interface LookResult {
  /** False when it did not look at all; `said` is then why. */
  looked: boolean;
  said: string;
  /** Weighed tokens it cost. */
  weighed: number;
}

const not = (said: string): LookResult => ({ looked: false, said, weighed: 0 });

/** The same client, adding up what each call says it used. The tool loop does not report what was cached. */
function counted(client: OpenAI, spent: Tokens): OpenAI {
  const create = async (...args: unknown[]) => {
    const completions = client.chat.completions;
    const res = (await (completions.create as (...a: unknown[]) => unknown).apply(completions, args)) as OpenAI.Chat.ChatCompletion;
    spent.input += res.usage?.prompt_tokens ?? 0;
    spent.cached += res.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    spent.output += res.usage?.completion_tokens ?? 0;
    return res;
  };
  return { chat: { completions: { create } } } as unknown as OpenAI;
}

/** Take it for this look, so the clock and a press cannot both. A look that fails is tried again later. */
async function claim(id: string, now: Date, trigger: 'clock' | 'him'): Promise<Date | null> {
  // An answer given while one runs makes the next due at once, so the clock asks this too.
  const [running] = await db
    .select({ id: jkaiRun.id })
    .from(jkaiRun)
    .where(and(eq(jkaiRun.ambitionId, id), eq(jkaiRun.process, 'thinking'), eq(jkaiRun.state, 'running'), gte(jkaiRun.aliveUntil, now)))
    .limit(1);
  if (running) return null;
  const next = new Date(now.getTime() + CLAIM_MS);
  // Due already means he has said something since the last one, however recent that was.
  const due = or(isNull(jkaiAmbition.nextLookAt), lte(jkaiAmbition.nextLookAt, now));
  const free = trigger === 'him' ? or(isNull(jkaiAmbition.lastLookAt), lte(jkaiAmbition.lastLookAt, new Date(now.getTime() - AGAIN_MS)), due) : due;
  const rows = await db
    .update(jkaiAmbition)
    .set({ lastLookAt: now, nextLookAt: next })
    .where(and(eq(jkaiAmbition.id, id), eq(jkaiAmbition.state, 'active'), free))
    .returning({ id: jkaiAmbition.id });
  return rows.length ? next : null;
}

/** Four things left alone: it rests, and asks once whether he still wants it. */
async function restForSilence(a: Ambition, ignored: number, now: Date): Promise<void> {
  await changeAmbition(a.id, async (fresh) => {
    if (fresh.state !== 'active') return null;
    const asks: Ask[] = [...(fresh.under.asks ?? []).filter((q) => q.id !== STILL_ASK.id), { ...STILL_ASK, state: 'him', at: now.toISOString() }];
    return {
      patch: { state: 'resting', nextLookAt: null, everyHours: rhythm(ignored).everyHours, under: { ...fresh.under, ignored, asks } },
      log: [{ kind: 'state', text: 'Rested: what I told or asked you was left alone for a week or more.' }],
    };
  });
}

// ── The cards ───────────────────────────────────────────────────────────────

type Logged = { at: Date; kind: string; text: string };

export function ambitionCard(a: Pick<Ambition, 'words' | 'under'>, log: readonly Logged[]): string {
  const u = a.under;
  const asks = u.asks ?? [];
  return [
    `His sentence: “${a.words}”`,
    u.wants && `What he is after: ${u.wants}`,
    u.limits && `Limits he has given: ${u.limits}`,
    u.now && `Where it stood: ${u.now}`,
    u.outside && `Question for outside: ${u.outside}`,
    ...asks.filter((q) => q.state === 'known' && q.answer).slice(-6).map((q) => `Asked: ${q.text} Answer: ${q.answer}`),
    ...asks.filter((q) => q.state === 'him').map((q) => `Waiting for him [${q.id}]: ${q.text}`),
    ...(u.noted ?? []).slice(-4).map((n) => `He said in chat: ${n}`),
    ...(log.length ? ['Lately:', ...[...log].reverse().map((r) => `- ${localDay(r.at)} ${r.kind}: ${r.text.slice(0, 200)}`)] : []),
  ]
    .filter(Boolean)
    .join('\n');
}

function measureCard(reading: Reading | null, under: Under): string | null {
  const m = reading?.measure ?? under.measure;
  if (!m) return null;
  return [
    `Measured by: ${m.words}${m.series ? ` (${m.series}, ${m.lower ? 'lower' : 'higher'} is better)` : ''}`,
    m.latest && `Latest ${m.latest.value} on ${m.latest.at}.`,
    m.start && `It was ${m.start.value} on ${m.start.at}.`,
    m.target !== undefined && `Target ${m.target}.`,
    m.by && `By ${m.by}.`,
    reading?.trend,
    m.soonest?.why,
  ]
    .filter(Boolean)
    .join('\n');
}

const openFinding = (under: Under) => (under.asks ?? []).filter((q) => q.state === 'finding').map((q) => `[${q.id}] ${q.text}`).join('\n');

// ── The three calls ─────────────────────────────────────────────────────────

interface Model {
  client: OpenAI;
  model: string;
  spent: Tokens;
  /** Puts it together, which is where the judgement is: the model for real work, asked to think. */
  judge: { client: OpenAI; model: string; deeper: Record<string, unknown> };
}

async function toolPass(m: Model, toolbox: Toolbox, o: { system: string; user: string; rounds: number; most: number; calls: number }): Promise<string> {
  let used = 0;
  const loop = await runToolLoop({
    client: m.client,
    model: m.model,
    messages: [{ role: 'system', content: o.system }, { role: 'user', content: o.user }],
    tools: await toolbox.definitions(),
    maxRounds: o.rounds,
    maxTokens: 1500,
    temperature: 0.5,
    activity: TAG,
    forceFinal: { prompt: 'No more tools. Answer now.', temperature: 0.4 },
    execute: async (call) => (used++ >= o.calls || weigh(m.spent) > o.most ? 'No more looking this time: answer with what you have.' : (await toolbox.call(call.name, call.args)).content),
  });
  return loop.reply;
}

/** His own things. The private toolbox holds no web tool. */
async function inside(m: Model, a: Ambition, o: { now: Date; today: string; side: Side; card: string; measure: string | null }) {
  const toolbox = createToolbox({ set: 'private', now: o.now, day: o.today, subject: DEFAULT_SUBJECT });
  const shown: Card[] = [toolbox.seed('ambition', { id: a.id }, o.card)];
  // Only what code read may be cited: not jkai's own notes.
  const citable = new Set<string>();
  if (o.measure) {
    const card = toolbox.seed('measure', { id: a.id }, o.measure);
    shown.push(card);
    citable.add(card.id);
  }
  const open = openFinding(a.under);
  if (open) shown.push(toolbox.seed('being_found_out', { id: a.id }, open));
  // Every look needs to know how his days are filled, so code reads that: what is coming, then what has been.
  const own = toolbox.cards.size;
  for (const span of [{ from: 'today', to: '+21d' }, { from: '-30d', to: '-1d' }]) {
    const { card } = await toolbox.call('diary', span);
    if (card) shown.push(card);
  }
  const laid = shown.map(renderCard).join('\n\n');
  const text = await toolPass(m, toolbox, { system: insideSystem(o.today, o.side), user: laid, rounds: 4, most: INSIDE_MOST, calls: INSIDE_CALLS });
  [...toolbox.cards.keys()].slice(own).forEach((id) => citable.add(id));
  const cards = new Map([...toolbox.cards].filter(([id]) => citable.has(id)));
  return { text, laid, cards };
}

/** How long an ambition waits between two pieces of research. */
const RESEARCH_GAP_MS = 6 * 86_400_000;
const NOTHING_OUTSIDE = { text: '', pages: [] as string[], kept: false };

/** The web, and nothing of his: all this is given is the question after `forOutside`. */
async function outside(m: Model, a: Ambition, o: { now: Date; today: string; side: Side; names: () => Promise<His | null> }) {
  const wanted = a.under.outside;
  // Research asked for by an earlier look that has come back since the web was last read: a longer read than any look has.
  const reports = await researchFor(a.id).catch((err) => {
    console.error('[brain] the research not read:', errMsg(err));
    return [];
  });
  const back = reports.filter((r) => r.found && (!a.under.webAt || r.at > a.under.webAt)).slice(0, 2);
  if (back.length) {
    const pages = back.map((r) => `${r.title}\n${r.found}\n${r.href}`);
    return { text: pages.join('\n\n'), pages, kept: false };
  }
  // The first time a question goes out it is for how the thing is done, whatever side this look is on.
  const first = !a.under.webAt;
  if (!wanted || !(o.side.web || first)) return NOTHING_OUTSIDE;
  const names = await o.names();
  if (!names) return { ...NOTHING_OUTSIDE, kept: true };
  const question = forOutside(wanted, names, { budget: budgetGiven(wanted, a.words, a.under.limits) });
  if (question.length < 15) return NOTHING_OUTSIDE;

  // The long way round as well, once a week at most. It comes back to a later look; this one does its own short pass.
  if (!reports.some((r) => r.state === 'running' || r.state === 'waiting' || o.now.getTime() - Date.parse(r.at) < RESEARCH_GAP_MS)) {
    await startResearch({ ambitionId: a.id, outside: question });
  }

  const toolbox = createToolbox({ set: 'research', now: o.now, day: o.today, subject: DEFAULT_SUBJECT });
  const text = await toolPass(m, toolbox, { system: OUTSIDE_SYSTEM, user: outsidePrompt(question, o.today, first ? SIDES[0] : o.side), rounds: 3, most: OUTSIDE_MOST, calls: SEARCHES_MOST });
  const pages = [...toolbox.cards.values()].map((c) => `${JSON.stringify(c.args)}\n${c.text}`);
  // Nothing read means nothing to go on: an answer from memory is not one, and the question is still to be asked.
  return pages.length ? { text, pages, kept: false } : NOTHING_OUTSIDE;
}

// ── One look ────────────────────────────────────────────────────────────────

const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

function summary(v: Verdict, applied: Applied, plan: PlanView | null, before: Under): string {
  const parts = [
    v.findings.length && `Found ${things(v.findings.length)}`,
    applied.asked && 'Asked you one thing',
    v.closed.length && `Answered ${v.closed.length === 1 ? 'one' : v.closed.length} of its own questions`,
    v.measure && !before.measure && 'Settled how it will be known',
    // One that only reads and thinks, or keeps to what he lets it do, begins without a press.
    plan && (plan.state === 'offered' ? 'Offered a plan' : 'Began a plan'),
  ].filter(Boolean);
  if (!parts.length && applied.changed) return 'Brought where it stands up to date';
  return parts.length ? parts.join('. ') : 'Nothing new';
}

/**
 * Before the first look: what to ask the web, and how it will be known, from what
 * he has said and nothing else. Without it the first look would have no question
 * to take out and no figure to read, and would come back asking him for both.
 */
async function frame(m: Model, a: Ambition, o: { today: string; now: Date; names: () => Promise<His | null> }): Promise<Pick<Verdict, 'outside' | 'measure' | 'refused'>> {
  const res = await withActivity(TAG, () =>
    m.client.chat.completions.create({
      model: m.model,
      max_tokens: 800,
      temperature: 0.3,
      messages: [
        { role: 'system', content: FRAME_SYSTEM },
        { role: 'user', content: framePrompt({ today: o.today, said: saidByHim(a.words, a.under), series: seriesList() }) },
      ],
    }),
  );
  const raw = parseReply(res.choices?.[0]?.message?.content ?? '') as { outside?: unknown; measure?: unknown } | null;
  if (!raw) return { refused: [] };
  const v = readSettle(
    { outside: raw.outside, measure: raw.measure },
    { words: a.words, under: a.under, his: raw.outside ? await o.names() : null, series: MEASURE_SERIES, cards: new Map(), pages: [], told: [], tools: new Set() },
  );
  return { outside: v.outside, measure: v.measure, refused: v.refused };
}

async function think(before: Ambition, o: { now: Date; model: Model; ignored: number; claimed: Date; step: (s: { detail: string; stepNo: number }) => Promise<void> }) {
  const { now, model: m } = o;
  const today = localDay(now);
  await o.step({ detail: 'Reading your own record', stepNo: 1 });

  // Read once, and only if something is to go out or a question for outside comes back.
  let read: Promise<His | null> | null = null;
  const names = () =>
    (read ??= his().catch((err) => {
      console.error('[brain] the names not read, so nothing goes outside:', errMsg(err));
      return null;
    }));
  const framed = before.under.outside ? null : await frame(m, before, { today, now, names });
  const a: Ambition = framed ? { ...before, under: { ...before.under, outside: framed.outside, measure: before.under.measure ?? framed.measure } } : before;

  const [rows, looks, told, reading] = await Promise.all([
    db.select().from(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, a.id)).orderBy(desc(jkaiAmbitionLog.at), desc(jkaiAmbitionLog.id)).limit(8),
    db.$count(jkaiAmbitionLog, and(eq(jkaiAmbitionLog.ambitionId, a.id), eq(jkaiAmbitionLog.kind, 'look'))),
    db.select({ text: jkaiAmbitionLog.text }).from(jkaiAmbitionLog).where(and(eq(jkaiAmbitionLog.ambitionId, a.id), eq(jkaiAmbitionLog.kind, 'found'))).orderBy(desc(jkaiAmbitionLog.at)).limit(30),
    readMeasure(a.under.measure, a.createdAt, now).catch((err) => {
      console.error('[brain] the measure not read:', errMsg(err));
      return null;
    }),
  ]);
  const side = sideAt(looks);
  const card = ambitionCard(a, rows);
  const mine = await inside(m, a, { now, today, side, card, measure: measureCard(reading, a.under) });
  await o.step({ detail: 'Looking outside', stepNo: 2 });
  const out = await outside(m, a, { now, today, side, names });

  await o.step({ detail: 'Putting it together', stepNo: 3 });
  const calendar = await actCalendar();
  const flows = await flowsFor(a.id);
  const working: FlowCard[] = await flowCards(flows).catch((err) => {
    console.error('[brain] what its workflows found was not read:', errMsg(err));
    return [];
  });
  const tools = planTools({ chat: !!a.conversationId, calendar, flows: flows.length });
  const res = await withActivity(TAG, () =>
    m.judge.client.chat.completions.create({
      model: m.judge.model,
      max_tokens: 6000,
      temperature: 0.3,
      ...m.judge.deeper,
      messages: [
        { role: 'system', content: SETTLE_SYSTEM },
        { role: 'user', content: settlePrompt({ today, card: mine.laid, inside: mine.text, outside: out.text, working: working.map((w) => `[${w.id}] ${w.text}`).join('\n\n'), series: seriesList(), tools: toolWords(tools), reads: toolWords(PLAN_READS), needsMeasure: !a.under.measure }) },
      ],
    }),
  );
  const raw = parseReply(res.choices?.[0]?.message?.content ?? '') as { outside?: unknown; plan?: unknown } | null;
  const verdict = readSettle(raw, {
    words: a.words,
    under: a.under,
    // A question for the web is checked against the names: the look's own, or one in its plan.
    his: raw?.outside || /"(?:research|monitor_create|workflow_generate)"/.test(JSON.stringify(raw?.plan ?? '')) ? await names() : null,
    series: MEASURE_SERIES,
    cards: new Map<string, { tool: string; text: string; href?: string }>([...mine.cards, ...working.map((w) => [w.id, { tool: 'workflow_history', text: w.text, href: w.href }] as const)]),
    pages: [...out.pages, ...working.map((w) => w.text)],
    flows: new Set(flows.map((f) => f.id)),
    told: told.map((t) => t.text),
    tools: new Set(Object.keys(tools)),
    calendar,
  });
  if (framed) {
    verdict.outside ??= framed.outside;
    verdict.measure ??= framed.measure;
    verdict.refused.push(...framed.refused.map((r) => `at the start, ${r}`));
  }
  // A measure just settled gets its figures straight away.
  const measured = reading ?? (verdict.measure ? await readMeasure(verdict.measure, a.createdAt, now).catch(() => null) : null);
  return { verdict, reading: measured, web: !!out.text, kept: out.kept };
}

/** Write what a look came to onto the row as it is now. Null when he changed his words while it ran. */
async function keep(a: Ambition, o: { now: Date; verdict: Verdict; reading: Reading | null; web: boolean; ignored: number; claimed: Date }): Promise<Applied | null> {
  const { now, verdict, reading, ignored } = o;
  let applied: Applied | null = null;
  await changeAmbition(a.id, async (fresh) => {
    if (fresh.words !== a.words) {
      return { patch: { nextLookAt: now }, log: [{ kind: 'look', text: 'You changed the words while I was looking, so I set that look aside.' }] };
    }
    applied = applyVerdict(fresh.under, verdict, now, () => crypto.randomUUID().slice(0, 8));
    const under = applied.under;
    const log: Entry[] = [];
    const m = reading?.measure;
    if (m && under.measure?.series === m.series) {
      if (m.latest && m.latest.at !== under.measure!.latest?.at) log.push({ kind: 'measure', text: `${m.words}: ${m.latest.value} on ${m.latest.at}. ${reading!.trend}` });
      under.measure = m;
      // Reaching it once ends nothing: it asks him, once.
      if (reading!.reached && fresh.state === 'active' && !under.asks?.some((q) => q.id === DONE_ASK.id)) {
        applied.asked = { ...DONE_ASK, state: 'him', at: now.toISOString() };
        under.asks = [...(under.asks ?? []), applied.asked];
        applied.changed = true;
      }
    }
    under.ignored = ignored;
    // Unless he has set another question since.
    if (o.web && fresh.under.outside === a.under.outside) under.webAt = now.toISOString();
    log.push(...verdict.findings.map((f): Entry => ({ kind: 'found', text: f.text, ref: f.href ? { href: f.href } : { card: f.card } })));
    // He answered, or changed it, while this ran: what that set stands.
    const hisNext = fresh.nextLookAt && fresh.nextLookAt < o.claimed ? fresh.nextLookAt : null;
    return {
      patch: {
        under,
        everyHours: rhythm(ignored).everyHours,
        nextLookAt: fresh.state !== 'active' ? null : (hisNext ?? nextLook(now, { asked: verdict.nextHours, ignored })),
      },
      log,
    };
  });
  return applied;
}

/**
 * What the web said runs out before Sunday's round-up is told now: a price or an
 * offer read by a look has no other way to reach him in time. The push says only
 * that there is one. Once a day for each ambition.
 */
async function warn(id: string, findings: Verdict['findings'], now: Date): Promise<void> {
  const today = localDay(now);
  if (!findings.some((f) => f.href && runsOutFirst(f.text, today, roundUpDay(now)))) return;
  await notifyOwner({
    category: 'daydream',
    title: 'Something runs out before Sunday',
    body: 'It is for one of your ambitions. Open it to see what, and by when.',
    url: `/jkai/ambitions/${encodeURIComponent(id)}`,
    dedupeKey: `ambition-date:${id}:${today}`,
    channels: DAYDREAM_CHANNELS,
  });
}

/** Its plan, put to him through the same door as any other. Null when it was not. */
async function offer(a: Ambition, plan: NonNullable<Verdict['plan']>, look: string): Promise<PlanView | null> {
  try {
    const [open] = await db
      .select({ id: jkaiPlan.id })
      .from(jkaiPlan)
      .where(and(eq(jkaiPlan.ambitionId, a.id), inArray(jkaiPlan.state, ['offered', 'running', 'waiting'])))
      .limit(1);
    // One at a time: the last one is still his to answer. And none for one he has rested or ended since.
    if (open || (await getAmbition(a.id))?.state !== 'active') return null;
    return await offerPlan({ ...plan, ambitionId: a.id, origin: { look, ...(a.conversationId ? { thread: a.conversationId } : {}) } });
  } catch (err) {
    console.error('[brain] the plan not offered:', errMsg(err));
    return null;
  }
}

export async function lookAt(
  ambition: Pick<Ambition, 'id'>,
  now: Date,
  o: { trigger?: 'clock' | 'him'; onStart?: () => void } = {},
): Promise<LookResult> {
  const trigger = o.trigger ?? 'clock';
  const before = await getAmbition(ambition.id);
  if (!before) return not('That ambition is not there.');
  if (before.state !== 'active') return not('Wake it first.');
  if (await isHeld()) return not('Everything is on hold.');
  const [picked, work] = await Promise.all([resolveDaydreamModel(), resolveChatWorkModel()]);
  const verdict = await quotaGuard({ action: TAG, isCodexModel: [picked, work].some((p) => p.provider === 'codex'), now }).check();
  if (!verdict.allowed) return not(`Not just now: ${verdict.reason}`);
  const claimed = await claim(before.id, now, trigger);
  if (!claimed) return not('It is being looked at already.');
  const a = (await getAmbition(before.id))!;

  const { ignored } = await silenceOf(a, now);
  if (rhythm(ignored).rest) {
    await restForSilence(a, ignored, now);
    return not('Rested, because it was being left alone.');
  }

  const spent: Tokens = { input: 0, cached: 0, output: 0 };
  const began = new Date();
  const result = await withRun<LookResult & { made: Made[]; kept?: boolean }>(
    { process: 'jkai:ambitions', title: 'Looking at an ambition', ambitionId: a.id, trigger: trigger === 'him' ? 'him' : 'clock', steps: 3 },
    async ({ id, step }) => {
      o.onStart?.();
      const [{ client, model }, judge] = await Promise.all([getLLMClient(picked), getLLMClient(work)]);
      const m: Model = {
        client: counted(client, spent), model, spent,
        judge: { client: counted(judge.client, spent), model: judge.model, deeper: thinkingRequestParams(work.provider, 'medium', work.modelId) },
      };
      const got = await think(a, { now, model: m, ignored, claimed, step });
      const applied = await keep(a, { now, ...got, ignored, claimed });
      // The ledger has the searches as well.
      const weighed = Math.round(Math.max(weigh(spent), await weighedSince(TAG, began).catch(() => 0)));
      if (!applied) return { looked: true, said: 'Set aside: you changed the words', weighed, made: [] };
      const plan = got.verdict.plan ? await offer(a, got.verdict.plan, id) : null;
      const said = summary(got.verdict, applied, plan, a.under);
      await logAmbition(a.id, 'look', said);
      await warn(a.id, got.verdict.findings, now);
      if (got.verdict.refused.length) console.warn(`[brain] a look had fields refused: ${got.verdict.refused.join('; ')}`);
      const made: Made[] = [
        ...got.verdict.findings.map((f, i) => ({ kind: 'finding', id: String(i + 1), title: 'Something found', href: f.href ?? null })),
        ...(applied.asked ? [{ kind: 'question', id: applied.asked.id, title: 'A question for you', href: null }] : []),
        ...(plan ? [{ kind: 'proposal', id: plan.id, title: 'A plan', href: null }] : []),
      ];
      return { looked: true, said, weighed, made, kept: got.kept };
    },
    (r) => ({ detail: `${r.said}.${r.kept ? ' I did not search the web this time, because I could not check what must stay private.' : ''}`, made: r.made }),
  );
  // Whatever he said while it ran has made the next one due.
  const after = await getAmbition(a.id);
  if (after) await lookAtSaid(after, after.words === a.words);
  return result;
}

/** Start a look and come back at once: a look takes minutes. A refusal before it starts is thrown. */
export async function startLook(ambition: Pick<Ambition, 'id'>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let started = false;
    lookAt(ambition, new Date(), {
      trigger: 'him',
      onStart: () => {
        started = true;
        resolve();
      },
    }).then(
      (r) => (r.looked || started ? resolve() : reject(new AmbitionError(r.said, 409))),
      (err) => {
        console.error('[brain] a look failed:', errMsg(err));
        if (started) resolve();
        else reject(err);
      },
    );
  });
}

/**
 * What he has only just said is looked at now, not in jkai's next spare moment. An
 * answer is looked at once nothing else is being asked of him, so three answers in a
 * row are one look. If the look is refused, it waits its turn.
 */
export async function lookAtSaid(a: Pick<Ambition, 'id' | 'state' | 'nextLookAt' | 'under'>, answered = false): Promise<void> {
  if (a.state !== 'active' || !a.nextLookAt || a.nextLookAt.getTime() > Date.now()) return;
  if (answered && a.under.asks?.some((q) => q.state === 'him')) return;
  await startLook(a).catch((err) => console.warn('[brain] what he said waits its turn:', errMsg(err)));
}
