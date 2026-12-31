// Natural-language Monitors — "watch X, tell me when Y". createMonitor has
// SR-Workflows build it: made switched off, test-run, compared with what was
// asked for, and only then switched on. A marker in the `monitors` datastore
// collection lets /jkai/daydreams/watches list and manage it. SERVER ONLY.
//
// Until 2026-12-31 this file saved the generator's first answer itself, switched
// on, with no check and no run. It writes no workflow or schedule rows now.
import { describeSearches } from '$lib/deepdive/search-choice';
import { db } from '$lib/db';
import { workflowSchedules, workflowRuns, nodeExecutions } from '$lib/db/schema';
import { eq, desc, inArray } from 'drizzle-orm';
import { buildWorkflow, cronOf, setWorkflowSchedule, type ChangedBy } from '$lib/workflows-client/build';
import { buildStates } from '$lib/workflows-client/build-state.server';
import { ensureCollection, upsertRecord, queryRecords, deleteRecord, DatastoreError } from '$lib/datastore';

// Re-exported so nothing that already imported it from here had to change.
export { MONITORS_COLLECTION } from '$lib/constants/monitors';
import { MONITORS_COLLECTION } from '$lib/constants/monitors';
const ACTOR = 'jkai';
const DEFAULT_CRON = '0 */6 * * *'; // every 6 hours when the description gives no cadence

export interface MonitorMarker {
  workflowId: string;
  slug: string;
  description: string;
  cron: string;
  createdAt: string;
  /** ISO timestamp until which the monitor is snoozed (schedule disabled).
   *  listMonitors lazily re-enables once past. Absent/null = not snoozed. */
  snoozeUntil?: string | null;
}

/** A watch as it was just made. `on` is false when it did not pass, or is still being built. */
export interface NewMonitor extends MonitorMarker {
  on: boolean;
  building: boolean;
  /** What it does and when, or why it was left off. */
  words: string;
  /** The web searches it makes: which service, what each costs, and why. */
  searches?: Array<{ step: string; search: string }>;
}

export interface MonitorHit {
  at: string;
  newCount: number;
  preview: string;
}

export interface MonitorStatus extends MonitorMarker {
  enabled: boolean;
  scheduleId: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: string | null;
  /** Being built and tested now, or why it was never switched on. */
  building: boolean;
  problem: string | null;
  hits: MonitorHit[];
  url: string;
}

/**
 * Recent "hits" a monitor surfaced — runs where a dedupe node reported new items
 * (`outputData.newCount > 0`). This is the "what did it find" view. Best-effort.
 */
