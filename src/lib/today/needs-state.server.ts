// The one list's own row in `app_settings` (./needs-state). Read straight from
// the table: `getSetting`'s cache is per process, and there are two.
import { eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { readState, tidy, type NeedsState } from './needs-state';

const KEY = 'needs.state';

export async function loadNeedsState(): Promise<NeedsState> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
  return readState(row?.value);
}

/** One change at a time: the phone, the page and jkai can all be writing. */
export async function changeNeedsState<T>(now: Date, fn: (s: NeedsState) => { state: NeedsState; out: T }): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${KEY}))`);
    const [row] = await tx.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
    const { state, out } = fn(tidy(readState(row?.value), now));
    await tx
      .insert(appSettings)
      .values({ key: KEY, value: state })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: state, updatedAt: new Date() } });
    return out;
  });
}
