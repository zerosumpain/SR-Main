// The emails that need him, the dates ahead and the terms that changed, for the
// one list (`waiting.server.ts`). OWNER ONLY. The facts are SR-Jkai-Core's
// reader's; which of them matter is decided here (`mail-important`, `mail-dates`)
// and nowhere else. Never the message itself.
import { sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/db';
import { pgTextArray } from '$lib/db/sql-array';
import { sourceHref } from '$lib/daydream/mail-room';
import { getSetting } from '$lib/server/models/settings';
import { CHANGED_CATEGORIES, COMING_CATEGORIES, COMING_DAYS, comingUp, otherParties, termsChanged, type CalendarEntry, type Changed, type Coming, type DatedMail } from './mail-dates';
import { pickImportant, type Importance } from './mail-important';

/** SR-Jkai-Core's copy of the family calendar: read every six hours, two months ahead. */
const CALENDAR_KEY = 'intel.family_calendar';

const READ = sql`s.space_id = 'owner' AND s.source = 'gmail' AND s.state = 'extracted' AND s.facts IS NOT NULL
  AND (s.category IN ('newsletter', 'offer') OR (s.category IS NULL AND s.kind = 'bulk')) IS NOT TRUE`;

type Row = Omit<DatedMail, 'url'> & { refId: string; accountEmail: string };

async function rows(where: SQL, limit: number): Promise<DatedMail[]> {
  const res = await db.execute(sql`
    SELECT s.id, s.title, s.observed_at AS at, s.kind, s.category, s.sender_domain AS "senderDomain", s.facts, s.ref_id AS "refId", s.account_email AS "accountEmail"
    FROM source_backlog s WHERE ${READ} AND ${where} ORDER BY s.observed_at DESC LIMIT ${limit}`);
  return (res.rows as unknown as Row[]).map((r) => ({ ...r, at: new Date(r.at).toISOString(), url: sourceHref({ source: 'gmail', refId: r.refId, accountEmail: r.accountEmail }) }));
}

export interface MailAsk extends Importance {
  title: string;
  from: string | null;
  at: string;
  category: string | null;
  url: string | null;
}

/** The emails that need something from him, soonest first. */
export async function mailAsks(now: Date): Promise<MailAsk[]> {
  const found = await rows(sql`s.needs_action AND (s.observed_at > now() - interval '30 days' OR s.action_by >= current_date - 3)`, 1000);
  const by = new Map(found.map((m) => [m.id, m]));
  return pickImportant(found, now).map((p) => {
    const m = by.get(p.id)!;
    return { ...p, title: m.title?.trim() || 'No subject', from: otherParties(m.facts.parties)[0] ?? m.senderDomain, at: m.at, category: m.category, url: m.url };
  });
}

export async function familyCalendar(): Promise<CalendarEntry[]> {
  const v = (await getSetting(CALENDAR_KEY)) as { months?: Record<string, CalendarEntry[]> } | null;
  // One that crosses a month end is in both months.
  const seen = new Set<string>();
  return Object.values(v?.months ?? {}).flat().filter((e) => {
    const k = `${e.title}|${e.start}`;
    return !seen.has(k) && !!seen.add(k);
  });
}

/** Dates ahead in email and the family calendar, and terms that moved. `skip`: emails already on the list. */
export async function mailDates(now: Date, skip: ReadonlySet<string>): Promise<{ coming: Coming[]; changed: Changed[] }> {
  const today = now.toISOString().slice(0, 10);
  const until = new Date(now.getTime() + COMING_DAYS * 86_400_000).toISOString().slice(0, 10);
  const [dated, moved, entries] = await Promise.all([
    // Thirteen months back: a yearly renewal is dated in last year's notice.
    rows(sql`s.category = ANY(${pgTextArray([...COMING_CATEGORIES])}::text[]) AND s.observed_at > now() - interval '400 days'
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.facts->'dates') = 'array' THEN s.facts->'dates' ELSE '[]'::jsonb END) d WHERE d->>'date' BETWEEN ${today} AND ${until})`, 600),
    rows(sql`s.category = ANY(${pgTextArray([...CHANGED_CATEGORIES])}::text[]) AND s.observed_at > now() - interval '60 days' AND jsonb_typeof(s.facts->'change') = 'object'`, 80),
    familyCalendar().catch(() => []),
  ]);
  return { coming: comingUp(dated, entries, now, { skip }), changed: termsChanged(moved) };
}

/**
 * Ticked off, or put back. Kept in the facts, which a new message in the thread
 * replaces, so the thread can ask again. False when there is no such email.
 */
export async function markMailDone(id: string, done: boolean): Promise<boolean> {
  const at = JSON.stringify({ doneAt: new Date().toISOString() });
  const res = await db.execute(sql`
    UPDATE source_backlog s SET facts = ${done ? sql`s.facts || ${at}::jsonb` : sql`s.facts - 'doneAt'`}, updated_at = now()
    WHERE s.space_id = 'owner' AND s.source = 'gmail' AND s.id = ${id} AND s.facts IS NOT NULL RETURNING s.id`);
  return res.rows.length > 0;
}