export async function getMonitorHits(workflowId: string, limit = 4): Promise<MonitorHit[]> {
  const runs = await db
    .select({ id: workflowRuns.id, startedAt: workflowRuns.startedAt })
    .from(workflowRuns)
    .where(eq(workflowRuns.workflowId, workflowId))
    .orderBy(desc(workflowRuns.startedAt))
    .limit(30);
  if (!runs.length) return [];
  const runAt = new Map(runs.map((r) => [r.id, r.startedAt?.toISOString() ?? '']));
  const execs = await db
    .select({ runId: nodeExecutions.runId, outputData: nodeExecutions.outputData })
    .from(nodeExecutions)
    .where(inArray(nodeExecutions.runId, runs.map((r) => r.id)));
  const hits: MonitorHit[] = [];
  for (const ex of execs) {
    const out = ex.outputData as { newCount?: number; items?: unknown[]; newItems?: unknown[] } | null;
    const newCount = out && typeof out.newCount === 'number' ? out.newCount : 0;
    if (newCount > 0) {
      const items = Array.isArray(out?.newItems) ? out!.newItems : Array.isArray(out?.items) ? out!.items : [];
      const preview = items
        .slice(0, 3)
        .map((i) => (typeof i === 'string' ? i : JSON.stringify(i)))
        .join(' · ')
        .slice(0, 300);
      hits.push({ at: runAt.get(ex.runId) ?? '', newCount, preview });
    }
  }
  return hits.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

const PERMS = { read: ['owner', 'jkai', 'system'], write: ['owner', 'jkai', 'system'], delete: ['owner', 'system'] };

export async function ensureMonitorsCollection(): Promise<void> {
  await ensureCollection(
    MONITORS_COLLECTION,
    { name: 'Monitors', description: 'Natural-language monitors (scheduled watch workflows)', isSystem: true, defaultPermissions: PERMS },
    ACTOR,
  );
}

function baseUrl(): string {
  return (process.env.PUBLIC_SITE_URL || 'https://strangeramblings.com').replace(/\/+$/, '');
}

/** The shape of a watch, for the generator. What he asked for is passed separately and is what the result is judged against. */
const WATCH_SHAPE =
  'This is a recurring WATCH: it runs on a schedule and tells the owner when something of interest turns up. ' +
  'Fetch or check the relevant source, keep only genuinely new items (use a dedupe step), and send a message only when there is something new.';

/**
 * Build a watch from a description. `background` answers as soon as the canvas
 * exists and lets the build run on, for a web page: a request is cut off at about
 * 100 seconds and a build that is tested can take longer. Its result is then on
 * the Watches page.
 */
/** Refused before anything was made, so it is certain there is nothing there. */
export class NothingBuilt extends Error {}

export async function createMonitor(
  description: string,
  cron: string | undefined,
  opts: { by?: ChangedBy; background?: boolean; emit?: (text: string) => void } = {},
): Promise<NewMonitor> {
  const desc = (description ?? '').trim();
  if (!desc) throw new Error('description is required');
  if (cron) {
    const { Cron } = await import('croner');
    try {
      new Cron(cron, { paused: true }).stop();
    } catch {
      throw new NothingBuilt(`"${cron}" is not a valid cron expression (e.g. "0 8 * * *" = daily at 8am).`);
    }
  }
  const built = await buildWorkflow(
    {
      request: desc.slice(0, 8000),
      guidance: WATCH_SHAPE,
      cron: cron?.trim() || undefined,
      defaultCron: DEFAULT_CRON,
      by: opts.by ?? { actor: 'owner', reason: `Asked for: ${desc.slice(0, 200)}` },
      ...(opts.background ? { background: true } : {}),
    },
    opts.emit,
  );
  if (built.status === 'question') throw new NothingBuilt(`The monitor needs clarification: ${built.question}`);
  if (built.status === 'nothing') throw new NothingBuilt(built.error);

  const { workflowId, slug } = built;
  const [sched] = await db.select().from(workflowSchedules).where(eq(workflowSchedules.workflowId, workflowId)).limit(1);
  const marker: MonitorMarker = { workflowId, slug, description: desc, cron: cronOf(sched) ?? cron ?? '', createdAt: new Date().toISOString() };
  await ensureMonitorsCollection();
  await upsertRecord(MONITORS_COLLECTION, { key: workflowId, data: marker as unknown as Record<string, unknown> }, ACTOR);
  if (built.status === 'building') return { ...marker, on: false, building: true, words: 'It is being built and tested. It starts by itself once it has passed.' };
  // Said once, when it is built. Not kept on the marker: the steps can be edited later.
  const searches = describeSearches(built.nodes);
  return { ...marker, on: built.verdict.on, building: false, words: built.verdict.words, ...(searches.length ? { searches } : {}) };
}

/** List monitors joined with their schedule state + latest run status.
 *  Lazily re-enables any snoozed monitor whose snoozeUntil has passed.
 *  Batched: schedules in one query, per-monitor run/hit lookups in parallel
 *  (was a ~4N sequential round-trip N+1). */
/**
 * How many watches are live — for a badge. READ-ONLY and two queries: the
 * markers and their schedules. `listMonitors()` is the wrong tool for a badge:
 * it walks every monitor's run history and, as a side effect of a read,
 * re-enables lapsed snoozes with writes. A layout load must do neither.
 */
export async function countActiveMonitors(): Promise<number> {
  const { records } = await queryRecords(MONITORS_COLLECTION, { limit: 200 }, ACTOR);
  const ids = records.map((r) => (r.data as unknown as MonitorMarker).workflowId).filter(Boolean);
  if (!ids.length) return 0;
  const scheds = await db
    .select({ enabled: workflowSchedules.enabled })
    .from(workflowSchedules)
    .where(inArray(workflowSchedules.workflowId, ids));
  return scheds.filter((s) => s.enabled).length;
}

/** Re-enable the watches whose snooze has run out, and clear their markers. Best-effort. */
async function wakeLapsed(markers: MonitorMarker[]): Promise<number> {
  let woken = 0;
  for (const m of markers) {
    if (!m.snoozeUntil || new Date(m.snoozeUntil).getTime() > Date.now()) continue;
    try {
      // Made for something he has since rested or ended: waking that brings it back, not the end of a snooze.
      const { stoppedWithIt } = await import('$lib/brain/flows.server');
      if (await stoppedWithIt(m.workflowId)) continue;
      await setMonitorEnabled(m.workflowId, true, { actor: 'system', reason: 'The quiet spell he asked for is over.' });
      m.snoozeUntil = null;
      await upsertRecord(MONITORS_COLLECTION, { key: m.workflowId, data: m as unknown as Record<string, unknown> }, ACTOR);
      woken++;
    } catch (err) {
      console.error('[monitors] snooze re-enable failed:', err instanceof Error ? err.message : err);
    }
  }
  return woken;
}

/** The same without the page: a watch snoozed for a day used to stay off until he next opened Watches. */
export async function wakeSnoozedMonitors(): Promise<number> {
  await ensureMonitorsCollection();
  const { records } = await queryRecords(MONITORS_COLLECTION, { limit: 200 }, ACTOR);
  return wakeLapsed(records.map((r) => r.data as unknown as MonitorMarker));
}

export async function listMonitors(opts: { readOnly?: boolean } = {}): Promise<MonitorStatus[]> {
  await ensureMonitorsCollection();
  const { records } = await queryRecords(MONITORS_COLLECTION, { sort: { field: 'createdAt', dir: 'desc' }, limit: 200 }, ACTOR);
  const markers = records.map((r) => r.data as unknown as MonitorMarker);

  // A read-only caller (Today) leaves lapsed snoozes to the page and the sweep.
  if (!opts.readOnly) await wakeLapsed(markers);

  const ids = markers.map((m) => m.workflowId);
  const scheds = ids.length
    ? await db.select().from(workflowSchedules).where(inArray(workflowSchedules.workflowId, ids))
    : [];
  const schedByWf = new Map(scheds.map((s) => [s.workflowId, s]));
  const states = await buildStates(ids);

  return Promise.all(
    markers.map(async (m) => {
      const sched = schedByWf.get(m.workflowId);
      const [[lastRun], hits] = await Promise.all([
        db
          .select({ status: workflowRuns.status })
          .from(workflowRuns)
          .where(eq(workflowRuns.workflowId, m.workflowId))
          .orderBy(desc(workflowRuns.startedAt))
          .limit(1),
        getMonitorHits(m.workflowId),
      ]);
      const state = states.get(m.workflowId);
      return {
        ...m,
        cron: cronOf(sched) ?? m.cron,
        building: state?.building ?? false,
        // Once it has run by itself, how its first build went no longer matters.
        problem: sched?.enabled || sched?.lastRunAt ? null : (state?.problem ?? null),
        enabled: sched?.enabled ?? false,
        scheduleId: sched?.id ?? null,
        lastRunAt: sched?.lastRunAt ? sched.lastRunAt.toISOString() : null,
        nextRunAt: sched?.nextRunAt ? sched.nextRunAt.toISOString() : null,
        lastStatus: lastRun?.status ?? null,
        hits,
        url: `${baseUrl()}/jkai/canvas/${m.slug}`,
      };
    }),
  );
}

const HIS_SWITCH: ChangedBy = { actor: 'owner', reason: '' };

export async function setMonitorEnabled(workflowId: string, enabled: boolean, by: ChangedBy = HIS_SWITCH): Promise<{ ok: boolean }> {
  const [sched] = await db.select().from(workflowSchedules).where(eq(workflowSchedules.workflowId, workflowId)).limit(1);
  if (!sched) return { ok: false };
  if (sched.enabled !== enabled) await setWorkflowSchedule(workflowId, { enabled }, { ...by, reason: by.reason || (enabled ? 'Turned on from Watches.' : 'Turned off from Watches.') });
  return { ok: true };
}

/**
 * Snooze a monitor for N hours: disable its schedule and stamp snoozeUntil on
 * the marker. It comes back on the wish list's sweep (every fifteen minutes) or
 * when /jkai/daydreams/watches is opened, whichever is first. Passing hours <= 0 clears the snooze and re-enables now.
 */
export async function snoozeMonitor(workflowId: string, hours: number): Promise<{ ok: boolean; snoozeUntil: string | null }> {
  await ensureMonitorsCollection();
  let marker: MonitorMarker;
  try {
    const { getRecordByKey } = await import('$lib/datastore/records');
    const record = await getRecordByKey(MONITORS_COLLECTION, workflowId, ACTOR);
    marker = record.data as unknown as MonitorMarker;
  } catch {
    return { ok: false, snoozeUntil: null };
  }
  if (hours <= 0) {
    marker.snoozeUntil = null;
    await upsertRecord(MONITORS_COLLECTION, { key: workflowId, data: marker as unknown as Record<string, unknown> }, ACTOR);
    await setMonitorEnabled(workflowId, true);
    return { ok: true, snoozeUntil: null };
  }
  const until = new Date(Date.now() + hours * 3600_000).toISOString();
  marker.snoozeUntil = until;
  await upsertRecord(MONITORS_COLLECTION, { key: workflowId, data: marker as unknown as Record<string, unknown> }, ACTOR);
  await setMonitorEnabled(workflowId, false, { actor: 'system', reason: `He asked for quiet until ${until.slice(0, 16).replace('T', ' ')}.` });
  return { ok: true, snoozeUntil: until };
}

/** Remove the monitor marker + disable its schedule (the workflow itself is kept). */
export async function deleteMonitor(workflowId: string): Promise<{ deleted: boolean }> {
  await setMonitorEnabled(workflowId, false, { actor: 'owner', reason: 'He removed this watch.' });
  try {
    await deleteRecord(MONITORS_COLLECTION, { key: workflowId }, ACTOR);
    return { deleted: true };
  } catch (err) {
    if (err instanceof DatastoreError && err.code === 'not_found') return { deleted: false };
    throw err;
  }
}
