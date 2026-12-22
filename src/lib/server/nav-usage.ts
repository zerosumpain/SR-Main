/**
 * The owner's place usage: one `app_settings` row ('nav.usage') holding the
 * decaying tally `$lib/nav/usage` defines. A settings row, not a table: it is
 * sixty small numbers, and a new table would need its own runtime grant.
 *
 * Only the owner's visits are kept, and only against addresses the caller
 * already knows about, so a request can never write an address of its own.
 */
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings } from '$lib/db/schema';
import { asTally, ranked, withVisit, type Tally } from '$lib/nav/usage';

export const NAV_USAGE_KEY = 'nav.usage';

/**
 * Where the ranking starts before it has seen anything: the owner's own most
 * opened places in the six weeks to 21 December 2026, from Umami. Each is
 * worth less than a single real visit, so habit replaces them within days.
 */
const FIRST_GUESS = [
  '/projects/national-curriculum',
  '/projects/casebook',
  '/projects/spend',
  '/jkai/daydreams',
  '/admin/connections',
  '/releases',
  '/projects/spine',
  '/news',
];

async function read(): Promise<Tally> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, NAV_USAGE_KEY)).limit(1);
  return asTally(row?.value);
}

/** The owner's most used addresses, best first, topped up from the first guess. */
export async function mostUsed(known: readonly string[], limit: number, now = Date.now()): Promise<string[]> {
  const seen = await read().catch(() => ({}) as Tally);
  const order = [...ranked(seen, now), ...FIRST_GUESS];
  return [...new Set(order)].filter((h) => known.includes(h)).slice(0, limit);
}

/** Count one visit. Read and written under a row lock: two tabs must not lose each other's. */
export async function countVisit(href: string, now = Date.now()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(appSettings).values({ key: NAV_USAGE_KEY, value: {}, updatedAt: new Date(now) }).onConflictDoNothing();
    const [row] = await tx.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, NAV_USAGE_KEY)).for('update');
    const before = asTally(row?.value);
    const next = withVisit(before, href, now);
    if (next === before) return;
    await tx.update(appSettings).set({ value: next, updatedAt: new Date(now) }).where(eq(appSettings.key, NAV_USAGE_KEY));
  });
}
