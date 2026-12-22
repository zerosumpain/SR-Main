/**
 * The design studio's storage: one `app_settings` row ('design.studio') of
 * { current, history, versions }. The root layout reads `current` on every
 * request, so it is cached for 30 seconds per process; a save refreshes this
 * process's cache at once. A read that fails gives the empty settings: the
 * site renders with its stock tokens rather than not at all.
 *
 * A write reads the row again first, locked, and fails if it cannot: writing
 * over a read that failed would lose the history and every saved version.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { faintParts, sayFaint } from './legible';
import { EMPTY_STUDIO, STUDIO_KEY, isRoute, normaliseStudio, type StudioSettings } from './model';
import { cleanCounts, type Counts } from './score';

const TTL_MS = 30_000;
const HISTORY = 10;
/** Named versions kept. Past this the owner is asked to delete one, never surprised. */
export const VERSIONS = 24;
const SCORES_KEY = 'design.studio.scores';

export interface StudioVersion {
  settings: StudioSettings;
  savedAt: string;
}
/** A design saved under a name: not on the site until it is published. */
export interface NamedVersion extends StudioVersion {
  id: string;
  name: string;
}

interface Stored {
  current: StudioSettings;
  history: StudioVersion[];
  versions: NamedVersion[];
}

let cached: { at: number; value: Stored } | null = null;

const objects = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);

/** One line, no control characters, 60 at most. */
export function cleanName(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
}

export function parseStored(raw: unknown): Stored {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { current?: unknown; history?: unknown; versions?: unknown };
  return {
    current: normaliseStudio(r.current),
    history: objects(r.history)
      .filter((h) => typeof h.savedAt === 'string')
      .slice(0, HISTORY)
      .map((h) => ({ settings: normaliseStudio(h.settings), savedAt: h.savedAt as string })),
    versions: objects(r.versions)
      .filter((v) => typeof v.id === 'string' && /^[\w-]{1,64}$/.test(v.id) && !!cleanName(v.name) && typeof v.savedAt === 'string')
      .slice(0, VERSIONS)
      .map((v) => ({ id: v.id as string, name: cleanName(v.name), settings: normaliseStudio(v.settings), savedAt: v.savedAt as string })),
  };
}

async function read(fresh = false): Promise<Stored> {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, STUDIO_KEY)).limit(1);
    const value = parseStored(row?.value);
    cached = { at: Date.now(), value };
    return value;
  } catch {
    return { current: EMPTY_STUDIO, history: [], versions: [] };
  }
}

/** Change the row: what is there now, locked, through `fn`, and back. Nothing is written if `fn` hands back what it was given. */
async function change(fn: (now: Stored) => Stored): Promise<Stored> {
  const value = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(appSettings).where(eq(appSettings.key, STUDIO_KEY)).limit(1).for('update');
    const now = parseStored(row?.value);
    const next = fn(now);
    if (next === now) return now;
    await tx
      .insert(appSettings)
      .values({ key: STUDIO_KEY, value: next, updatedAt: new Date() })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: next, updatedAt: new Date() } });
    return next;
  });
  cached = { at: Date.now(), value };
  return value;
}

/** The settings in force (root layout). */
export async function loadStudio(): Promise<StudioSettings> {
  return (await read()).current;
}

/** Settings, past versions and the named ones (the studio page). `fresh`: past the cache, as another process may have published. */
export async function loadStudioWithHistory(fresh = false): Promise<Stored> {
  return read(fresh);
}

/** When a design was published, as one string; '' for the original. */
export const stampOf = (s: Pick<StudioSettings, 'updatedAt'>) => s.updatedAt ?? '';

export type Published =
  | { saved: StudioSettings; history: StudioVersion[] }
  /** Something else was published since `base`: nothing was changed, and this is what is there. */
  | { moved: true; saved: StudioSettings; history: StudioVersion[] }
  | { error: string };

/**
 * Put a design on the site; the one before goes to the top of the history.
 * `pick` finds it in the row. `base` is the stamp of the design the owner was
 * looking at: a tab opened earlier must not undo, unseen, what was published
 * since. A design whose words cannot be read is refused.
 */
