// src/lib/owner-data/household.ts
//
// The household's movement and week, as the think loop and chat read it: the
// nightly patterns report (/home/people/patterns), the live forecast
// (/home/people), the weekly digest (what changed, and each person's week of
// health from the app) and the month-by-month history. PURE —
// `household.server.ts` gathers them.
//
// Owner, 2026-11-01: "make all of this rich, new intelligence available to
// daydream, too — so it can consider patterns and forecasts", and then to
// chat, "so that questions about health, comparisons, benchmarks" get
// answered. Two ways in for daydream:
//
//   - a HOUSEHOLD card, seeded beside the situation card, carries TODAY: each person's forecast day, anything
//     that looks off against their routine, and the household's sharpest
//     patterns, so no private cycle plans blind to them;
//   - the `household_patterns` tool carries the DEPTH, a section at a time
//     (every card is cut at CARD_CHARS, so one section per call fits).
//
// Chat registers the same tool (`chat-tools.ts`), beside `household_daily`
// for day-by-day figures. Like the rest of the card: named places only, never
// coordinates.

import { categoryLabel, type PatternsReport, type PersonPattern } from '$lib/home/presence/patterns';
import { WEEKDAYS } from '$lib/home/presence/habits';
import type { FamilyForecast } from '$lib/home/presence/forecast';
import type { Scorecard } from '$lib/home/presence/forecast-eval';
import type { StoredDigest } from '$lib/home/presence/forecast-digest.server';
import { LINK_WORDS, activityNotes, type PersonActivity } from '$lib/home/presence/activity';
import type { LoggedTrip } from '$lib/home/presence/trip-log';
import type { StoredAhead } from '$lib/home/presence/trip-log.server';
import { LIKELY, PARTS, type Expected } from '$lib/home/presence/week-ahead';
import { monthName, type PatternsHistoryView } from '$lib/home/presence/patterns-history';

export const MOVEMENT_SECTIONS = ['summary', 'person', 'forecast', 'steps', 'together', 'habits', 'week', 'months', 'trips', 'ahead', 'activity'] as const;
export type MovementSection = (typeof MOVEMENT_SECTIONS)[number];

export interface MovementInputs {
  report: PatternsReport | null;
  forecast: FamilyForecast | null;
  scorecard: Scorecard | null;
  /** subject → display name, for the forecast (which carries subjects). */
  names: Record<string, string>;
  /** The nightly digest: what changed, and each person's last seven days of health. */
  digest?: StoredDigest | null;
  /** Month by month (the kept history, not the 90-day window). */
  history?: PatternsHistoryView | null;
  /** The journeys of the last week, oldest first. Null: not read. */
  trips?: LoggedTrip[] | null;
  /** The week ahead, from what each person usually does. */
  ahead?: StoredAhead | null;
  activity?: PersonActivity[] | null;
  /** Place id → its name, for the week ahead. */
  placeNames?: Record<string, string>;
  /** Whose card this is: only his own visits to a doctor are on it. */
  owner?: string;
}

const clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hm = (iso: string) => clockFmt.format(new Date(iso));
const pct = (n: number) => `${Math.round(n * 100)}%`;
const num = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('en-GB'));
const nameOf = (m: MovementInputs, s: string) => m.names[s] ?? m.report?.people.find((p) => p.subject === s)?.displayName ?? s;

function routineLine(x: { category: Parameters<typeof categoryLabel>[0]; weekday: number; hits: number; of: number; usual: string; places: string[] }): string {
  return `${categoryLabel(x.category)} on ${WEEKDAYS[x.weekday]}s (${x.hits} of ${x.of}), about ${x.usual}${x.places.length ? ` at ${x.places.slice(0, 2).join(', ')}` : ''}`;
}

