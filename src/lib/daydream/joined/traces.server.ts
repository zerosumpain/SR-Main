// src/lib/daydream/joined/traces.server.ts
//
// Reading every stream into traces (`traces.ts`). OWNER ONLY, each scoped in its
// query: a member's mail, threads and recordings are theirs. Facts and titles,
// never a body. A stream that cannot be read is named and the rest stand.

import { and, desc, eq, gte, ilike, inArray, isNotNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/db';
import { activities, capture, conversations, daydreamPlaces, daydreamTrail, orchestratorChats, researchSessions, sourceBacklog, trip } from '$lib/db/schema';
import { notDaydreams, ownerThread } from '$lib/jkai/owner-threads';
import { getFromExtracted } from '$lib/server/extracted-app';
import { familyCalendar } from '../family-calendar.server';
import { COLUMNS, read, toItem } from '../mail-room.server';
import { familyTraces } from './family';
import { gotToOf, gotToWords } from '../mulling.server';
import { newestOfEach } from '../repeats';
import { DEFAULT_SUBJECT, errMsg } from '../types';
import { activityTrace, calendarTrace, chatTrace, fileTrace, mailTrace, placeTrace, recordingTrace, researchTrace, tripTrace, type FileFacts, type Trace } from './traces';
import type { Stream } from './shape';

const DAY = 86_400_000;
const GIVE_UP_MS = 6000;
/** Mail that points nowhere ahead stops being news. */
const MAIL_DAYS = 30;
const MAIL_MAX = 900;
/** £500: a thing worth naming on a policy. */
const BIG_MINOR = 50_000;
const BACKGROUND_MAX = 200;

export interface Traces {
  traces: Trace[];
  /** Streams that could not be read. */
  missing: Stream[];
}

const like = (w: string) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const all = (xs: Array<Trace | null>): Trace[] => xs.filter((t): t is Trace => !!t);

/** Recent mail, and older mail with a day still ahead. */
async function mail(now: Date): Promise<Trace[]> {
  const today = now.toISOString().slice(0, 10);
  const ahead = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${sourceBacklog.facts}->'dates') = 'array' THEN ${sourceBacklog.facts}->'dates' ELSE '[]'::jsonb END) d WHERE d->>'date' >= ${today})`;
  const rows = await db.select(COLUMNS).from(sourceBacklog).where(and(
    read(), eq(sourceBacklog.source, 'gmail'),
    // A small firm answers him from info@, which reads as bulk, and with a price in it, which reads as an offer.
    or(sql`${sourceBacklog.facts} ->> 'sentTo' = 'reply'`, and(sql`${sourceBacklog.kind} IS DISTINCT FROM 'bulk'`, sql`coalesce(${sourceBacklog.category}, '') NOT IN ('newsletter', 'offer')`)),
    sql`${sourceBacklog.facts} ->> 'doneAt' IS NULL`,
    or(gte(sourceBacklog.observedAt, new Date(now.getTime() - MAIL_DAYS * DAY)), and(gte(sourceBacklog.observedAt, new Date(now.getTime() - 400 * DAY)), ahead)),
  )).orderBy(desc(sourceBacklog.observedAt)).limit(MAIL_MAX);
  return all(newestOfEach(rows.map(toItem), (i) => i).rows.map(mailTrace));
}

/** What he bought and renewed in the last year or so: read only to answer something new (`answers.ts`). */
async function longAgo(now: Date): Promise<Trace[]> {
  const big = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${sourceBacklog.facts}->'amounts') = 'array' THEN ${sourceBacklog.facts}->'amounts' ELSE '[]'::jsonb END) a WHERE jsonb_typeof(a->'minor') = 'number' AND (a->>'minor')::numeric >= ${BIG_MINOR})`;
  const rows = await db.select(COLUMNS).from(sourceBacklog).where(and(
    read(), eq(sourceBacklog.source, 'gmail'), sql`${sourceBacklog.kind} IS DISTINCT FROM 'bulk'`,
    lt(sourceBacklog.observedAt, new Date(now.getTime() - MAIL_DAYS * DAY)), gte(sourceBacklog.observedAt, new Date(now.getTime() - 430 * DAY)),
    or(eq(sourceBacklog.category, 'renewal'), and(inArray(sourceBacklog.category, ['receipt', 'delivery']), big)),
  )).orderBy(desc(sourceBacklog.observedAt)).limit(BACKGROUND_MAX);
  return all(rows.map((r) => mailTrace(toItem(r)))).map((t) => ({ ...t, background: true as const }));
}

