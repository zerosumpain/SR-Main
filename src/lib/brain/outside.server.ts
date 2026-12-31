// src/lib/brain/outside.server.ts
//
// The names that never leave the house: everybody his graph knows, and the
// places, organisations and diary entries the site knows. `forOutside` takes
// them out. If any of them cannot be read this throws, and then nothing goes
// outside.

import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { readCalendar, type RawCalendarEvent } from '$lib/calendar/read';
import { db } from '$lib/db';
import { appSettings, daydreamPlaces, jkaiAct } from '$lib/db/schema';
import { OWNER_INTEL_SCOPE, spaceIn } from '$lib/intel-client/scope';
import type { His } from './outside';

/** Place names that say nothing about whose they are, and are words a question may well need. */
const ANYBODY = new Set(['home', 'work', 'school', 'gym', 'office', 'shop', 'shops', 'cafe', 'park', 'pool', 'station', 'library', 'church', 'club']);
const ORGANISATIONS = ['organisation', 'organization', 'company', 'team', 'committee', 'community', 'shadow_board'];

async function people(): Promise<string[]> {
  const res = await db.execute(sql`SELECT e.name, e.aliases FROM intel_entities e JOIN intel_entity_types t ON t.id = e.type_id WHERE lower(t.name) = 'person' AND e.merged_into_id IS NULL AND ${spaceIn(sql.raw('e.space_id'), OWNER_INTEL_SCOPE)}`);
  // What they are called as well as their full name.
  return [...new Set((res.rows as Array<{ name: string; aliases: string[] | null }>).flatMap((r) => [r.name, ...(r.aliases ?? [])]))];
}

async function places(): Promise<string[]> {
  const rows = await db.select({ label: daydreamPlaces.label }).from(daydreamPlaces).where(isNotNull(daydreamPlaces.label));
  return rows.map((r) => r.label!.trim()).filter((n) => !ANYBODY.has(n.toLowerCase()));
}

/** Where he works and what he belongs to: organisations tied to his own entry in the graph, when he has said which that is. */
async function organisations(): Promise<string[]> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, 'intel.owner_entity')).limit(1);
  const id = (row?.value as { id?: unknown } | undefined)?.id;
  if (typeof id !== 'string' || !id) return [];
  const res = await db.execute(sql`
    SELECT o.name, o.aliases FROM intel_relationships r
      JOIN intel_entities o ON o.id = CASE WHEN r.source_entity_id = ${id} THEN r.target_entity_id ELSE r.source_entity_id END
      JOIN intel_entity_types t ON t.id = o.type_id
     WHERE (r.source_entity_id = ${id} OR r.target_entity_id = ${id}) AND o.merged_into_id IS NULL
       AND ${spaceIn(sql.raw('o.space_id'), OWNER_INTEL_SCOPE)}
       AND lower(t.name) IN (${sql.join(ORGANISATIONS.map((n) => sql`${n}`), sql`, `)})`);
  // Its short names as well: what he calls it is seldom its full name.
  return [...new Set((res.rows as Array<{ name: string; aliases: string[] | null }>).flatMap((r) => [r.name, ...(r.aliases ?? [])]))];
}

const DAY_MS = 86_400_000;
/** Days read at a time. A read gives a hundred entries at most, so a full stretch is halved until it fits. */
const STRETCH_DAYS = 91;

async function diaryBetween(from: number, to: number): Promise<RawCalendarEvent[]> {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const read = await readCalendar({ dateRangeStart: day(from), dateRangeEnd: day(to) });
  if (!read.available || read.partial) throw new Error(`the diary could not be read whole: ${read.error ?? 'a calendar did not answer'}`);
  if (!read.truncated) return [...read.events, ...read.hidden];
  const days = Math.round((to - from) / DAY_MS);
  if (days <= 1) throw new Error('the diary could not be read whole: too much on one day');
  const middle = from + Math.floor(days / 2) * DAY_MS;
  return [...(await diaryBetween(from, middle)), ...(await diaryBetween(middle, to))];
}

/** What jkai itself has put in the diary for a plan: its own words for the very thing being asked about. */
async function itsOwnTitles(): Promise<Set<string>> {
  const rows = await db
    .select({ args: jkaiAct.args })
    .from(jkaiAct)
    .where(and(eq(jkaiAct.tool, 'apple_calendar_create'), eq(jkaiAct.state, 'done'), isNotNull(jkaiAct.planId)));
  return new Set(rows.map((r) => (r.args as { title?: unknown } | undefined)?.title).filter((t): t is string => typeof t === 'string').map((t) => t.trim()));
}

/**
 * Diary titles of more than one word, and the name of where each thing is, a year
 * ahead and half a year back, excluded entries too. One word alone is too often the very thing being asked about.
 */
async function diaryNames(now = Date.now()): Promise<string[]> {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const events: RawCalendarEvent[] = [];
  // One stretch after another: the diary is somebody else's server.
  for (let from = today - 180 * DAY_MS, end = today + 365 * DAY_MS; from < end; from += STRETCH_DAYS * DAY_MS) {
    events.push(...(await diaryBetween(from, Math.min(from + STRETCH_DAYS * DAY_MS, end))));
  }
  const own = await itsOwnTitles();
  // What comes after the first comma of a place is its address, down to a town or a country anybody may ask about.
  const names = events.flatMap((e) => [own.has(e.title.trim()) ? '' : e.title, (e.location ?? '').split(/[,\n]/)[0]]);
  return [...new Set(names.map((n) => n.trim()).filter((n) => /\s/.test(n)))];
}

export async function his(): Promise<His> {
  const [names, at, orgs, diary] = await Promise.all([people(), places(), organisations(), diaryNames()]);
  // Longest first, so a name inside a longer one does not break it up.
  return { people: names, named: [...new Set([...at, ...orgs, ...diary])].sort((a, b) => b.length - a.length) };
}
