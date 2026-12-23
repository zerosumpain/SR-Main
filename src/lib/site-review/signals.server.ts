// src/lib/site-review/signals.server.ts
//
// Reads the signals for every surface. Only reads, and only what is already
// kept: visits (Umami), the release log, what he asked Claude Code for, and
// what failed. Each source fails alone and its part of the page says so.

import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { claudeSessions, dependencyStatusSamples, heartbeatActions, heartbeatPulses, notificationEvents, releaseItems, releases, workflowRuns, workflows } from '$lib/db/schema';
import { DEPENDENCIES } from '$lib/dependencies/catalog';
import { INFRA_PROJECT, SITE_PROJECT, canonicalProject } from '$lib/releases/session-projects.mjs';
import { getUmami } from '$lib/umami/client';
import { cleanAsk, placeAsk, placeText } from './asks';
import { assemble, units, WINDOW_DAYS, type PathCount, type RawSignals, type SurfaceState, type Unit } from './signals';
import { pathOfRouteFile, surfaceById, surfaceForPath, surfaces, type Surface } from './surfaces.server';

const DAY = 86_400_000;
/** Umami pages the paths; the tail past this is single visits. */
const PATH_LIMIT = 1000;
const OPERATIONS = '/admin/estate';

const day = (d: Date | string): string => new Date(d).toISOString();

async function loadViews(): Promise<RawSignals['views']> {
  const umami = getUmami();
  if (!umami) return null;
  const [mine, all, mineBoth, allBoth] = await Promise.all([
    umami.getTopPaths(WINDOW_DAYS, PATH_LIMIT, 'owner'),
    umami.getTopPaths(WINDOW_DAYS, PATH_LIMIT),
    umami.getTopPaths(WINDOW_DAYS * 2, PATH_LIMIT, 'owner'),
    umami.getTopPaths(WINDOW_DAYS * 2, PATH_LIMIT),
  ]);
  if (!mine || !all || !mineBoth || !allBoth) return null;
  // The analytics can only count back from now: the window before is the longer one less this one.
  const less = (both: PathCount[], now: PathCount[]): PathCount[] => {
    const n = new Map(now.map((r) => [r.path, r.views]));
    return both.map((r) => ({ path: r.path, views: Math.max(0, r.views - (n.get(r.path) ?? 0)) }));
  };
  return { mine, all, mineBefore: less(mineBoth, mine), allBefore: less(allBoth, all) };
}

const placedFile = (file: unknown): Surface | null => {
  const path = typeof file === 'string' ? file : (file as { path?: unknown } | null)?.path;
  if (typeof path !== 'string') return null;
  const at = path.indexOf('src/routes/');
  const route = at < 0 ? null : pathOfRouteFile(path.slice(at));
  // "/" from a layout or an API file says nothing about the front page.
  return route && (route !== '/' || /src\/routes\/\+page/.test(path)) ? surfaceForPath(route) : null;
};

/** Where a release item belongs: the paths it names, the pages it changed, then its words. */
export function placeRelease(item: { title: string; surfaces: unknown; files: unknown }): Surface | null {
  const named = Array.isArray(item.surfaces) ? item.surfaces.filter((s): s is string => typeof s === 'string') : [];
  for (const n of named) if (/^\/[a-z]/.test(n) && !n.startsWith('/api/')) return surfaceForPath(n);
  for (const f of Array.isArray(item.files) ? item.files : []) {
    const hit = placedFile(f);
    if (hit) return hit;
  }
  return placeText([item.title, ...named].join(' · '), surfaces());
}

async function loadReleases(from: Date, until: Date): Promise<RawSignals['releases']> {
  const rows = await db
    .select({ repo: releases.repo, at: releases.deployedAt, title: releaseItems.title, surfaces: releaseItems.surfaces, files: releaseItems.files })
    .from(releaseItems)
    .innerJoin(releases, eq(releases.id, releaseItems.releaseId))
    .where(and(gte(releases.deployedAt, from), lt(releases.deployedAt, until)));
  return placeReleases(rows);
}

