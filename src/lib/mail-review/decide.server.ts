// src/lib/mail-review/decide.server.ts
//
// His side: count, start, pause, and a yes or no to each finding. A yes is the
// only way anything from a review reaches jkai's memory, and it is written as
// something he STATED, because he read the sentence and agreed to it.

import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '$lib/db';
import { jkaiMemories } from '$lib/db/schema';
import { forgetMemory, writeMemory } from '$lib/jkai/memory/service.server';
import { reviewMail } from './gmail.server';
import { modelChoices } from './model.server';
import { doneSoFar, endSearch, line, newRun, newSearch, type Finding } from './review';
import { clearReview, loadFindings, startRun, updateFinding, updateRun } from './store.server';

/** Accepted in one request. The page asks again until none are left. */
export const ACCEPT_AT_ONCE = 20;
export const CAP_MAX_USD = 100;

/** Something he can put right, in words for the page. */
export class ReviewError extends Error {}

export async function beginCount(): Promise<void> {
  const accounts = await reviewMail.accounts();
  if (!accounts.length) throw new ReviewError('No Gmail account is connected. Connect one at Connections first.');
  if (!(await startRun(newRun(crypto.randomUUID(), accounts, new Date())))) throw new ReviewError('A review is already going.');
}

async function usable(choice: string): Promise<void> {
  const m = (await modelChoices()).find((x) => x.id === choice);
  if (!m) throw new ReviewError('Pick a model from the list.');
  if (m.off) throw new ReviewError(`${m.name} cannot be used yet: ${m.off}.`);
}

/** Another model from the next batch on. What has been read stays read. */
export async function changeModel(id: string, choice: string): Promise<void> {
  await usable(choice);
  const run = await updateRun(id, (r) => {
    if (r.phase !== 'reading' && r.phase !== 'finding' && r.phase !== 'ready') return false;
    r.choice = choice;
    r.waiting = null;
    r.failures = 0;
  });
  if (run?.choice !== choice) throw new ReviewError('That review has moved on. Reload the page.');
}

export async function startReading(id: string, capUsd: number, choice: string): Promise<void> {
  if (!Number.isFinite(capUsd) || capUsd < 1 || capUsd > CAP_MAX_USD) throw new ReviewError(`The most it may spend must be between $1 and $${CAP_MAX_USD}.`);
  await usable(choice);
  const run = await updateRun(id, (r) => {
    if (r.phase !== 'counted') return false;
    r.choice = choice;
    r.phase = 'reading';
    r.capUsd = capUsd;
  });
  if (run?.phase !== 'reading') throw new ReviewError('That review has moved on. Reload the page.');
}

export async function setPaused(id: string, paused: boolean, capUsd?: number): Promise<void> {
  if (capUsd !== undefined && (!Number.isFinite(capUsd) || capUsd < 1 || capUsd > CAP_MAX_USD)) throw new ReviewError(`The most it may spend must be between $1 and $${CAP_MAX_USD}.`);
  const run = await updateRun(id, (r) => {
    r.paused = paused;
    r.stopped = null;
    if (!paused) {
      r.failures = 0;
      r.pace = [];
    }
    if (capUsd !== undefined) r.capUsd = capUsd;
  });
  if (!run) throw new ReviewError('That review is gone. Reload the page.');
}

/** Read no more for now, and write findings from what has been read. The place is kept for `keepReading`. */
export async function finishEarly(id: string): Promise<void> {
  const run = await updateRun(id, (r) => {
    if (r.phase !== 'reading' && !(r.phase === 'finding' && r.interim)) return false;
    r.phase = 'finding';
    r.interim = false;
    r.find = { theme: 0, part: 0 };
    r.paused = false;
    r.stopped = null;
  });
  if (run?.phase !== 'finding') throw new ReviewError('That review has moved on. Reload the page.');
}

/** On from where he stopped it. The notes, the findings and his answers all stay. */
export async function keepReading(id: string, capUsd: number, choice: string): Promise<void> {
  if (!Number.isFinite(capUsd) || capUsd < 1 || capUsd > CAP_MAX_USD) throw new ReviewError(`The most it may spend must be between $1 and $${CAP_MAX_USD}.`);
  await usable(choice);
  const run = await updateRun(id, (r) => {
    if (r.readAll || (r.phase !== 'ready' && r.phase !== 'finding')) return false;
    // Stopped before it had written it all up: do that first, then read on.
    if (r.phase === 'finding') r.interim = true;
    else {
      r.phase = 'reading';
      r.wroteAt = doneSoFar(r);
    }
    r.choice = choice;
    r.capUsd = capUsd;
    r.paused = false;
    r.stopped = null;
    r.waiting = null;
    r.failures = 0;
    r.pace = [];
  });
  if (!run || run.readAll || (run.phase !== 'reading' && !run.interim)) throw new ReviewError('There is no older email left to read in that review.');
}

