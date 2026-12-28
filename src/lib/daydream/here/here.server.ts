// src/lib/daydream/here/here.server.ts
//
// Where he is, what is there, what he holds, and telling him (`here.ts` has the
// rules). OWNER ONLY: his own phone, his own email, his own notification.
//
// Nothing about where he is leaves the site. The shops at a place come from the
// map kept by the nightly build (`home/presence/venues.server.ts`), so a place
// with no map yet is only the shop it is named after. The model is given the
// place's name and the emails, never a position.

import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamPlaces, daydreamThoughts, daydreamTrail, sourceBacklog } from '$lib/db/schema';
import { getLLMClient } from '$lib/llm/client';
import { runToolLoop } from '$lib/llm/tool-loop';
import { loadPlaceTypes } from '$lib/home/presence/place-types.server';
import { VENUES_KEY } from '$lib/home/presence/venues.server';
import { getSetting } from '$lib/server/models/settings';
import { resolveDaydreamReviewModel } from '$lib/server/models/workload-settings';
import { notifyOwner } from '$lib/server/notify';
import { loadVotes } from '../joined/joined.server';
import { JOINED_EVIDENCE_KIND, STREAM_LABEL, WORTH_EVIDENCE_KIND, datesInWords } from '../joined/shape';
import type { Trace } from '../joined/traces';
import { barFor } from '../joined/worth';
import { sourceHref, type BacklogItem } from '../mail-room';
import { COLUMNS, read, toItem } from '../mail-room.server';
import { localDay } from '../features/build';
import { loadTraces } from '../joined/traces.server';
import type { LookGroup } from '../looks';
import { DAYDREAM_CHANNELS, noteHref } from '../think/notes';
import { dayToStored } from '../think/shelf';
import { RING_HERE } from '../think/ring';
import { SUBJECT_EVIDENCE_KIND, modelSubjectKey } from '../think/subjects';
import { persistCandidates } from '../thought-store';
import { DEFAULT_SUBJECT } from '../types';
import { wholeEmail } from '../whole-email.server';
import {
  FRESH_MINS, HOLDS_SQL, OWN_HOME, STAY_MINS, herePrompt, hold, isOut, matches, mayRing, moving, noteHere, owed, readState, readVerdicts, readable, shopsAt, stayAt, worthHere,
  type HerePlace, type HereState, type Match, type Verdict,
} from './here';
import { THERE, VISIT_GAP_DAYS, bearsOn, worthALook, type Visit } from './visit';

const KEY = 'daydream.here';
const TIMEOUT_MS = 60_000;
/** How far back an email can be and still hold something. */
const HELD_DAYS = 200;