/** Each person's rest of today, as the forecast chains it from their routines. */
export function forecastLines(m: MovementInputs): string[] {
  const f = m.forecast;
  if (!f) return [];
  const out: string[] = [];
  for (const d of f.ahead) {
    const steps = d.segments.map((s) =>
      s.kind === 'stay'
        ? `${s.place || 'somewhere known'}${s.open ? ' for the rest of the day' : ` until ${hm(s.to)}`}`
        : `${s.confidence === 'live' ? 'on the way to' : 'then'} ${s.to} (arrive ${hm(s.arriveFrom)}–${hm(s.arriveTo)}${s.confidence === 'emerging' ? ', a newer routine' : ''})`,
    );
    if (steps.length) out.push(`${nameOf(m, d.subject)}: ${steps.join(', ')}.`);
  }
  return out;
}

/** What looks different from someone's own routine right now. */
export function watchLines(m: MovementInputs): string[] {
  return (m.forecast?.watch ?? []).map((w) => `${w.severity === 'alert' ? 'ALERT' : 'Watch'}: ${w.title}${w.detail ? ` — ${w.detail}` : ''}`);
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });
const minsWords = (n: number) => (n < 60 ? `${Math.round(n)} min` : `${Math.floor(n / 60)} h${Math.round(n % 60) ? ` ${Math.round(n % 60)} min` : ''}`);
const HOW = { walk: 'on foot', active: 'on foot or bike', vehicle: 'by car or train' } as const;
/** "Alex, Sam and Jo". */
const listed = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** Where people got to, one line an outing however many went, newest first. Going home is not news. */
export function outingLines(m: MovementInputs, since: number, opts: { max: number; medical: boolean }): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const t of [...(m.trips ?? [])].reverse()) {
    if (t.start < since || t.loop || t.category === 'home' || seen.has(t.id)) continue;
    if (t.category === 'health' && !opts.medical && t.subject !== m.owner) continue;
    // The others on the same journey are said with this one.
    const same = (m.trips ?? []).filter((x) => x.to === t.to && x.from === t.from && Math.abs(x.end - t.end) <= 25 * 60_000 && (x.subject === t.subject ? x.id === t.id : t.with.includes(x.subject)));
    same.forEach((x) => seen.add(x.id));
    seen.add(t.id);
    out.push(`${dayFmt.format(t.end)} ${hm(new Date(t.end).toISOString())}: ${listed([...new Set([t.subject, ...t.with])].map((s) => nameOf(m, s)).sort())} got to ${t.toName} (${categoryLabel(t.category).toLowerCase()}) from ${t.fromName}, ${minsWords(t.minutes - (t.stoppedMins >= 10 ? t.stoppedMins : 0))} ${HOW[t.how]}${t.stoppedMins >= 10 ? ` and ${minsWords(t.stoppedMins)} stopped on the way` : ''}${t.open ? ', still there' : t.stay ? `, stayed ${minsWords(t.stay)}` : ''}`);
    if (out.length >= opts.max) break;
  }
  return out;
}

