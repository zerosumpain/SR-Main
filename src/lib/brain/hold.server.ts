// src/lib/brain/hold.server.ts
//
// Hold: jkai stops thinking and acting on its own until it is let go. Read from
// the table every time and never from the settings cache, so a press is obeyed
// by the next thing that claims work, in any process. Jobs that keep people safe
// carry on (`processes.ts`), and so do reminders he set.

import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { setSetting } from '$lib/server/models/settings';

export const HOLD_KEY = 'jkai.hold';

export async function readHold(): Promise<{ on: boolean; at: string | null }> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, HOLD_KEY)).limit(1);
  const kept = row?.value as { on?: unknown; at?: unknown } | undefined;
  return { on: kept?.on === true, at: typeof kept?.at === 'string' ? kept.at : null };
}

/** Throws when the table cannot be read, so a caller that claims work does not. */
export async function isHeld(): Promise<boolean> {
  return (await readHold()).on;
}

export async function setHold(on: boolean, by: string): Promise<{ on: boolean; at: string }> {
  const at = new Date().toISOString();
  await setSetting(HOLD_KEY, { on, at, by });
  return { on, at };
}
