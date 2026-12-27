// src/lib/home-check/claims.server.ts
//
// What every page under /home says, as short plain lines jkai can check. Each
// source is read on its own: one that is down is `missing`, and the checks it
// had stand until it is back. OWNER ONLY: it reads the whole household.
//
// `same` is what has to change for a line to be looked at again. A temperature
// that moved half a degree is the same line.

import { houseSummary, searchUtterances } from '$lib/alexa/store.server';
import { loadItems } from '$lib/family/backlog.server';
import { readDevices } from '$lib/home/devices.server';
import { activityNotes, activityOf } from '$lib/home/presence/activity';
import { idOf, saysOf, type Screen } from '$lib/home/presence/checked';
import { localClock } from '$lib/home/presence/forecast';
import { readDigest } from '$lib/home/presence/forecast-digest.server';
import { loadForecast } from '$lib/home/presence/forecast.server';
import { loadHousehold } from '$lib/home/presence/household';
import { categoryLabel, type Category } from '$lib/home/presence/patterns';
import { readPatterns } from '$lib/home/presence/patterns.server';
import { listPanelPlaces } from '$lib/home/presence/places';
import type { How } from '$lib/home/presence/moves';
import { loadAhead, loadLog } from '$lib/home/presence/trip-log.server';
import { errMsg } from '$lib/home/presence/types';
import { rankOffers } from '$lib/wishlist/sweep.server';
import { listItems, listOffers } from '$lib/wishlist/store.server';
import type { Claim } from './ask';

const DAY = 86_400_000;
const TRIP_DAYS = 2;
const LIST_MAX = 20;
const PLACES_MAX = 60;
/** Fainter than this is a bar on a chart, and nothing is said of it. */
const SAID = 0.35;
const LOW_BATTERY = 20;
/** Saved without a kind, which is not something the page claims. */
const VAGUE = new Set(['other', 'unknown']);

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const at = (t: string | number | Date) => fmt.format(new Date(t));
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const HOW: Record<How, string> = { walk: 'on foot', active: 'on foot or by bike', vehicle: 'by car or train' };

/** The pages each source speaks on. */
export const SPEAKS: Record<string, Screen[]> = {
  where: ['now', 'people'], next: ['now', 'people'], watch: ['now', 'people'], agenda: ['people'], change: ['now', 'people', 'patterns'], finding: ['patterns'], ahead: ['patterns'], lapsed: ['patterns'],
  activity: ['patterns'], trip: ['trips', 'patterns'], place: ['places'], echo: ['echoes', 'now'], voice: ['voice', 'now'], device: ['devices', 'now'], battery: ['devices'], wish: ['wishlist'], backlog: ['backlog'],
};

export interface ClaimsRead { claims: Claim[]; /** Screens whose source did not answer: what was said of them stands. */ missing: Array<{ prefix: string; error: string }> }

