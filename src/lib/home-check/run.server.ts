// src/lib/home-check/run.server.ts
//
// jkai's hourly look at the home pages. First the diary, because the forecast
// goes by it; then every line the pages say that is new or has changed. Nothing
// is asked twice: a line keeps its answer until its words change, or something
// new has been said to jkai. A batch that fails is asked again next hour, and
// until then the line stands as it was. OWNER ONLY.

import { getLLMClient } from '$lib/llm/client';
import { runToolLoop } from '$lib/llm/tool-loop';
import { setSetting } from '$lib/server/models/settings';
import { resolveHomeCheckModel } from '$lib/server/models/workload-settings';
import { NO_CHECKS, saysOf, type Check, type Checks } from '$lib/home/presence/checked';
import { CHECKS_KEY, freshSetting } from '$lib/home/presence/checked.server';
import { effectsOf, type ReadItem, type Readings } from '$lib/home/presence/diary';
import { READINGS_KEY, loadDiary, saveReadings } from '$lib/home/presence/diary.server';
import { localClock } from '$lib/home/presence/forecast';
import { listMembers } from '$lib/home/presence/members';
import { DEFAULT_SUBJECT, errMsg } from '$lib/home/presence/types';
import { hash } from '$lib/home/presence/checked';
import { againLine, checkPrompt, claimSig, diaryLine, diaryPrompt, diarySig, judged, objectionLine, readingOf, rowsOf, secondPrompt, toRead, type Claim, type Fact, type Person } from './ask';
import { SPEAKS, loadClaims } from './claims.server';
import { loadFacts } from './facts.server';

const DIARY_BATCH = 25;
const CLAIM_BATCH = 50;
/** Calls in one run: enough to read everything once, and look twice at what was objected to. */
const CALLS = 7;
const TIMEOUT_MS = 120_000;
const ALSO_MAX = 60;

export interface HomeCheckRun {
  diary: { entries: number; asked: number; waiting: number; changed: boolean };
  claims: { total: number; asked: number; waiting: number; held: number; doubted: number };
  missing: string[];
  model: string | null;
  error: string | null;
}

/** Everything that has to be asked, before anything is spent on asking. */
export async function gather(now: Date) {
  const members = await listMembers(), wards = new Set(members.flatMap((m) => m.guardianOf ?? []));
  const people: Person[] = members.map((m) => ({ subject: m.subject, name: m.displayName, child: wards.has(m.subject) }));
  const facts = await loadFacts(people.filter((p) => p.subject !== DEFAULT_SUBJECT).map((p) => p.name));
  // What he has said is what an answer turns on. The rest is looked up afresh each time, and moves about.
  const factSig = hash(facts.filter((f) => f.told).map((f) => f.text).sort().join('\n'));
  return { people, facts, factSig, owner: people.find((p) => p.subject === DEFAULT_SUBJECT)?.name ?? 'the owner' };
}
type Known = Awaited<ReturnType<typeof gather>>;

const unread = (items: readonly ReadItem[], readings: Readings, known: Known, today: string) =>
  items.filter((i) => i.reading?.by !== 'john' && i.reading?.by !== 'filter' && toRead(i, readings[i.key], known.factSig, today))
    // What is still to come first, then what the habits are counted over.
    .sort((a, b) => Number(b.on.at(-1)!.to >= today) - Number(a.on.at(-1)!.to >= today) || a.on[0].from.localeCompare(b.on[0].from));