export async function loadHereState(): Promise<HereState> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
  return readState(row?.value);
}
export async function saveHereState(value: HereState): Promise<void> {
  await db.insert(appSettings).values({ key: KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

export interface At {
  place: HerePlace;
  /** He gave it its name. Any other is the address a map gave the spot. */
  named: boolean;
  /** When he got there. Null while he is on his way. */
  since: Date | null;
  /** When he should be there, while he is on his way. */
  arriving: Date | null;
}

export interface Here extends At {
  found: Match[];
  /** How many shops the place is known to have. */
  shops: number;
}

/** Where he has settled, if a look is owed there. Cheap: it runs every two minutes. `want`: what the Schedule page has it do. */
export async function whereHeIs(now: Date, state: HereState, want: { settled: number | null; heading: boolean } = { settled: STAY_MINS, heading: true }): Promise<At | null> {
  const fixes = await db
    .select({ ts: daydreamTrail.ts, lat: daydreamTrail.lat, lon: daydreamTrail.lon, accuracyM: daydreamTrail.accuracyM, readingAgeS: daydreamTrail.readingAgeS, speedKmh: daydreamTrail.speedKmh })
    .from(daydreamTrail)
    .where(and(eq(daydreamTrail.subject, DEFAULT_SUBJECT), gte(daydreamTrail.ts, new Date(+now - (3 * FRESH_MINS + (want.settled ?? 0)) * 60_000)), isNotNull(daydreamTrail.lat)))
    .orderBy(desc(daydreamTrail.ts)).limit(600);
  if (!fixes.length) return null;
  const rows = await db
    .select({ id: daydreamPlaces.id, label: daydreamPlaces.label, guess: daydreamPlaces.suggestedLabel, kind: daydreamPlaces.kind, lat: daydreamPlaces.lat, lon: daydreamPlaces.lon, radiusM: daydreamPlaces.radiusM })
    .from(daydreamPlaces).where(eq(daydreamPlaces.status, 'active'));
  // A home nobody has named otherwise is his own; "Grandparents" is a home he goes to.
  const own = (r: (typeof rows)[number]) => r.kind === 'home' && (!r.label?.trim() || /^home$/i.test(r.label.trim()));
  const places = rows.map((r) => ({ id: r.id, name: r.label?.trim() || r.guess?.trim() || '', kind: own(r) ? OWN_HOME : r.kind, lat: r.lat, lon: r.lon, radiusM: r.radiusM }));
  const stay = stayAt(fixes, places, now, want.settled ?? STAY_MINS);
  const going = stay ? (want.settled === null ? null : { ...stay, arriving: null }) : want.heading && moving(fixes[0]) ? await goingTo(places, now) : null;
  const at: At | null = going && { ...going, named: rows.some((r) => r.id === going.place.id && !!r.label?.trim()) };
  return at?.place.name && owed(state, at.place.id, localDay(now)) ? at : null;
}

/** Where the road he is on usually takes him: the family page's own estimate, which says nothing until it is sure of one. */
async function goingTo(places: readonly HerePlace[], now: Date): Promise<Omit<At, 'named'> | null> {
  const { loadPresenceInsights } = await import('$lib/home/presence/insights.server');
  // Asked for exactly as the household tick asks, so its answer is reused.
  const next = (await loadPresenceInsights({ kind: 'owner' }, 28)).arrivals.find((a) => a.subject === DEFAULT_SUBJECT);
  const place = next && places.find((p) => p.id === next.toId);
  return place && isOut(place) && +new Date(next.latest) > +now ? { place, since: null, arriving: new Date(next.eta) } : null;
}

/** The shops there, and the emails that may hold something for one of them. No model. */
export async function whatHeHolds(at: At, state: HereState, now: Date): Promise<Here> {
  const [venues, types] = await Promise.all([
    getSetting<Record<string, { pois?: Array<{ name: string; type: string }> }>>(VENUES_KEY).catch(() => null),
    loadPlaceTypes(),
  ]);
  const shops = shopsAt([at.place.name, types[at.place.id]?.name], venues?.[at.place.id]?.pois ?? []);
  const rows = await db.select(COLUMNS).from(sourceBacklog)
    .where(and(read(), eq(sourceBacklog.source, 'gmail'), gte(sourceBacklog.observedAt, new Date(+now - HELD_DAYS * 86_400_000)), sql`concat(${sourceBacklog.title}, ' ', ${sourceBacklog.facts}->>'summary') ~* ${HOLDS_SQL}`))
    .orderBy(desc(sourceBacklog.observedAt)).limit(6000);
  return { ...at, shops: shops.size, found: matches(rows.map(toItem), shops, localDay(now), new Set(Object.keys(state.read))) };
}

export interface HereResult {
  /** False when the model gave no answer to read: it is tried once more. */
  done: boolean;
  /** Emails that need no second reading. */
  settled: string[];
  /** Emails opened. */
  opened: number;
  notes: number;
  rang: boolean;
  /** What was left out, and why, for the pulse. */
  left: string[];
  /** Each email read and what came of it, for the Engine page. */
  looked: LookGroup[];
  tokens: { prompt: number; completion: number };
}

/** Read the few emails whole, and tell him about the best of what holds. */
export async function tellHim(here: Here, state: HereState, now: Date, mayTell = true): Promise<HereResult> {
  const today = localDay(now);
  const out: HereResult = { done: true, settled: [], opened: 0, notes: 0, rang: false, left: [], looked: [], tokens: { prompt: 0, completion: 0 } };
  const texts = await Promise.all(here.found.map((m) => wholeEmail(m.item, { maxChars: 12_000 }).catch(() => null)));
  // One that cannot be opened is not guessed at from its summary.
  const emails = here.found.flatMap((m, i) => (texts[i] ? [{ m, text: readable(texts[i]!) }] : []));
  out.opened = emails.length;
  if (!emails.length) return { ...out, done: false, left: ['none of the emails could be opened'] };

  const { client, model } = await getLLMClient(await resolveDaydreamReviewModel());
  const when = now.toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const loop = await runToolLoop({
    client, model, maxRounds: 1, temperature: 0.1, maxTokens: 1800, activity: 'daydream-review', timeoutMs: TIMEOUT_MS,
    messages: [
      { role: 'system', content: herePrompt({ place: here.place.name, onTheWay: !!here.arriving, now: when, emails: emails.map((e) => ({ shop: e.m.shop, text: e.text })) }) },
      { role: 'user', content: 'The JSON object, please.' },
    ],
    execute: async () => 'No tools here. Reply with the JSON object.',
  });
  out.tokens = { prompt: loop.usage.prompt, completion: loop.usage.completion };
  const verdicts = readVerdicts(loop.reply, emails.length);
  if (!verdicts) return { ...out, done: false, left: ['no answer that could be read'] };

  const bar = barFor('money', await loadVotes(now).catch(() => ({})));
  const good: Array<{ m: Match; v: Verdict; worth: number }> = [];
  const record = (m: Match, came: LookGroup['came'], why: string, worth?: number) => out.looked.push({
    key: `email:${m.item.id}`, title: `${m.shop} at ${here.place.name}`, because: [`${m.shop} is at ${here.place.name}`], promise: THERE, points: THERE_POINTS, came, why, ...(worth ? { worth, bar, stake: 'money' } : {}),
    parts: [{ stream: STREAM_LABEL.place, title: here.place.name }, { stream: STREAM_LABEL.email, title: titleOf(m.item, m.shop) }],
  });
  const leave = (m: Match, why: string, worth?: number) => { out.left.push(`${m.shop}: ${why}`); record(m, 'passed', why, worth); };
  for (const v of verdicts) {
    const { m, text } = emails[v.n - 1];
    if (v.use !== 'yes') {
      // Good on another day is read again on another day.
      if (v.use === 'no') out.settled.push(m.item.id);
      leave(m, v.use === 'no' ? 'nothing to use there' : 'not today');
      continue;
    }
    const held = hold(v, text, today);
    const worth = held.ok ? worthHere(held.verdict, today) : 0;
    if (!held.ok) leave(m, held.why);
    else if (worth < bar) leave(m, `worth ${worth}, under ${bar}`, worth);
    else if (good.some((g) => g.m.key === m.key)) leave(m, 'a better one from the same shop', worth);
    else good.push({ m, v: held.verdict, worth });
  }
  good.sort((a, b) => b.worth - a.worth);
  for (const [i, g] of good.slice(0, 2).entries()) {
    const id = await store(here, g, now);
    if (!id) continue;
    out.settled.push(g.m.item.id);
    out.notes++;
    record(g.m, 'note', g.v.why, g.worth);
    // One ring a stop. The other is on the page.
    const ring = i === 0 && mayTell && mayRing(state, today);
    if (ring) out.rang = await raise(id, now);
    else await db.update(daydreamThoughts).set({ status: 'suppressed', channel: 'silent', suppressedReason: 'feed_only: one at a time', updatedAt: now }).where(eq(daydreamThoughts.id, id));
  }
  return out;
}

/** The chart splits a join's promise five ways. Here it is all one thing: he is there. */
export const THERE_POINTS = { recent: 0, date: 0, ask: 0, stake: 0, fit: THERE };

const part = (id: string, title: string, href: string | null) => ({ kind: JOINED_EVIDENCE_KIND, id, note: JSON.stringify({ title, href, quiet: false }) });
const titleOf = (i: BacklogItem, shop: string) => i.title?.replace(/\s+/g, ' ').trim().slice(0, 120) || `An email from ${shop}`;

/** Written as a join (`joined/shape.ts`), so his yes and no move the same bar. Null when it was not new. */
async function store(here: Here, g: { m: Match; v: Verdict; worth: number }, now: Date): Promise<string | null> {
  const today = localDay(now);
  const { title, body } = noteHere(g.m.shop, here.place.name, g.v, today, !!here.arriving);
  const subject = modelSubjectKey(`merchant:${g.m.shop}`);
  const dedupeKey = `here:${g.m.item.id}`;
  const saved = await persistCandidates([{
    kind: 'think_suggest', title, explanation: body, rawScore: g.worth / 100, components: { worth: g.worth }, placeId: here.place.id, dedupeKey, proposedActions: [],
    evidence: [
      { kind: WORTH_EVIDENCE_KIND, id: `money:${g.worth}`, note: g.v.why },
      part(`place:${here.place.id}`, here.place.name, '/home/people/places'),
      part(`email:${g.m.item.id}`, titleOf(g.m.item, g.m.shop), sourceHref(g.m.item)),
      ...(subject ? [{ kind: SUBJECT_EVIDENCE_KIND, id: subject.key, note: 'subject' }] : []),
    ],
  }], { runId: `here-${+now}`, now, revisions: new Set([dedupeKey]) });
  if (!saved.createdKeys.length) return null;
  // Of use while he is there, so it is past its date tomorrow.
  const [row] = await db.update(daydreamThoughts).set({ narrative: body, verified: true, relevantUntil: dayToStored(today), updatedAt: now })
    .where(and(eq(daydreamThoughts.dedupeKey, dedupeKey), eq(daydreamThoughts.status, 'new'))).returning({ id: daydreamThoughts.id });
  return row?.id ?? null;
}

async function raise(id: string, now: Date): Promise<boolean> {
  const [row] = await db.select({ title: daydreamThoughts.title, narrative: daydreamThoughts.narrative, key: daydreamThoughts.dedupeKey, kind: daydreamThoughts.kind }).from(daydreamThoughts).where(eq(daydreamThoughts.id, id)).limit(1);
  const sent = await notifyOwner({ category: 'daydream', title: row.title, body: row.narrative ?? row.title, url: noteHref(id), dedupeKey: row.key, channels: DAYDREAM_CHANNELS, data: { thoughtId: id, kind: row.kind, ...RING_HERE } });
  await db.update(daydreamThoughts)
    .set(sent.raised ? { status: 'delivered', channel: 'push', deliveredAt: now, updatedAt: now } : { status: 'suppressed', channel: 'silent', suppressedReason: `notify: ${sent.reason ?? 'not raised'}`, updatedAt: now })
    .where(eq(daydreamThoughts.id, id));
  return sent.raised;
}


// ── Anywhere else he goes ───────────────────────────────────────────────────

const clock = (d: Date) => d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });

/** The visit, and what he holds that may bear on it. Null when it is not worth a cycle. No model. */
export async function visitTo(at: At, state: HereState, now: Date): Promise<{ visit: Visit; found: Trace[] } | null> {
  const today = localDay(now);
  const last = state.visited[at.place.id];
  if (last && Date.parse(today) - Date.parse(last) < VISIT_GAP_DAYS * 86_400_000) return null;
  const day = sql<string>`(${daydreamTrail.ts} AT TIME ZONE 'Europe/London')::date::text`;
  const [types, rows, { traces }] = await Promise.all([
    loadPlaceTypes(),
    db.selectDistinct({ day }).from(daydreamTrail).where(and(eq(daydreamTrail.subject, DEFAULT_SUBJECT), eq(daydreamTrail.placeId, at.place.id), gte(daydreamTrail.ts, new Date(+now - 90 * 86_400_000)))),
    loadTraces(now),
  ]);
  const type = types[at.place.id];
  const visit: Visit = {
    id: at.place.id, name: at.place.name, kind: type?.type || at.place.kind, people: at.named && (at.place.kind === 'home' || type?.category === 'homes'),
    arriving: at.arriving ? clock(at.arriving) : null, since: at.since ? clock(at.since) : null, days: rows.map((r) => r.day).filter((d) => d < today).sort(),
  };
  const found = bearsOn(traces, visit, today);
  return worthALook(visit, found, today) ? { visit, found } : null;
}

export const partsOf = (v: Visit, found: readonly Trace[]) => [{ stream: STREAM_LABEL.place, title: v.name }, ...found.map((t) => ({ stream: STREAM_LABEL[t.stream], title: datesInWords(t.title) }))];