export async function loadClaims(now: Date, names: Readonly<Record<string, string>>, children: ReadonlySet<string>): Promise<ClaimsRead> {
  const today = localClock(now).date, back = (n: number) => localClock(+now - n * DAY).date, nameOf = (s: string) => names[s] ?? s;
  const claims: Claim[] = [], missing: ClaimsRead['missing'] = [];
  const add = (id: string, screens: Screen[], text: string, same?: string) => claims.push({ id, screens, text: text.replace(/\s+/g, ' ').trim().slice(0, 400), ...(same == null ? {} : { same }) });
  const source = async (prefixes: string[], read: () => Promise<void>) => {
    try { await read(); } catch (err) { for (const prefix of prefixes) missing.push({ prefix, error: errMsg(err).slice(0, 120) }); }
  };

  const log = loadLog(back(85), today, now);
  log.catch(() => {});
  await Promise.all([
    source(['where'], async () => {
      for (const m of (await loadHousehold()).members) {
        if (m.notSharing) continue;
        const where = m.isHome ? 'at home' : (m.placeLabel ?? (m.distanceHomeKm == null ? 'somewhere unknown' : `out, ${Math.round(m.distanceHomeKm)} km from home`));
        const stale = (m.ageMins ?? 0) > 180;
        add(`where:${m.subject}`, ['now', 'people'], `${nameOf(m.subject)} is ${where}${m.lastSeenAt ? `, by a phone last heard from ${at(m.lastSeenAt)}` : ''}.`, `${where}|${stale}`);
      }
    }),
    source(['next', 'watch', 'agenda'], async () => {
      const read = await loadForecast({ kind: 'owner' }, 28, null, now, true);
      for (const m of read.forecast.next) add(idOf.next(m), ['now', 'people'], `Expected: ${nameOf(m.subject)} from ${m.from} to ${m.to}, leaving about ${at(m.leaveAt)} (${m.days} of ${m.of} days like it).`, `${today}|${m.from}|${m.to}`);
      for (const w of read.forecast.watch) add(`watch:${w.key}`, ['now', 'people'], `Alert: ${w.title}. ${w.detail}`, w.key);
      await source(['agenda'], async () => {
        const { loadAgenda } = await import('$lib/home/presence/agenda.server');
        const agenda = await loadAgenda({ routes: read.insights.routes, live: read.insights.live, homeId: read.homeId, now, routines: read.forecast.routines, cal: read.cal });
        if (!agenda.available) throw new Error(agenda.error ?? 'the calendar did not answer');
        for (const i of agenda.items) add(`agenda:${saysOf(`${i.title}${i.start.slice(0, 10)}`)}`, ['people'], `Coming up: "${i.title}" at ${i.location}, ${at(i.start)}, for ${i.subjects.map(nameOf).join(' and ')}.${i.issue ? ` ${i.issue.text}` : ''}`, `${i.title}|${i.start}|${i.subjects.join()}`);
      });
    }),
    source(['change'], async () => {
      for (const c of (await readDigest())?.changes ?? []) add(idOf.change(c.key), ['now', 'people', 'patterns'], `Changed this fortnight: ${c.title}. ${c.detail}`);
    }),
    source(['finding'], async () => {
      for (const f of (await readPatterns())?.findings ?? []) add(idOf.finding(f.text), ['patterns'], `Over ninety days: ${f.text}`);
    }),
    source(['ahead', 'lapsed'], async () => {
      const [ahead, { places }] = await Promise.all([loadAhead(now, true), log]);
      const what = (e: { what?: string; placeId?: string; category: Category }) => (e.what?.startsWith('kind:') ? categoryLabel(e.category).toLowerCase() : (places[e.placeId ?? e.what ?? '']?.name ?? categoryLabel(e.category).toLowerCase()));
      for (const d of ahead?.days ?? []) for (const e of d.expected) {
        if (e.chance < SAID) continue;
        add(idOf.ahead(e), ['patterns'], `Week ahead: ${nameOf(e.subject)} at ${what(e)} on ${WEEKDAYS[d.weekday]} ${d.date} about ${hhmm(e.arrive)}, ${pct(e.chance)} (${e.went} of the last ${e.of}).${d.off ? ` No school: ${d.off}.` : ''}`, `${e.date}|${what(e)}|${d.off ?? ''}`);
      }
      for (const l of ahead?.lapsed ?? []) add(idOf.lapsed(l), ['patterns'], `Stopped: ${nameOf(l.subject)} used to go to ${what(l)} on ${WEEKDAYS[l.weekday]}s (${l.went} of ${l.of}) and has not for the last ${l.missed}.`);
    }),
    source(['activity', 'trip'], async () => {
      const view = await log;
      for (const p of view.people) {
        const a = activityOf(p.subject, view.days, today, children.has(p.subject));
        for (const text of a ? activityNotes(a) : []) add(`activity:${p.subject}:${saysOf(text)}`, ['patterns'], `${p.name} this week: ${text}`);
      }
      // Everybody in the car made one trip.
      const told = new Set<string>(), recent = view.trips.filter((t) => !t.loop && t.date >= back(TRIP_DAYS - 1) && !t.open).filter((t) => {
        const k = `${t.to}|${[t.subject, ...t.with].sort().join()}|${Math.round(t.start / 1_800_000)}`;
        return !told.has(k) && !!told.add(k);
      }).slice(-LIST_MAX);
      for (const t of recent) add(`trip:${t.id}`, ['trips', 'patterns'], `Trip: ${nameOf(t.subject)} ${HOW[t.how]} from ${t.fromName} to ${t.toName}, ${t.km} km in ${Math.round(t.minutes)} min, left ${at(t.start)}${t.with.length ? `, with ${t.with.map(nameOf).join(' and ')}` : ''}.`);
    }),
    source(['place'], async () => {
      const { places } = await log;
      const named = (await listPanelPlaces()).filter((p) => p.label).sort((a, b) => b.visitCount - a.visitCount).slice(0, PLACES_MAX);
      for (const p of named) { if (!places[p.id]) continue; const counted = categoryLabel(places[p.id].category as Category).toLowerCase(); add(`place:${p.id}`, ['places'], `Place: "${p.label}"${VAGUE.has(p.kind) ? '' : `, saved as "${p.kind}",`} is counted under ${counted}.`); }
    }),
    source(['echo'], async () => {
      const h = await houseSummary({ days: 1 });
      for (const r of h.now) if (r.kind === 'temperature' && r.value != null) add(`echo:${r.device}`, ['echoes', 'now'], `The ${r.device}${r.room ? ` in ${r.room}` : ''} reads ${r.value}°C.`, `${Math.round(r.value / 4)}`);
      for (const p of h.pending) add(`echo:${p.kind}:${p.device}:${p.dueAt}`, ['echoes'], `The ${p.device} holds a ${p.kind} for ${at(p.dueAt)}.`);
    }),
    source(['voice'], async () => {
      for (const u of await searchUtterances({ from: new Date(+now - DAY), limit: LIST_MAX })) if (u.command?.trim()) add(`voice:${u.id}`, ['voice', 'now'], `Said to ${u.device ?? 'an Echo'}: "${u.command.slice(0, 140)}"${u.reply ? `, answered "${u.reply.slice(0, 140)}"` : ''}.`);
    }),
    source(['device', 'battery'], async () => {
      const d = await readDevices();
      for (const i of d.integrations) if (i.verdict !== 'ok' && i.verdict !== 'off') add(`device:${i.id}`, ['devices', 'now'], `${i.title ?? i.label} is ${i.verdict}: ${i.unavailable} of ${i.entities} not answering${i.unavailableNames.length ? ` (${i.unavailableNames.join(', ')})` : ''}.`, `${i.verdict}|${i.unavailableNames.join()}`);
      for (const b of d.batteries) if (b.level < LOW_BATTERY) add(`battery:${b.entityId}`, ['devices'], `${b.name} is at ${b.level}% battery.`, 'low');
    }),
    source(['wish'], async () => {
      const items = (await listItems('owner')).filter((i) => i.status === 'watching').slice(0, LIST_MAX);
      for (const i of items) {
        const best = rankOffers(await listOffers(i.id)).find((o) => o.verdict === 'match');
        add(`wish:${i.id}`, ['wishlist'], `Wish list: "${i.title}"${best ? `, best match "${best.title.slice(0, 120)}" at £${(best.pricePence / 100).toFixed(2)}` : ', nothing found that matches'}.`, `${i.title}|${best?.key ?? ''}`);
      }
    }),
    source(['backlog'], async () => {
      for (const i of (await loadItems(now)).filter((x) => x.status === 'new').slice(0, LIST_MAX)) add(`backlog:${i.id}`, ['backlog'], `Family backlog, ${i.kind}: "${(i.title ?? i.note ?? i.siteName ?? 'untitled').slice(0, 160)}".`);
    }),
  ]);
  const once = new Map<string, Claim>();
  for (const c of claims) if (!once.has(c.id)) once.set(c.id, c);
  return { claims: [...once.values()].sort((a, b) => a.id.localeCompare(b.id)), missing };
}