export type ReleaseRow = { repo: string; at: Date | string; title: string; surfaces: unknown; files: unknown };
export const placeReleases = (rows: readonly ReleaseRow[]): RawSignals['releases'] =>
  rows.map((r) => ({ repo: r.repo.split('/').pop()!, at: day(r.at), title: r.title, surfaceId: placeRelease(r)?.id ?? null }));

async function loadReporting(): Promise<string[]> {
  return (await db.selectDistinct({ repo: releases.repo }).from(releases)).map((r) => r.repo.split('/').pop()!);
}

/** The opening request of each session he started himself. Never the transcript. */
export async function loadAsks(from: Date, until: Date): Promise<RawSignals['asks']> {
  const rows = await db
    .select({ at: claudeSessions.startedAt, project: claudeSessions.project, first: claudeSessions.firstPrompt, summary: claudeSessions.summary, touched: claudeSessions.touchedPaths })
    .from(claudeSessions)
    .where(and(gte(claudeSessions.startedAt, from), lt(claudeSessions.startedAt, until), gte(claudeSessions.userMsgCount, 1)));
  return placeAsks(rows);
}

export type AskRow = { at: Date | string | null; project: string; first: string | null; summary: string | null; touched: unknown };
export function placeAsks(rows: readonly AskRow[]): RawSignals['asks'] {
  const out: RawSignals['asks'] = [];
  for (const r of rows) {
    const text = cleanAsk(r.first) ?? cleanAsk(r.summary);
    if (!text || !r.at) continue;
    const slug = canonicalProject(r.project);
    const repo = slug === SITE_PROJECT ? 'SR-Main' : slug === INFRA_PROJECT || slug === 'unknown' ? null : slug;
    const place = placeAsk({ repo, text, changed: Array.isArray(r.touched) ? r.touched.map(placedFile) : [] }, surfaces());
    out.push({ at: day(r.at), text, surfaceId: place?.id ?? (slug === INFRA_PROJECT ? OPERATIONS : null) });
  }
  return out;
}

async function loadTrouble(from: Date, until: Date): Promise<RawSignals['trouble']> {
  const [deps, alerts, flows, beats] = await Promise.all([
    db
      .select({ id: dependencyStatusSamples.dependencyId, all: sql<number>`count(*)::int`, red: sql<number>`count(*) filter (where ${dependencyStatusSamples.status} = 'red')::int`, last: sql<string>`max(${dependencyStatusSamples.checkedAt}) filter (where ${dependencyStatusSamples.status} = 'red')` })
      .from(dependencyStatusSamples)
      .where(and(gte(dependencyStatusSamples.checkedAt, from), lt(dependencyStatusSamples.checkedAt, until)))
      .groupBy(dependencyStatusSamples.dependencyId),
    db
      .select({ title: notificationEvents.title, n: sql<number>`count(*)::int`, last: sql<string>`max(${notificationEvents.createdAt})` })
      .from(notificationEvents)
      .where(and(inArray(notificationEvents.category, ['connections', 'system']), eq(notificationEvents.severity, 'alert'), gte(notificationEvents.createdAt, from), lt(notificationEvents.createdAt, until)))
      .groupBy(notificationEvents.title),
    db
      .select({ name: workflows.name, runs: sql<number>`count(*)::int`, bad: sql<number>`count(*) filter (where ${workflowRuns.status} in ('failed','error'))::int`, last: sql<string>`max(${workflowRuns.startedAt})` })
      .from(workflowRuns)
      .innerJoin(workflows, eq(workflows.id, workflowRuns.workflowId))
      .where(and(gte(workflowRuns.startedAt, from), lt(workflowRuns.startedAt, until)))
      .groupBy(workflows.name),
    db
      .select({ name: heartbeatActions.name, bad: sql<number>`count(*)::int`, last: sql<string>`max(${heartbeatPulses.ts})` })
      .from(heartbeatPulses)
      .innerJoin(heartbeatActions, eq(heartbeatActions.id, heartbeatPulses.actionId))
      .where(and(eq(heartbeatPulses.outcome, 'error'), gte(heartbeatPulses.ts, from), lt(heartbeatPulses.ts, until)))
      .groupBy(heartbeatActions.name),
  ]);
  return troubleFrom({ deps, alerts, flows, beats });
}