/** Any email that says all of it, however old. */
async function mailSaying(words: readonly string[]): Promise<Trace[]> {
  const says = words.map((w): SQL => sql`(coalesce(${sourceBacklog.title}, '') || ' ' || coalesce(${sourceBacklog.senderDomain}, '') || ' ' || ${sourceBacklog.facts}::text) ILIKE ${like(w)}`);
  const rows = await db.select(COLUMNS).from(sourceBacklog).where(and(read(), eq(sourceBacklog.source, 'gmail'), ...says)).orderBy(desc(sourceBacklog.observedAt)).limit(40);
  return all(rows.map((r) => mailTrace(toItem(r))));
}

const calendar = async (): Promise<Trace[]> => all((await familyCalendar()).map(calendarTrace));

const files = async (): Promise<Trace[]> => (await getFromExtracted<{ files: FileFacts[] }>('drive', '/api/files/facts', { timeoutMs: GIVE_UP_MS })).files.map(fileTrace);

const trips = async (): Promise<Trace[]> =>
  (await db.select({ id: trip.id, title: trip.title, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate, status: trip.status }).from(trip)).map(tripTrace);

/** His threads, with the first thing he said in each. */
async function chats(since: Date, words: readonly string[] = []): Promise<Trace[]> {
  const opening = sql<string | null>`(SELECT left(o.content, 400) FROM ${orchestratorChats} o WHERE o.conversation_id = ${conversations}.id AND o.role = 'user' AND o.metadata->'heartbeat' IS NULL ORDER BY o.created_at LIMIT 1)`;
  const rows = await db.select({ id: conversations.id, title: conversations.title, at: conversations.updatedAt, opening, gotTo: gotToOf }).from(conversations)
    .where(and(ownerThread, notDaydreams, gte(conversations.updatedAt, since), ...words.map((w) => or(ilike(conversations.title, like(w)), sql`${opening} ILIKE ${like(w)}`))))
    .orderBy(desc(conversations.updatedAt)).limit(120);
  return rows.map((r) => chatTrace({ id: r.id, title: r.title ?? '', opening: r.opening ?? '', gotTo: gotToWords(r.gotTo), at: r.at.toISOString() }));
}

async function research(since: Date): Promise<Trace[]> {
  const rows = await db.select({ id: researchSessions.id, topic: researchSessions.topic, status: researchSessions.status, at: researchSessions.createdAt }).from(researchSessions)
    .where(and(eq(researchSessions.principalId, 'owner'), gte(researchSessions.createdAt, since))).orderBy(desc(researchSessions.createdAt)).limit(100);
  return rows.map((r) => researchTrace({ ...r, at: r.at.toISOString() }));
}

async function outings(since: Date): Promise<Trace[]> {
  const rows = await db.select().from(activities).where(gte(activities.startDate, Math.floor(since.getTime() / 1000))).orderBy(desc(activities.startDate)).limit(200);
  return rows.map((a) => activityTrace({ id: a.id, name: a.name, type: a.typeOverride ?? a.activityType, at: new Date(a.startDate * 1000).toISOString(), distanceM: a.distanceM, durationS: a.durationS }));
}