async function publish(pick: (now: Stored) => StudioSettings | null, base: string): Promise<Published> {
  let result: Published = { error: 'That version is no longer there.' };
  await change((now) => {
    const next = pick(now);
    if (!next) return now;
    if (stampOf(now.current) !== base) {
      result = { moved: true, saved: now.current, history: now.history };
      return now;
    }
    const gone = faintParts(next).filter((f) => f.gone);
    if (gone.length) {
      result = { error: `Nobody could read this design, so it was not published. ${gone.map((f) => `${f.scope ? `${f.scope.route}: ` : ''}${sayFaint(f)}`).join('; ')}.` };
      return now;
    }
    const saved = { ...next, updatedAt: new Date().toISOString() };
    const history = [{ settings: now.current, savedAt: now.current.updatedAt ?? new Date(0).toISOString() }, ...now.history].slice(0, HISTORY);
    result = { saved, history };
    return { current: saved, history, versions: now.versions };
  });
  return result;
}

/** Put new settings on the site. */
export async function saveStudio(next: unknown, base: string): Promise<Published> {
  const settings = normaliseStudio(next);
  return publish(() => settings, base);
}

// ——— named versions ———————————————————————————————————————————————————————

/** The version a try-out cookie names, if there still is one. */
export async function findVersion(id: string | undefined): Promise<NamedVersion | null> {
  return id ? ((await read()).versions.find((v) => v.id === id) ?? null) : null;
}

export type VersionResult = { versions: NamedVersion[]; id: string } | { error: string };

/** Keep a design under a name: a new one, or over the one with this id. */
export async function saveVersion(input: { id?: string; name: unknown; settings: unknown }): Promise<VersionResult> {
  const name = cleanName(input.name);
  if (!name) return { error: 'Give the version a name.' };
  let error = '';
  let id = input.id ?? '';
  const { versions } = await change((now) => {
    const { updatedAt: _published, ...settings } = normaliseStudio(input.settings);
    const made = { name, settings, savedAt: new Date().toISOString() };
    if (now.versions.some((v) => v.id === id)) return { ...now, versions: now.versions.map((v) => (v.id === id ? { ...v, ...made } : v)) };
    if (now.versions.length >= VERSIONS) {
      error = `There are ${VERSIONS} saved versions, which is as many as the studio keeps. Delete one first.`;
      return now;
    }
    id = randomUUID();
    return { ...now, versions: [{ id, ...made }, ...now.versions] };
  });
  return error ? { error } : { versions, id };
}

export async function renameVersion(id: string, to: unknown): Promise<VersionResult> {
  const name = cleanName(to);
  if (!name) return { error: 'Give the version a name.' };
  const { versions } = await change((now) => ({ ...now, versions: now.versions.map((v) => (v.id === id ? { ...v, name } : v)) }));
  return { versions, id };
}

export async function deleteVersion(id: string): Promise<VersionResult> {
  const { versions } = await change((now) => ({ ...now, versions: now.versions.filter((v) => v.id !== id) }));
  return { versions, id };
}

/** Put a saved version on the site. */
export async function publishVersion(id: string, base: string): Promise<Published> {
  return publish((now) => now.versions.find((v) => v.id === id)?.settings ?? null, base);
}

// ——— page scores —————————————————————————————————————————————————————————

/** What the Check section measured, by route: how much of each page follows the studio. */
export type PageScores = Record<string, { at: string; counts: Counts }>;

function cleanScores(raw: unknown): PageScores {
  const out: PageScores = {};
  for (const [route, v] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}).slice(0, 400)) {
    const counts = cleanCounts((v as { counts?: unknown } | null)?.counts);
    const at = (v as { at?: unknown } | null)?.at;
    if (isRoute(route) && counts && typeof at === 'string' && !Number.isNaN(Date.parse(at))) out[route] = { at: new Date(at).toISOString(), counts };
  }
  return out;
}

export async function loadScores(): Promise<PageScores> {
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SCORES_KEY)).limit(1);
    return cleanScores(row?.value);
  } catch {
    return {};
  }
}

/** Add newly measured pages to the ones kept. */
export async function saveScores(raw: unknown): Promise<void> {
  const value = { ...(await loadScores()), ...cleanScores(raw) };
  await db
    .insert(appSettings)
    .values({ key: SCORES_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