const partsOut = (o: Record<string, number>) => PARTS.filter((p) => o[p.id] >= LIKELY).map((p) => p.label);
/** One line a day: who is likely to be where. `min`: how likely it has to be to be said. */
export function aheadLines(m: MovementInputs, opts: { person?: string | null; min: number; medical: boolean; school: boolean }): string[] {
  const dayName = (date: string) => dayFmt.format(new Date(`${date}T12:00:00Z`)), all = m.ahead?.days ?? [];
  return all.flatMap((d, i) => {
    const label = dayName(d.date);
    if (d.away) {
      // A week away is one line, and not seven.
      if (all[i - 1]?.away === d.away) return [];
      let j = i;
      while (all[j + 1]?.away === d.away) j++;
      return [`${label}${j > i ? ` to ${dayName(all[j].date)}` : ''}: away (${d.away}); nothing predicted.`];
    }
    const by = new Map<string, Expected[]>();
    for (const e of d.expected) {
      if (e.chance < opts.min || (opts.person && e.subject !== opts.person) || (e.category === 'health' && !opts.medical && e.subject !== m.owner) || (e.category === 'school' && !opts.school)) continue;
      by.set(e.what, [...(by.get(e.what) ?? []), e]);
    }
    const bits = [...by.values()].map((es) => {
      const top = es[0], main = top.places[0], place = main && main.share >= 0.5 ? m.placeNames?.[main.placeId] : null;
      return `${listed(es.map((e) => `${nameOf(m, e.subject)} (${pct(e.chance)}, ${e.went} of ${e.of})`))} at ${top.what.startsWith('kind:') ? `${categoryLabel(top.category).toLowerCase()}${place ? `, usually ${place}` : ''}` : (place ?? categoryLabel(top.category).toLowerCase())} about ${String(Math.floor(top.arrive / 60) % 24).padStart(2, '0')}:${String(top.arrive % 60).padStart(2, '0')}`;
    });
    // The diary first: a plan beats a habit.
    const mine = (s: string) => !opts.person || s === opts.person;
    for (const g of d.gone ?? []) if (mine(g.subject)) bits.unshift(`${nameOf(m, g.subject)} is away (${g.title})`);
    for (const x of d.offWork ?? []) if (mine(x)) bits.unshift(`${nameOf(m, x)} is off work`);
    for (const p of d.plans ?? []) if (!opts.person || !p.who.length || p.who.includes(opts.person)) bits.unshift(`in the diary: ${p.title}${p.who.length ? ` for ${listed(p.who.map((x) => nameOf(m, x)))}` : ''}${p.start == null ? '' : ` at ${String(Math.floor(p.start / 60)).padStart(2, '0')}:${String(p.start % 60).padStart(2, '0')}`}`);
    if (opts.person) { const o = d.out[opts.person], parts = o ? partsOut(o) : []; if (parts.length) bits.push(`likely out in the ${listed(parts)}`); }
    else for (const w of d.empty) bits.push(`house usually empty ${w.from / 60}:00 to ${w.to / 60}:00`);
    return [`${label}${d.off ? ` (${d.off})` : ''}: ${bits.length ? bits.join('; ') : 'no habit strong enough to call'}.`];
  });
}
/** How often the week ahead has been right, so nobody reads a habit as a fact. */
export function aheadScoreLine(m: MovementInputs): string | null {
  const s = m.ahead?.score;
  if (!s) return null;
  const say = (label: string, x: { right: number; of: number }) => (x.of >= 5 ? `${label} ${pct(x.right / x.of)} (${x.of})` : null);
  const bits = [say('out or in by part of the day', s.out.likely), say('school', s.person.school), say('a likely place', s.person.likely), say('a possible one', s.person.possible)].filter(Boolean);
  return bits.length ? `How often this comes true, a week ahead over the last eight: ${bits.join('; ')}.` : null;
}
const lapsedLines = (m: MovementInputs) => (m.ahead?.lapsed ?? []).filter((x) => x.category !== 'health' || x.subject === m.owner).map((x) => `${nameOf(m, x.subject)} used to go to ${m.placeNames?.[x.placeId] ?? categoryLabel(x.category).toLowerCase()} on ${WEEKDAYS[x.weekday]}s (${x.went} of ${x.of}) and has not for the last ${x.missed}`);

/** The few lines the household card carries. Bounded under a card's own cut (`CARD_CHARS`): it is read every cycle. */
export function movementCardLines(m: MovementInputs, limit = 2300): string[] {
  const lines: string[] = [];
  const fc = forecastLines(m);
  lines.push(fc.length ? `Household today (forecast from their routines): ${fc.join(' ')}` : m.forecast ? 'Household today: no forecast day for anyone (places unknown or no routines from where they are).' : 'Household today: the forecast could not be read — unknown, not empty.');
  const watch = watchLines(m);
  if (watch.length) lines.push(`Looks off against routine: ${watch.slice(0, 3).join('; ')}.`);
  const now = m.forecast ? Date.parse(m.forecast.generatedAt) : Date.now();
  const did = outingLines(m, now - 2 * 86_400_000, { max: 7, medical: false });
  if (did.length) lines.push(`What they did (last two days, from the phones): ${did.join('. ')}.`);
  const next = aheadLines(m, { min: 0.5, medical: false, school: false }).filter((l) => !/no habit strong enough/.test(l));
  if (next.length) lines.push(`Likely in the next seven days, from what they usually do and what the family diary says: ${next.join(' ')}${m.ahead?.score.person.likely.of ? ` A place called likely has been right ${pct(m.ahead.score.person.likely.right / m.ahead.score.person.likely.of)} of the time.` : ''}`);
  const stopped = lapsedLines(m);
  if (stopped.length) lines.push(`Seems to have stopped: ${stopped.slice(0, 2).join('; ')}.`);
  const r = m.report;
  if (r) {
    const top = r.findings.slice(0, 5).map((f) => f.text.replace(/\.$/, ''));
    if (top.length) lines.push(`Household patterns (${r.days} days): ${top.join('; ')}. More: household_patterns.`);
  } else {
    lines.push('Household patterns: not built yet.');
  }
  // One budget for the lot, cut at a line.
  const kept: string[] = [];
  let used = 0;
  for (const l of lines) {
    const t = l.length > limit ? `${l.slice(0, limit - 1)}…` : l;
    if (used + t.length > limit && kept.length) break;
    kept.push(t);
    used += t.length;
  }
  return kept;
}