export async function runHomeCheck(now = new Date(), opts: { calls?: number } = {}): Promise<HomeCheckRun> {
  const known = await gather(now), { people, facts, factSig, owner } = known, today = localClock(now).date, household = people.map((p) => p.subject);
  const out: HomeCheckRun = { diary: { entries: 0, asked: 0, waiting: 0, changed: false }, claims: { total: 0, asked: 0, waiting: 0, held: 0, doubted: 0 }, missing: [], model: null, error: null };
  let calls = opts.calls ?? CALLS, llm: Awaited<ReturnType<typeof getLLMClient>> | null = null;
  const ask = async (system: string, user: string) => {
    calls--;
    llm ??= await getLLMClient(await resolveHomeCheckModel());
    out.model = llm.model;
    const loop = await runToolLoop({
      client: llm.client, model: llm.model, maxRounds: 1, temperature: 0, maxTokens: 8000, activity: 'home-check', timeoutMs: TIMEOUT_MS,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      execute: async () => 'No tools here. Reply with the JSON array.',
    });
    return rowsOf(loop.reply ?? '');
  };

  // ── The diary
  const before = await loadDiary(now), was = JSON.stringify(effectsOf(before));
  let readings = (await freshSetting<Readings>(READINGS_KEY)) ?? {};
  const todo = unread(before, readings, known, today), fresh: Readings = {};
  out.diary.entries = before.length;
  for (let i = 0; i < todo.length && calls > 0 && !out.error; i += DIARY_BATCH) {
    const batch = todo.slice(i, i + DIARY_BATCH), near = before.filter((x) => !batch.includes(x) && x.on.some((o) => batch.some((b) => b.on.some((p) => p.from <= o.to && p.to >= o.from)))).slice(0, ALSO_MAX);
    try {
      const rows = await ask(diaryPrompt(people, owner, facts, near.map(diaryLine), today), batch.map((x, n) => `${n + 1}. ${againLine(x, readings[x.key])}`).join('\n'));
      for (const r of rows) {
        const item = batch[Number(r.n) - 1], reading = item && readingOf(r, facts, household);
        if (item && reading) { fresh[item.key] = { ...reading, sig: diarySig(item, factSig), at: now.toISOString() }; out.diary.asked++; }
      }
    } catch (err) { out.error = `diary: ${errMsg(err)}`; }
  }
  if (Object.keys(fresh).length) {
    // He may have ruled on one while jkai was reading: his stands. One long gone from the diary is dropped.
    const latest = (await freshSetting<Readings>(READINGS_KEY)) ?? {}, here = new Set(before.map((i) => i.key));
    readings = Object.fromEntries(Object.entries({ ...latest, ...fresh }).map(([k, r]) => [k, latest[k]?.by === 'john' ? latest[k] : r] as const).filter(([k, r]) => here.has(k) || r.by === 'john'));
    await saveReadings(readings);
    out.diary.changed = JSON.stringify(effectsOf(await loadDiary(now))) !== was;
    if (out.diary.changed) await import('$lib/home/presence/trip-log.server').then((m) => m.rebuildAhead(now)).catch((err: unknown) => { out.error ??= `week ahead: ${errMsg(err)}`; });
  }
  const diary = await loadDiary(now);
  out.diary.waiting = unread(diary, readings, known, today).length;

  // ── What the pages say
  const names = Object.fromEntries(people.map((p) => [p.subject, p.name])), children = new Set(people.filter((p) => p.child).map((p) => p.subject));
  const { claims, missing } = await loadClaims(now, names, children);
  out.missing = missing.map((m) => `${m.prefix}: ${m.error}`);
  const kept = (await freshSetting<Checks>(CHECKS_KEY)) ?? NO_CHECKS, answers = await judge(claims, kept, { facts, factSig, more: () => calls > 0 && !out.error, ask: (system, user) => ask(system, user), onError: (err) => { out.error = `pages: ${errMsg(err)}`; }, system: checkPrompt(people, owner, facts, today, diaryWords(diary, today, names)), second: secondPrompt(people, owner, facts, today), now });
  out.claims.asked = answers.size;
  // Read again before writing: he may have ruled on one meanwhile.
  const latest = (await freshSetting<Checks>(CHECKS_KEY)) ?? NO_CHECKS, items = settle(claims, latest, answers, missing.map((m) => m.prefix));
  const waiting = claims.filter((c) => needs(c, items[c.id], factSig)).length;
  await setSetting(CHECKS_KEY, { at: now.toISOString(), waiting, error: out.error, down: [...new Set(missing.flatMap((m) => SPEAKS[m.prefix] ?? []))], items } satisfies Checks);
  const all = Object.values(items);
  Object.assign(out.claims, { total: claims.length, waiting, held: all.filter((c) => c.held).length, doubted: all.filter((c) => c.verdict !== 'ok' && !c.held).length });
  return out;
}