export interface TroubleRows {
  deps: Array<{ id: string; all: number; red: number; last: string }>;
  alerts: Array<{ title: string; n: number; last: string }>;
  flows: Array<{ name: string; runs: number; bad: number; last: string }>;
  beats: Array<{ name: string; bad: number; last: string }>;
}
export function troubleFrom({ deps, alerts, flows, beats }: TroubleRows): RawSignals['trouble'] {
  const out: RawSignals['trouble'] = [];
  const label = new Map(DEPENDENCIES.map((d) => [d.id as string, d.label]));
  for (const d of deps) {
    // Under one check in a hundred is a blip, and every service has them.
    if (!d.red || d.red / d.all < 0.01) continue;
    const share = Math.round((d.red / d.all) * 100);
    out.push({ what: share >= 99 ? `The ${label.get(d.id) ?? d.id} check has failed all month` : `The ${label.get(d.id) ?? d.id} check failed ${share}% of the time`, count: d.red, last: day(d.last), surfaceId: `integration:${d.id}` });
  }
  for (const a of alerts) {
    if (a.n < 2) continue;
    out.push({ what: `“${a.title.slice(0, 80)}” was sent ${a.n} times`, count: a.n, last: day(a.last), surfaceId: placeText(a.title, surfaces())?.id ?? OPERATIONS });
  }
  for (const w of flows) {
    if (w.bad >= 2) out.push({ what: `The workflow “${w.name}” failed ${w.bad} of ${w.runs} runs`, count: w.bad, last: day(w.last), surfaceId: '/jkai/canvas' });
    if (w.runs >= 5000) out.push({ what: `The workflow “${w.name}” ran ${w.runs.toLocaleString('en-GB')} times`, count: w.runs, last: day(w.last), surfaceId: '/jkai/canvas' });
  }
  for (const b of beats) if (b.bad >= 2) out.push({ what: `The background job “${b.name}” failed ${b.bad} times`, count: b.bad, last: day(b.last), surfaceId: '/jkai/activity' });
  // A trouble on a page nobody registered would vanish; it goes to operations instead.
  return out.map((t) => (surfaceById(t.surfaceId) ? t : { ...t, surfaceId: OPERATIONS }));
}

export interface SiteState {
  at: string;
  surfaces: Surface[];
  states: Map<string, SurfaceState>;
  units: Unit[];
  /** Sources that did not answer, in words. */
  missing: string[];
  /** Asks and releases no surface could claim: the register's own blind spot. */
  unplaced: { asks: number; releases: number };
}

export function stateFrom(raw: RawSignals, at: Date, missing: string[] = []): SiteState {
  const list = [...surfaces()];
  const states = assemble(list, raw, (p) => surfaceForPath(p)?.id ?? null);
  const single = new Set(list.map((s) => s.repo.toLowerCase()).filter((r, _, all) => all.filter((x) => x === r).length === 1));
  return {
    at: at.toISOString(),
    surfaces: list,
    states,
    units: units(list, states),
    missing,
    unplaced: { asks: raw.asks.filter((a) => !a.surfaceId).length, releases: raw.releases.filter((r) => !r.surfaceId && !single.has(r.repo.toLowerCase())).length },
  };
}

export async function loadSiteState(now = new Date()): Promise<SiteState> {
  const from = new Date(now.getTime() - WINDOW_DAYS * DAY);
  const missing: string[] = [];
  const read = async <T>(what: string, load: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await load();
    } catch (err) {
      console.error(`[site-review] ${what} not read:`, err instanceof Error ? err.message : err);
      missing.push(what);
      return empty;
    }
  };
  const [views, rel, reporting, asks, trouble] = await Promise.all([
    read('visits', loadViews, null),
    read('releases', () => loadReleases(from, now), [] as RawSignals['releases']),
    read('releases', loadReporting, [] as string[]),
    read('your requests', () => loadAsks(from, now), [] as RawSignals['asks']),
    read('failures', () => loadTrouble(from, now), [] as RawSignals['trouble']),
  ]);
  if (!views && !missing.includes('visits')) missing.push('visits');
  return stateFrom({ views, releases: rel, reporting, asks, trouble }, now, [...new Set(missing)]);
}
