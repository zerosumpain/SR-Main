/**
 * The design studio's storage: one `app_settings` row ('design.studio') of
 * { current, history }. The root layout reads `current` on every request, so
 * it is cached for 30 seconds per process; a save refreshes this process's
 * cache at once. A read that fails gives the empty settings: the site renders
 * with its stock tokens rather than not at all.
 */
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { EMPTY_STUDIO, STUDIO_KEY, normaliseStudio, type StudioSettings } from './studio';

const TTL_MS = 30_000;
const HISTORY = 10;

export interface StudioVersion {
  settings: StudioSettings;
  savedAt: string;
}

interface Stored {
  current: StudioSettings;
  history: StudioVersion[];
}

let cached: { at: number; value: Stored } | null = null;

function parse(raw: unknown): Stored {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { current?: unknown; history?: unknown };
  const history = Array.isArray(r.history)
    ? r.history
        .slice(0, HISTORY)
        .filter((h): h is { settings: unknown; savedAt: string } => !!h && typeof h === 'object' && typeof (h as StudioVersion).savedAt === 'string')
        .map((h) => ({ settings: normaliseStudio(h.settings), savedAt: h.savedAt }))
    : [];
  return { current: normaliseStudio(r.current), history };
}

async function read(): Promise<Stored> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, STUDIO_KEY)).limit(1);
    const value = parse(row?.value);
    cached = { at: Date.now(), value };
    return value;
  } catch {
    return { current: EMPTY_STUDIO, history: [] };
  }
}

/** The settings in force (root layout). */
export async function loadStudio(): Promise<StudioSettings> {
  return (await read()).current;
}

/** Settings and past versions (the studio page). */
export async function loadStudioWithHistory(): Promise<Stored> {
  return read();
}

/** Save new settings; the previous ones go to the top of the history. */
export async function saveStudio(next: unknown): Promise<StudioSettings> {
  const before = await read();
  const current = { ...normaliseStudio(next), updatedAt: new Date().toISOString() };
  const history = [{ settings: before.current, savedAt: before.current.updatedAt ?? new Date(0).toISOString() }, ...before.history].slice(0, HISTORY);
  const value = { current, history };
  await db
    .insert(appSettings)
    .values({ key: STUDIO_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  cached = { at: Date.now(), value };
  return current;
}