/** What is coming in the diary, for setting a page's words against. */
function diaryWords(items: readonly ReadItem[], today: string, names: Record<string, string>): string[] {
  const until = new Date(Date.parse(`${today}T12:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  return items.filter((i) => i.reading?.sure && i.reading.effect !== 'ignore' && i.on.some((o) => o.to >= today && o.from <= until)).slice(0, 40)
    .map((i) => `${i.reading!.effect}${i.reading!.who.length ? ` (${i.reading!.who.map((w) => names[w] ?? w).join(', ')})` : ''}: ${diaryLine({ ...i, on: i.on.filter((o) => o.to >= today) })}`);
}

/** Whether a line has to be put to jkai. His own word stands while the line says the same. */
export function needs(c: Claim, was: Check | undefined, factSig: string): boolean {
  if (!was) return true;
  if (was.by === 'john' && was.says === saysOf(c.text)) return false;
  return was.sig !== claimSig(c, factSig);
}

interface JudgeWith {
  facts: readonly Fact[]; factSig: string; now: Date; system: string; second: string;
  more(): boolean; ask(system: string, user: string): Promise<Array<Record<string, unknown>>>; onError(err: unknown): void;
}
/** The lines that need it, a batch at a time, each batch with the whole list to compare against. */
export async function judge(claims: readonly Claim[], kept: Checks, w: JudgeWith): Promise<Map<string, Check>> {
  const out = new Map<string, Check>(), todo = claims.flatMap((c, i) => (needs(c, kept.items[c.id], w.factSig) ? [i] : []));
  const list = claims.map((c, i) => `C${i + 1}. ${c.text}`).join('\n');
  for (let i = 0; i < todo.length && w.more(); i += CLAIM_BATCH) {
    const batch = todo.slice(i, i + CLAIM_BATCH);
    try {
      const rows = await w.ask(w.system, `${list}\n\nAnswer for these numbers only: ${batch.map((n) => n + 1).join(', ')}.`);
      for (const n of batch) {
        const claim = claims[n], j = judged(rows.find((r) => Number(typeof r.n === 'string' ? r.n.replace(/^C/i, '') : r.n) === n + 1), claim, w.facts, claims);
        out.set(claim.id, { id: claim.id, screens: claim.screens, text: claim.text, ...j, by: 'jkai', sig: claimSig(claim, w.factSig), says: saysOf(claim.text), at: w.now.toISOString() });
      }
    } catch (err) { w.onError(err); break; }
  }
  // An objection has to stand up by itself. One that was not looked at again is asked about next hour, not shown.
  const objected = [...out.values()].filter((c) => c.verdict !== 'ok');
  if (objected.length) {
    let rows: Array<Record<string, unknown>> = [];
    if (w.more()) try { rows = await w.ask(w.second, objected.map((c, i) => objectionLine(c, i + 1)).join('\n')); } catch (err) { w.onError(err); }
    for (const [i, c] of objected.entries()) {
      const stands = rows.find((r) => Number(r.n) === i + 1)?.stands;
      if (typeof stands !== 'boolean') out.delete(c.id);
      else if (!stands) Object.assign(c, { verdict: 'ok', why: '', because: null, held: false });
    }
  }
  // Two lines each wrong because of the other: one of them is right, and it is not for jkai to say which.
  const held = [...out.values()].filter((c) => c.held), each = held.filter((c) => held.some((o) => o.id !== c.id && o.because === c.text.slice(0, 240) && c.because === o.text.slice(0, 240)));
  for (const c of each) c.held = false;
  return out;
}

/** The checks to keep: today's lines, with the newest word on each, and what was known of a source that is down. */
export function settle(claims: readonly Claim[], was: Checks, answers: ReadonlyMap<string, Check>, down: readonly string[]): Checks['items'] {
  const out: Checks['items'] = {};
  for (const [id, c] of Object.entries(was.items)) if (down.some((p) => id.startsWith(`${p}:`))) out[id] = c;
  for (const c of claims) {
    const before = was.items[c.id], mine = before?.by === 'john' && before.says === saysOf(c.text) ? before : (answers.get(c.id) ?? before);
    if (mine) out[c.id] = { ...mine, screens: c.screens, ...(mine === before ? { text: c.text } : {}) };
  }
  return out;
}

