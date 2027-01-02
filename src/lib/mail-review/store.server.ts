// src/lib/mail-review/store.server.ts
//
// What a review keeps, in `app_settings`. Not the datastore: it writes a copy of
// every record to an audit log and jkai's own tools can query it, and a finding
// he says no to has to be gone, and is not jkai's to read before he says yes.
//
// Read and written past the settings cache: the page (web) and the job (worker)
// are two processes, and a thirty second old `paused` would be wrong.

import { eq, like, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { mergeFindings, type Finding, type Now, type Run, type Search, type Signal, type Written } from './review';

const PREFIX = 'mail-review.';
export const RUN_KEY = `${PREFIX}run`;
const FINDINGS_KEY = `${PREFIX}findings`;
const BRANDS_KEY = `${PREFIX}brands`;
const WRITTEN_KEY = `${PREFIX}written`;
const NOW_KEY = `${PREFIX}now`;
/** One row a year, so a batch rewrites a year and not a decade. */
const signalsKey = (year: string) => `${PREFIX}signals.${year}`;

/** Marketing by sender: its name and how many. */
export type Brands = Record<string, { name: string; n: number }>;

async function read<T>(key: string, tx: DbExecutor = db): Promise<T | null> {
  const [row] = await tx.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return (row?.value ?? null) as T | null;
}

async function write(key: string, value: unknown, tx: DbExecutor): Promise<void> {
  await tx.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** One writer at a time, across both processes. */
async function locked<T>(work: (tx: DbExecutor) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mail-review'))`);
    return work(tx);
  });
}

export const loadRun = () => read<Run>(RUN_KEY);
export const loadFindings = async () => (await read<Finding[]>(FINDINGS_KEY)) ?? [];
export const loadWritten = async () => (await read<Written>(WRITTEN_KEY)) ?? {};
export const loadNow = () => read<Now>(NOW_KEY);
export const loadBrands = async () => (await read<Brands>(BRANDS_KEY)) ?? {};

export async function loadSignals(): Promise<Signal[]> {
  const rows = await db.select({ value: appSettings.value }).from(appSettings).where(like(appSettings.key, `${PREFIX}signals.%`));
  return rows.flatMap((r) => Object.values((r.value ?? {}) as Record<string, Signal>));
}

/** Change the run. `change` returns false to leave it as it is. Null when there is no run, or a different one. */
export async function updateRun(id: string, change: (run: Run) => void | false): Promise<Run | null> {
  return locked(async (tx) => {
    const run = await read<Run>(RUN_KEY, tx);
    if (!run || run.id !== id) return null;
    if (change(run) === false) return run;
    run.updatedAt = new Date().toISOString();
    await write(RUN_KEY, run, tx);
    return run;
  });
}

async function addSignals(signals: Signal[], tx: DbExecutor): Promise<void> {
  const years = new Map<string, Signal[]>();
  for (const s of signals) years.set(s.day.slice(0, 4), [...(years.get(s.day.slice(0, 4)) ?? []), s]);
  for (const [year, list] of years) {
    const held = (await read<Record<string, Signal>>(signalsKey(year), tx)) ?? {};
    for (const s of list) held[`${s.id}.${s.n}`] = s;
    await write(signalsKey(year), held, tx);
  }
}

/**
 * A step of a search: its notes or findings, and its place, together. Not kept
 * if the search was stopped or has moved on.
 */
export async function keepSearch(id: string, from: Pick<Search, 'id' | 'done' | 'part'>, got: { signals?: Signal[]; findings?: Finding[] }, change: (run: Run, search: Search) => void): Promise<Run | null> {
  return locked(async (tx) => {
    const run = await read<Run>(RUN_KEY, tx);
    if (!run || run.id !== id) return null;
    const s = run.search;
    if (!s || s.id !== from.id || s.done !== from.done || s.part !== from.part) return run;
    if (got.signals?.length) await addSignals(got.signals, tx);
    if (got.findings?.length) await write(FINDINGS_KEY, mergeFindings((await read<Finding[]>(FINDINGS_KEY, tx)) ?? [], got.findings), tx);
    change(run, s);
    run.updatedAt = new Date().toISOString();
    await write(RUN_KEY, run, tx);
    return run;
  });
}