/** Named places his own phone was at. Home is where he always is. */
async function places(since: Date): Promise<Trace[]> {
  const day = sql<string>`(${daydreamTrail.ts} AT TIME ZONE 'Europe/London')::date::text`;
  const rows = await db.selectDistinct({ id: daydreamPlaces.id, label: daydreamPlaces.label, kind: daydreamPlaces.kind, day }).from(daydreamTrail)
    .innerJoin(daydreamPlaces, eq(daydreamPlaces.id, daydreamTrail.placeId))
    .where(and(eq(daydreamTrail.subject, DEFAULT_SUBJECT), gte(daydreamTrail.ts, since), isNotNull(daydreamPlaces.label), ne(daydreamPlaces.kind, 'home')));
  const by = new Map<string, { id: string; label: string; kind: string; days: string[] }>();
  for (const r of rows) {
    const p = by.get(r.id) ?? { id: r.id, label: r.label!, kind: r.kind, days: [] };
    p.days.push(r.day);
    by.set(r.id, p);
  }
  return all([...by.values()].map(placeTrace));
}

/** The household's own movement: what was out of the ordinary lately, and what they usually do in the week ahead. Everyone sharing now, and nobody else. */
async function family(now: Date): Promise<Trace[]> {
  const [{ loadLog, loadAhead }, { localClock }] = await Promise.all([import('$lib/home/presence/trip-log.server'), import('$lib/home/presence/forecast')]);
  const today = localClock(now).date;
  const [log, ahead] = await Promise.all([loadLog(localClock(now.getTime() - 90 * DAY).date, today, now), loadAhead(now)]);
  return familyTraces({ trips: log.trips, ahead: ahead?.days ?? [], names: Object.fromEntries(log.people.map((p) => [p.subject, p.name])), places: log.places, owner: DEFAULT_SUBJECT }, today);
}

async function recordings(since: Date): Promise<Trace[]> {
  const rows = await db.select({ id: capture.id, title: capture.title, summary: capture.summary, place: capture.place, entities: capture.entities, at: capture.startedAt }).from(capture)
    .where(and(eq(capture.spaceId, 'owner'), eq(capture.status, 'ready'), gte(capture.startedAt, since))).orderBy(desc(capture.startedAt)).limit(60);
  const name = (v: unknown): string | null => (v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string' ? (v as { name: string }).name : null);
  return rows.map((r) => recordingTrace({ id: r.id, title: r.title ?? '', summary: r.summary ?? '', place: name(r.place), names: r.entities.map(name).filter((n): n is string => !!n), at: r.at.toISOString() }));
}

async function gather(reads: Array<[Stream, Promise<Trace[]>]>): Promise<Traces> {
  const missing: Stream[] = [];
  const got = await Promise.all(reads.map(async ([stream, p]) => {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer in time')), GIVE_UP_MS); });
    try {
      return await Promise.race([p, late]);
    } catch (err) {
      console.error(`[joined] ${stream} not read:`, errMsg(err));
      missing.push(stream);
      return [];
    } finally {
      clearTimeout(timer!);
    }
  }));
  // A repeating diary entry is one ref on one day; the same day twice is one thing. What is read last stands.
  return { traces: [...new Map(got.flat().map((t) => [t.ref, t])).values()], missing: [...new Set(missing)] };
}

const back = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

/** What a cycle looks across: lately, and whatever is still ahead. `answers`: and what he bought or renewed long ago, marked as background. */
export const loadTraces = (now: Date, opts: { answers?: boolean } = {}): Promise<Traces> =>
  gather([
    ...(opts.answers ? [['email', longAgo(now)] as [Stream, Promise<Trace[]>]] : []), ['email', mail(now)], ['calendar', calendar()], ['file', files()], ['trip', trips()], ['chat', chats(back(now, 30))],
    ['research', research(back(now, 90))], ['activity', outings(back(now, 14))], ['place', places(back(now, 14))], ['family', family(now)], ['recording', recordings(back(now, 60))],
  ]);

/** What a search looks across: two years of anything that could say these words. */
export const loadTracesFor = (words: readonly string[], now: Date): Promise<Traces> =>
  gather([
    ['email', mailSaying(words)], ['calendar', calendar()], ['file', files()], ['trip', trips()], ['chat', chats(back(now, 730), words)],
    ['research', research(back(now, 730))], ['activity', outings(back(now, 90))], ['place', places(back(now, 90))], ['family', family(now)], ['recording', recordings(back(now, 730))],
  ]);
