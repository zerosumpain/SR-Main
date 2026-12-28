// src/lib/home/presence/checked.server.ts
//
// The checks as kept: one `app_settings` row, written by `$lib/home-check` and
// by the owner's own word, read by every loader that may have to leave
// something out. A read that fails holds nothing back.

import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { NO_CHECKS, checksOn, heldIds, type Check, type Checks, type Screen } from './checked';

export const CHECKS_KEY = 'home.checks';

export const loadChecks = async (): Promise<Checks> => (await getSetting<Checks>(CHECKS_KEY).catch(() => null)) ?? NO_CHECKS;
export const loadHeld = async (): Promise<ReadonlySet<string>> => heldIds(await loadChecks());

/** What `HomeCheck.svelte` shows for one screen. The OWNER's: callers gate. */
export async function homeCheckFor(screen: Screen) {
  const checks = await loadChecks();
  if (!checks.at) return null;
  const here = checksOn(checks, screen);
  return {
    at: checks.at, screen, total: here.length, down: checks.down?.includes(screen) ?? false,
    // The ones that are fine are a number.
    items: here.filter((c) => c.verdict !== 'ok' || c.by === 'john').map(({ id, text, verdict, why, because, by, held }) => ({ id, text, verdict, why, because, by, held })),
  };
}

/** Straight from the row: the worker and the site each keep a copy for half a minute. */
export async function freshSetting<T>(key: string): Promise<T | null> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return (row?.value as T | undefined) ?? null;
}

/** His word on one thing. "Wrong" takes it off the page where it can be; "right" keeps it on until it says something else. */
export async function ruleOnCheck(id: string, right: boolean, opts: { hold: boolean; memoryId?: string | null }, now = new Date()): Promise<Check | null> {
  const checks = (await freshSetting<Checks>(CHECKS_KEY)) ?? NO_CHECKS, was = checks.items[id];
  if (!was) return null;
  const next: Check = { ...was, verdict: right ? 'ok' : 'wrong', why: right ? 'You said it is right.' : 'You said it is wrong.', because: null, by: 'john', held: !right && opts.hold, at: now.toISOString(), ...(opts.memoryId ? { memoryId: opts.memoryId } : {}) };
  await setSetting(CHECKS_KEY, { ...checks, items: { ...checks.items, [id]: next } });
  return next;
}
