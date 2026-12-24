// One advisory run: read what runs, ask every feed, store the run, tell the
// owner. Called weekly by the `security-advisories` heartbeat activity and on
// demand from the Advisories tab on /admin/access/security.
import os from 'os';
import { randomUUID } from 'crypto';
import { ensureCollection, queryRecords, upsertRecord } from '$lib/datastore';
import { getSetting } from '$lib/server/models/settings';
import { notifyOwner } from '$lib/server/notify';
import {
  aptFindings,
  fetchLockfile,
  githubRepoFindings,
  listRepos,
  nodeFindings,
  osvFindings,
  postgresFindings,
  readInventories,
  releaseFindings,
} from './feeds.server';
import { composeMessage, countBySeverity, diffRuns, sortFindings } from './report';
import { subjectsFromInventory, subjectsFromLockfile } from './subjects';
import {
  NOTIFY_CATEGORY,
  RUN_PERMS,
  RUNS_COLLECTION,
  SETTINGS_ENABLED_KEY,
  SYSTEM_ACTOR,
  errMsg,
  type AdvisoryRun,
  type Coverage,
  type Finding,
  type Subject,
} from './types';

let inFlight: Promise<AdvisoryRun> | null = null;

async function ensureRunsCollection(): Promise<void> {
  await ensureCollection(
    RUNS_COLLECTION,
    { name: 'Security advisory runs', description: 'Weekly matches of what the estate runs against the advisory feeds', isSystem: true, defaultPermissions: RUN_PERMS },
    SYSTEM_ACTOR,
  );
}

export async function listAdvisoryRuns(limit = 12): Promise<AdvisoryRun[]> {
  await ensureRunsCollection();
  const { records } = await queryRecords(RUNS_COLLECTION, { sort: { field: 'createdAt', dir: 'desc' }, limit }, SYSTEM_ACTOR);
  return records.map((r) => r.data as unknown as AdvisoryRun);
}

async function save(run: AdvisoryRun): Promise<void> {
  await upsertRecord(RUNS_COLLECTION, { key: run.id, data: run as unknown as Record<string, unknown> }, SYSTEM_ACTOR);
}

/** Only production speaks: homeserv shares the code and a dev database, and a
 *  second weekly WhatsApp from a dev box is how a real one gets ignored. */
export function isProductionHost(): boolean {
  return os.hostname() !== 'homeserv' || process.env.ADVISORIES_ALLOW_DEV === '1';
}

export function isScanRunning(): boolean {
  return inFlight !== null;
}

/** Concurrent callers share the run in flight. Never throws: a failure is a
 *  stored run with status `failed`, which the page and the message both show. */
export function runAdvisoryScan(trigger: AdvisoryRun['trigger']): Promise<AdvisoryRun> {
  if (inFlight) return inFlight;
  inFlight = doScan(trigger).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function doScan(trigger: AdvisoryRun['trigger']): Promise<AdvisoryRun> {
  const run: AdvisoryRun = {
    id: randomUUID(),
    trigger,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    status: 'ok',
    findings: [],
    coverage: [],
    newKeys: [],
    resolvedKeys: [],
    counts: { critical: 0, high: 0, moderate: 0, low: 0, unknown: 0 },
    subjects: 0,
  };
  try {
    await ensureRunsCollection();
    const previous = (await listAdvisoryRuns(5)).find((r) => r.status !== 'failed') ?? null;

    // 1. What runs: three hosts' inventories and every app's lockfile.
    const coverage: Coverage[] = [];
    const subjects: Subject[] = [];
    const inv = await readInventories();
    coverage.push(...inv.coverage);
    for (const { host, inv: i } of inv.inventories) subjects.push(...subjectsFromInventory(host, i));

    const { repos, coverage: regCov } = await listRepos();
    coverage.push(regCov);
    const locks = await Promise.all(repos.map((r) => fetchLockfile(r)));
    locks.forEach(({ lock, coverage: c }, i) => {
      coverage.push(c);
      if (lock) subjects.push(...subjectsFromLockfile(repos[i].split('/')[1], lock));
    });

    // 2. Every feed, in parallel; each reports its own coverage.
    const [osv, node, pg, gh, rel] = await Promise.all([
      osvFindings(subjects),
      nodeFindings(subjects),
      postgresFindings(subjects),
      githubRepoFindings(subjects),
      releaseFindings(subjects),
    ]);
    coverage.push(osv.coverage, node.coverage, pg.coverage, ...gh.coverage, ...rel.coverage);

    const all: Finding[] = [...osv.findings, ...node.findings, ...pg.findings, ...gh.findings, ...rel.findings, ...aptFindings(subjects)];
    // One row per key: two subjects can collapse onto the same key (the same
    // Node version on the host and in a container on that host).
    const byKey = new Map<string, Finding>();
    for (const f of all) {
      const seen = byKey.get(f.key);
      if (seen) {
        if (!seen.where.includes(f.where)) seen.where = `${seen.where}; ${f.where}`;
      } else byKey.set(f.key, f);
    }

    run.findings = sortFindings([...byKey.values()]);
    run.coverage = coverage;
    run.subjects = subjects.length;
    run.counts = countBySeverity(run.findings);
    Object.assign(run, diffRuns(run.findings, previous?.findings ?? null));
    run.status = coverage.some((c) => !c.ok) ? 'partial' : 'ok';
  } catch (err) {
    run.status = 'failed';
    run.error = errMsg(err);
    console.error('[advisories] run failed:', run.error);
  }
  run.finishedAt = new Date().toISOString();

  try {
    await save(run);
  } catch (err) {
    console.error('[advisories] could not store the run:', errMsg(err));
  }

  if (isProductionHost()) {
    const msg =
      run.status === 'failed'
        ? { title: 'Weekly advisory check failed', body: `The run stopped before it could report: ${run.error}`, severity: 'warn' as const }
        : composeMessage(run);
    await notifyOwner({
      category: NOTIFY_CATEGORY,
      eventId: `advisories:${run.id}`,
      dedupeKey: `advisories:${run.id}`,
      title: msg.title,
      body: msg.body,
      severity: msg.severity,
      url: '/admin/access/security?tab=advisories',
    }).catch((err) => console.error('[advisories] notify failed:', errMsg(err)));
  }

  console.log(`[advisories] ${run.status}: ${run.subjects} subjects, ${run.findings.length} findings, ${run.newKeys.length} new`);
  return run;
}

/** The heartbeat's entry point: the kill switch and the host gate, as the
 *  model-routing activity checks them. */
export async function runScheduledAdvisoryScan(): Promise<{ ran: false; reason: string } | { ran: true; run: AdvisoryRun }> {
  if (!isProductionHost()) return { ran: false, reason: 'host is homeserv — the weekly check runs on production only' };
  if ((await getSetting<boolean>(SETTINGS_ENABLED_KEY)) === false) return { ran: false, reason: `kill switch ${SETTINGS_ENABLED_KEY} is off` };
  return { ran: true, run: await runAdvisoryScan('schedule') };
}