function personBlock(p: PersonPattern, m: MovementInputs): string[] {
  const out = [
    `${p.displayName}: seen ${pct(p.coverage)} of the window; ${pct(p.homeShare)} of seen time at home; ${num(p.awayHours)} h out, ${num(p.travelHours)} h travelling, ${p.trips} journeys (median ${p.medianTrip} min, ${pct(p.activeTripShare)} on foot).`,
    `  First out ${p.firstOut.weekday ?? '—'} weekdays / ${p.firstOut.weekend ?? '—'} weekends; home by ${p.lastHome.weekday ?? '—'} / ${p.lastHome.weekend ?? '—'}. Steadiness ${pct(p.predictability)} (time where they usually are at that hour). Out alone ${pct(p.aloneOutShare)}. ${p.newPlaces} new places in 4 weeks; roams ${p.roamKm} km a week${p.farthest ? `, farthest ${p.farthest.name} at ${num(p.farthest.km)} km` : ''}.`,
  ];
  const away = p.places.filter((x) => x.category !== 'home').slice(0, 6);
  if (away.length) out.push(`  Destinations: ${away.map((x) => `${x.name} (${categoryLabel(x.category)}, ${num(x.hours)} h over ${x.days} days, usually arrives ${x.arrives}, stays ~${x.medianStay} min)`).join('; ')}.`);
  const kinds = [...p.categories].filter((c) => c.category !== 'home').sort((a, b) => b.hours - a.hours).slice(0, 6);
  if (kinds.length) out.push(`  Time out by kind: ${kinds.map((c) => `${categoryLabel(c.category)} ${num(c.hours)} h`).join(', ')}.`);
  const routines = p.habits?.routines?.slice(0, 3) ?? [];
  if (routines.length) out.push(`  Routines: ${routines.map(routineLine).join('; ')}.`);
  if (p.steps.days > 0) {
    const lift = p.steps.byCategory[0];
    out.push(`  Steps: ${num(p.steps.mean)} a day over ${p.steps.days} days; ${num(p.steps.homeDay)} on a day at home against ${num(p.steps.outDay)} on a day out${lift ? `; most on days ${categoryLabel(lift.category).toLowerCase()} (+${num(lift.lift)})` : ''}.`);
  }
  const ahead = m.forecast?.ahead.find((d) => d.subject === p.subject);
  if (ahead) out.push(`  Today: ${forecastLines({ ...m, forecast: m.forecast ? { ...m.forecast, ahead: [ahead] } : null })[0]?.replace(/^[^:]+: /, '') ?? '—'}`);
  return out;
}

