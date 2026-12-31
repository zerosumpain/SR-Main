// src/lib/brain/hold.server.ts
//
// Hold: jkai stops thinking and acting on its own until it is let go. Read from
// the table every time and never from the settings cache, so a press is obeyed
// by the next thing that claims work, in any process. Jobs that keep people safe
// carry on (`processes.ts`), and so do reminders he set.
//
// The daydream pages had an off switch of their own (`daydream.enabled`). It is
// the same switch now: off there is held here, and letting go turns both on.

import { eq, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { setSetting } from '$lib/server/models/settings';
import { SETTINGS_ENABLED_KEY } from '$lib/daydream/types';

export const HOLD_KEY = 'jkai.hold';

export async function readHold(): Promise<{ on: boolean; at: string | null }> {
  const rows = await db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, [HOLD_KEY, SETTINGS_ENABLED_KEY]));
  const kept = rows.find((r) => r.key === HOLD_KEY)?.value as { on?: unknown; at?: unknown } | undefined;
  const off = rows.find((r) => r.key === SETTINGS_ENABLED_KEY)?.value === false;
  return { on: off || kept?.on === true, at: typeof kept?.at === 'string' ? kept.at : null };
}

/** Throws when the table cannot be read, so a caller that claims work does not. */
export async function isHeld(): Promise<boolean> {
  return (await readHold()).on;
}

export async function setHold(on: boolean, by: string): Promise<{ on: boolean; at: string }> {
  const at = new Date().toISOString();
  await setSetting(HOLD_KEY, { on, at, by });
  if (!on) {
    const [old] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SETTINGS_ENABLED_KEY)).limit(1);
    if (old?.value === false) await setSetting(SETTINGS_ENABLED_KEY, true);
  }
  return { on, at };
}