/** Look through email older than the review for one thing. Done next, whatever else is going. */
export async function startSearch(id: string, asked: string, choice?: string, capUsd?: number): Promise<void> {
  const words = line(asked, 200);
  if (words.length < 3) throw new ReviewError('Say what to look for, in a few words.');
  if (capUsd !== undefined && (!Number.isFinite(capUsd) || capUsd < 1 || capUsd > CAP_MAX_USD)) throw new ReviewError(`The most it may spend must be between $1 and $${CAP_MAX_USD}.`);
  if (choice) await usable(choice);
  const search = newSearch(crypto.randomUUID(), words);
  const run = await updateRun(id, (r) => {
    if (r.search || !['reading', 'finding', 'ready'].includes(r.phase)) return false;
    r.search = search;
    r.waiting = null;
    if (choice) r.choice = choice;
    if (capUsd !== undefined) r.capUsd = capUsd;
  });
  if (run?.search?.id !== search.id) throw new ReviewError(run?.search ? 'One search is already going. Wait for it, or stop it.' : 'Start the review first.');
}

/** What it noted so far stays. */
export async function stopSearch(id: string): Promise<void> {
  await updateRun(id, (r) => {
    if (!r.search) return false;
    endSearch(r, new Date(), 'You stopped it.');
  });
}

async function finding(id: string): Promise<Finding> {
  const f = (await loadFindings()).find((x) => x.id === id);
  if (!f) throw new ReviewError('That finding is gone. Reload the page.');
  return f;
}

async function accept(f: Finding, words: string, replace: boolean): Promise<void> {
  if (f.state === 'yes') return;
  const old = replace && f.clash
    ? (await db.select().from(jkaiMemories).where(and(eq(jkaiMemories.id, f.clash.id), isNull(jkaiMemories.supersededBy))).limit(1))[0]
    : undefined;
  const row = await writeMemory({
    // One that takes another's place has to be filed where the other was.
    category: old?.category ?? f.category,
    content: words,
    confidence: 'high',
    replacesId: old?.id ?? null,
    provenance: { origin: 'user', assertion: 'stated', sourceId: `mail-review:${f.id}`, ...(f.about === 'me' ? {} : { subject: f.about }) },
  });
  await updateFinding(f.id, (x) => { x.state = 'yes'; x.statement = words; x.memoryId = row.id; x.replaced = !!old; });
}

/** Yes to one, in his words if he changed them. */
export async function sayYes(id: string, statement: string | undefined, replace: boolean): Promise<void> {
  const f = await finding(id);
  const words = statement === undefined ? f.statement : line(statement, 300);
  if (!words) throw new ReviewError('Write a sentence first, with no links in it.');
  await accept(f, words, replace);
}

export async function sayNo(id: string): Promise<void> {
  const f = await finding(id);
  if (f.state === 'yes') throw new ReviewError('jkai already remembers that. Undo it first.');
  await updateFinding(id, (x) => { x.state = 'no'; });
}

/**
 * Yes to the ones put to him as ordinary. Only those that were on the page he
 * pressed from, in the words it showed (`seen`), and never one that needs his view or care, whatever was
 * sent. Returns how many are left to do.
 */
export async function acceptSuggested(seen: { id: string; statement: string }[]): Promise<number> {
  const wanted = new Map(seen.map((s) => [s.id, s.statement]));
  const due = (await loadFindings()).filter((f) => wanted.get(f.id) === f.statement && f.tier === 'suggest' && f.state === 'waiting');
  for (const f of due.slice(0, ACCEPT_AT_ONCE)) await accept(f, f.statement, false);
  return Math.max(0, due.length - ACCEPT_AT_ONCE);
}

/** Back to waiting. jkai forgets it. */
export async function undo(id: string): Promise<void> {
  const f = await finding(id);
  // Forgetting takes the whole line of replacements with it, so the older memory would go too.
  if (f.replaced) throw new ReviewError('This one took the place of an older memory, so it cannot be undone here. Change it on the Memory page.');
  if (f.state === 'yes' && f.memoryId) {
    const [live] = await db.select({ id: jkaiMemories.id }).from(jkaiMemories).where(and(eq(jkaiMemories.id, f.memoryId), isNull(jkaiMemories.supersededBy))).limit(1);
    if (live) await forgetMemory(live.id);
  }
  await updateFinding(id, (x) => { x.state = 'waiting'; x.memoryId = null; });
}

/** Undo every yes, except those that replaced something. Returns how many are left to do. */
export async function undoAll(): Promise<number> {
  const due = (await loadFindings()).filter((f) => f.state === 'yes' && !f.replaced);
  for (const f of due.slice(0, ACCEPT_AT_ONCE)) await undo(f.id);
  return Math.max(0, due.length - ACCEPT_AT_ONCE);
}

/** Delete the review: the notes from his email, the findings and the counts. What he accepted stays. */
export async function removeReview(): Promise<void> {
  await clearReview();
}

/** Which of these memories jkai still holds: he may have forgotten one on the Memory page. */
export async function stillHeld(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ id: jkaiMemories.id }).from(jkaiMemories).where(and(inArray(jkaiMemories.id, ids), isNull(jkaiMemories.supersededBy)));
  return new Set(rows.map((r) => r.id));
}