function stepsBlock(r: PatternsReport): string[] {
  const rows = r.people.filter((p) => p.steps.days > 0).sort((a, b) => (b.steps.mean ?? 0) - (a.steps.mean ?? 0));
  if (!rows.length) return ['No step counts from the app in this window.'];
  const wk = (p: PersonPattern, end: boolean) => {
    const xs = p.steps.week.filter((w) => w.mean > 0 && (w.weekday >= 5) === end).map((w) => w.mean);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  return [
    'Steps, person by person (daily averages from the app; most first):',
    ...rows.map((p) => `  ${p.displayName}: ${num(p.steps.mean)} a day (${num(wk(p, false))} weekdays, ${num(wk(p, true))} weekends); home day ${num(p.steps.homeDay)} vs day out ${num(p.steps.outDay)}${p.steps.perOnFootHour != null && p.steps.perOnFootHour > 0 ? `; ~${num(p.steps.perOnFootHour)} more steps per hour out on foot` : ''}. By weekday Mon–Sun: ${p.steps.week.map((w) => (w.mean ? `${(w.mean / 1000).toFixed(1)}k` : '–')).join(' ')}.`),
    ...rows.flatMap((p) => p.steps.byCategory.slice(0, 2).map((l) => `  ${p.displayName} walks ${l.lift > 0 ? '+' : ''}${num(l.lift)} on days with ${categoryLabel(l.category).toLowerCase()} (${num(l.withMean)} vs ${num(l.withoutMean)}, ${l.days} days).`)),
  ];
}

function togetherBlock(r: PatternsReport, m: MovementInputs): string[] {
  const out = ['Who is with whom, out of the house:'];
  for (const pr of r.together.pairs.slice(0, 6)) out.push(`  ${nameOf(m, pr.a)} & ${nameOf(m, pr.b)}: ${num(pr.outHours)} h out together${pr.sharedTrips ? `, ${pr.sharedTrips} journeys together` : ''}.`);
  if (r.together.whole.hours > 0) out.push(`  The whole household out in one place: ${num(r.together.whole.hours)} h${r.together.whole.places[0] ? `, mostly at ${r.together.whole.places[0].name}` : ''}.`);
  const shared = r.household.shared.slice(0, 6);
  if (shared.length) out.push(`  Shared places: ${shared.map((s) => `${s.name} (${s.people.map((x) => nameOf(m, x)).join(', ')}; ${s.visits} visits, ${num(s.hours)} h)`).join('; ')}.`);
  return out;
}

function habitsBlock(r: PatternsReport): string[] {
  const hh = r.household.habits;
  if (!hh) return ['Habits: not in this report yet (the next nightly build adds them).'];
  const out = ['Household routines (a day counts once whoever went):', ...hh.routines.slice(0, 6).map((x) => `  ${routineLine(x)}.`)];
  const a = hh.outings.about;
  if (a) out.push(`Outings out and about: median ${a.medianMinutes} min over ${a.outings}; ${pct(a.longShare)} past three hours, ${pct(a.walkShare)} with an hour on foot, ${pct(a.foodShare)} stop to eat.`);
  for (const pr of hh.outings.pairs.slice(0, 3)) out.push(`  ${categoryLabel(pr.a)} goes with ${categoryLabel(pr.b).toLowerCase()}: ${pr.lift}× as likely (${pct(pr.rate)} vs ${pct(pr.base)}).`);
  for (const p of r.people) {
    const x = p.habits?.routines?.[0];
    if (x) out.push(`  ${p.displayName}'s strongest routine: ${routineLine(x)}.`);
  }
  return out;
}

function forecastBlock(m: MovementInputs): string[] {
  const f = m.forecast;
  if (!f) return ['The forecast could not be read.'];
  const out = [`Forecast as of ${hm(f.generatedAt)} (from ${f.days} days of routines):`];
  const fc = forecastLines(m);
  out.push(...(fc.length ? fc.map((l) => `  ${l}`) : ['  No forecast day for anyone right now.']));
  const watch = watchLines(m);
  if (watch.length) out.push('Looks off against routine:', ...watch.map((w) => `  ${w}`));
  const est = f.routines.filter((x) => x.days >= 8).sort((a, b) => b.days / b.of - a.days / a.of).slice(0, 8);
  if (est.length) out.push('Dependable routines:', ...est.map((x) => `  ${x.person}: ${x.from} → ${x.to} ${x.dayType === 'weekday' ? 'weekdays' : 'weekends'} about ${x.departure} (${x.days} of ${x.of} days, by ${x.mode}).`));
  const s = m.scorecard;
  if (s) {
    const parts = [
      s.next.precision != null ? `"usually leaves" came true ${pct(s.next.precision)} of the time` : null,
      s.next.recall != null ? `${pct(s.next.recall)} of journeys were foreseen` : null,
      s.duration.medianError != null ? `journey times within a median ${Math.round(s.duration.medianError)} min` : null,
    ].filter(Boolean);
    if (parts.length) out.push(`How good the forecast has been (${s.from} to ${s.to}): ${parts.join('; ')}. Weigh it accordingly.`);
  }
  return out;
}

function weekBlock(m: MovementInputs): string[] {
  const d = m.digest;
  if (!d) return ['The weekly digest has not been built yet (it is built nightly at 2am).'];
  const out = [`WEEKLY DIGEST — built ${d.generatedAt.slice(0, 10)}.`];
  const rows = Object.entries(d.health).sort((a, b) => (b[1].steps ?? -1) - (a[1].steps ?? -1));
  if (rows.length) {
    out.push('Last seven days of health from the app, person by person (means over the days that had a reading; most steps first):');
    for (const [subject, w] of rows) {
      out.push(`  ${nameOf(m, subject)} (${w.from} to ${w.to}): steps ${num(w.steps)} a day over ${w.stepDays} days; sleep ${w.sleepHours ?? '—'} h a night over ${w.nights} nights; ${w.workouts} workouts, ${w.workoutMinutes} min.`);
    }
  } else {
    out.push('No one uploaded health from the app in the last seven days.');
  }
  const changes = [...d.changes].sort((a, b) => b.weight - a.weight).slice(0, 10);
  if (changes.length) out.push('What changed (the last fortnight against the six weeks before):', ...changes.map((c) => `  ${c.person}: ${c.title}${c.detail ? ` — ${c.detail}` : ''}`));
  return out;
}

function monthsBlock(m: MovementInputs): string[] {
  const h = m.history;
  if (!h?.months.length) return ['No months kept yet (each month is summed by the nightly build).'];
  const out = ['MONTH BY MONTH (steps leave holiday days out; months compare only on the same tracker):'];
  for (const mo of h.months) {
    out.push(`${monthName(mo.month)}${mo.final ? '' : ` (so far, ${mo.coveredDays} of ${mo.monthDays} days)`}:`);
    for (const p of mo.people) {
      out.push(`  ${p.displayName}: steps ${num(p.steps)} a day (${p.stepDays} days); out ${p.outPerDay == null ? '—' : p.outPerDay.toFixed(1)} h a day; ${p.trips} journeys, ${num(p.distanceKm)} km; ${p.distinctPlaces} places; ${p.awayDays} days away; seen ${pct(p.coverage)} (${p.source ?? 'unknown'} tracker).`);
    }
  }
  if (h.compared && h.changes.length) {
    out.push(`${monthName(h.compared[0])} to ${monthName(h.compared[1])}:`, ...h.changes.slice(0, 10).map((c) => `  ${c.text}`));
  }
  return out;
}

function tripsBlock(m: MovementInputs, who: string | null): string[] {
  if (!m.trips) return ['The trip log could not be read: unknown, not empty.'];
  const mine = { ...m, trips: who ? m.trips.filter((t) => t.subject === who) : m.trips };
  const lines = outingLines(mine, 0, { max: 18, medical: true });
  return [`JOURNEYS${who ? ` — ${nameOf(m, who)}` : ''}, the last seven days, newest first (from the phones; journeys home left out):`, ...(lines.length ? lines.map((l) => `  ${l}.`) : ['  None.']), 'Every journey, with its route: /home/people/patterns/trips.'];
}

function aheadBlock(m: MovementInputs, who: string | null): string[] {
  if (!m.ahead) return ['The week ahead has not been built yet (it is built nightly at 2am).'];
  const score = aheadScoreLine(m), stopped = lapsedLines(m);
  return [
    `THE NEXT SEVEN DAYS${who ? ` — ${nameOf(m, who)}` : ''}, predicted from what they usually do on that weekday (chance, and how many of the last such days they went). Habits, not plans; the diary is not read here:`,
    ...aheadLines(m, { person: who, min: 0.35, medical: true, school: true }).map((l) => `  ${l}`),
    ...(score ? [score] : []), ...(stopped.length ? ['Seems to have stopped:', ...stopped.map((l) => `  ${l}.`)] : []),
  ];
}

function activityBlock(m: MovementInputs, who: string | null): string[] {
  const people = (m.activity ?? []).filter((a) => !who || a.subject === who);
  if (!people.length) return ['No movement to read activity from.'];
  const was = (now: number | null, before: number | null, unit: string) => (now == null ? null : `${num(now)} ${unit}${before == null ? '' : ` (${num(before)} before)`}`);
  return [
    'WHAT THE MOVEMENT IMPLIES, a day, last seven days against the four weeks before. A floor: PE, sport in one place and a walk without the phone are not in it. Compare a person with their own usual, never with each other:',
    ...people.flatMap((a) => [
      `  ${nameOf(m, a.subject)}: ${[was(a.week.active, a.before.active, 'min on foot'), was(a.week.daylight, a.before.daylight, 'min of it in daylight'), was(a.week.vehicle, a.before.vehicle, 'min in a car or train'), was(a.week.steps, a.before.steps, 'steps')].filter(Boolean).join('; ')}. At least ${pct(a.guide.share)} of the NHS guide for ${a.child ? 'a child' : 'an adult'}. Home after ten at night ${a.lateNights === 1 ? 'once' : `${a.lateNights} times`} in five weeks.`,
      ...[...activityNotes(a), ...a.links.map((l) => `${LINK_WORDS[l.what](l)}.`)].map((x) => `    ${x}`),
    ]),
  ];
}

/** One section of the `household_patterns` tool. */
export function renderMovement(m: MovementInputs, section: MovementSection, person: string | null): string {
  const r = m.report;
  if (section === 'forecast') return forecastBlock(m).join('\n');
  if (section === 'week') return weekBlock(m).join('\n');
  if (section === 'months') return monthsBlock(m).join('\n');
  if (section === 'trips' || section === 'ahead' || section === 'activity') {
    const q = (person ?? '').trim().toLowerCase(), who = q ? (Object.entries(m.names).find(([s, n]) => s.toLowerCase() === q || n.toLowerCase().startsWith(q))?.[0] ?? null) : null;
    if (q && !who) return `Nobody called "${person}". Name one of: ${Object.values(m.names).join(', ')}.`;
    if (section === 'trips') return tripsBlock(m, who).join('\n');
    if (section === 'ahead') return aheadBlock(m, who).join('\n');
    return activityBlock(m, who).join('\n');
  }
  if (!r) return 'The household patterns report has not been built yet (it is built nightly at 2am).';
  const head = `HOUSEHOLD PATTERNS — ${r.days} days to ${r.to.slice(0, 10)}, built ${r.generatedAt.slice(0, 10)}.`;
  switch (section) {
    case 'person': {
      const q = (person ?? '').trim().toLowerCase();
      const p = r.people.find((x) => x.subject.toLowerCase() === q || x.displayName.toLowerCase() === q)
        ?? r.people.find((x) => q && x.displayName.toLowerCase().startsWith(q));
      if (!p) return `${head}\nName someone: ${r.people.map((x) => x.displayName).join(', ')}.`;
      return [head, ...personBlock(p, m), ...r.findings.filter((f) => f.subject === p.subject).slice(0, 4).map((f) => `  Worth knowing: ${f.text}`)].join('\n');
    }
    case 'steps':
      return [head, ...stepsBlock(r)].join('\n');
    case 'together':
      return [head, ...togetherBlock(r, m)].join('\n');
    case 'habits':
      return [head, ...habitsBlock(r)].join('\n');
    default:
      return [
        head,
        'Worth knowing:',
        ...r.findings.slice(0, 8).map((f) => `  - ${f.text}`),
        'People:',
        ...r.people.map((p) => `  ${p.displayName}: ${pct(p.homeShare)} home, ${num(p.awayHours)} h out, steps ${num(p.steps.mean)}/day, anchor ${p.places.find((x) => x.category !== 'home')?.name ?? '—'}.`),
        `Sections: ${MOVEMENT_SECTIONS.join(', ')} (person needs a name; trips, ahead and activity take one).`,
      ].join('\n');
  }
}