/**
 * A batch's work and the place it got to, together or not at all. A crash
 * between the two would count marketing twice or lose signals. `from` is the
 * place the batch started: if the run has moved, the batch is not kept.
 */
export async function keepBatch(
  id: string,
  from: Pick<Run['at'], 'a' | 'lane' | 'month' | 'done'>,
  batch: { signals: Signal[]; brands: { domain: string; name: string }[] },
  change: (run: Run) => void,
): Promise<Run | null> {
  return locked(async (tx) => {
    const run = await read<Run>(RUN_KEY, tx);
    if (!run || run.id !== id || run.phase !== 'reading') return null;
    if (run.at.a !== from.a || run.at.lane !== from.lane || run.at.month !== from.month || run.at.done !== from.done) return run;
    await addSignals(batch.signals, tx);
    if (batch.brands.length) {
      const brands = (await read<Brands>(BRANDS_KEY, tx)) ?? {};
      for (const b of batch.brands) brands[b.domain] = { name: b.name, n: (brands[b.domain]?.n ?? 0) + 1 };
      await write(BRANDS_KEY, brands, tx);
    }
    change(run);
    run.updatedAt = new Date().toISOString();
    await write(RUN_KEY, run, tx);
    return run;
  });
}

/** For the page only. Not kept once the review is gone: it holds words from his email. */
export async function keepNow(id: string, now: Now): Promise<void> {
  await locked(async (tx) => {
    if ((await read<Run>(RUN_KEY, tx))?.id === id) await write(NOW_KEY, now, tx);
  });
}

/** Add findings, note which groups they came from and move the run on, together. One he has already answered keeps his answer. */
export async function keepFindings(id: string, from: Run['find'], found: Finding[], written: Written, change: (run: Run) => void): Promise<Run | null> {
  return locked(async (tx) => {
    const run = await read<Run>(RUN_KEY, tx);
    if (!run || run.id !== id || run.phase !== 'finding') return null;
    if (run.find.theme !== from.theme || run.find.part !== from.part) return run;
    const held = (await read<Finding[]>(FINDINGS_KEY, tx)) ?? [];
    await write(FINDINGS_KEY, mergeFindings(held, found), tx);
    if (Object.keys(written).length) await write(WRITTEN_KEY, { ...(await read<Written>(WRITTEN_KEY, tx)), ...written }, tx);
    change(run);
    run.updatedAt = new Date().toISOString();
    await write(RUN_KEY, run, tx);
    return run;
  });
}

export async function updateFinding(id: string, change: (f: Finding) => void): Promise<Finding | null> {
  return locked(async (tx) => {
    const list = (await read<Finding[]>(FINDINGS_KEY, tx)) ?? [];
    const f = list.find((x) => x.id === id);
    if (!f) return null;
    change(f);
    await write(FINDINGS_KEY, list, tx);
    return f;
  });
}

/** Begin again from nothing. What he accepted is in jkai's memory and is not touched. */
export async function startRun(run: Run): Promise<boolean> {
  return locked(async (tx) => {
    const old = await read<Run>(RUN_KEY, tx);
    if (old && old.phase !== 'ready' && old.phase !== 'counted') return false;
    await tx.delete(appSettings).where(like(appSettings.key, `${PREFIX}%`));
    await write(RUN_KEY, run, tx);
    return true;
  });
}

/** Everything the review holds, gone. */
export async function clearReview(): Promise<void> {
  await locked(async (tx) => {
    await tx.delete(appSettings).where(like(appSettings.key, `${PREFIX}%`));
  });
}
