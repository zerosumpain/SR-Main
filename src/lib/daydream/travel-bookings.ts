// src/lib/daydream/travel-bookings.ts
//
// Travel mail by booking: which messages belong to one booking, whether the
// journey is over, and which messages are only a "how was your trip?" after it.
// PURE — no db, no model; it reads the facts Core's reader extracted.
//
// Core has no field for a booking reference or a message type, so both are read
// here, and every doubt falls the same way: the message stays in view. The
// subject line, which a stranger wrote, may supply a reference or a reason to
// KEEP a message, never the reason to put one away.

import type { BacklogItem } from './mail-room';

export type TravelType = 'change' | 'refund' | 'feedback';

/** Words that introduce a booking reference. Also the server query's filter. */
export const REFERENCE_WORDS = ['booking', 'reservation', 'confirmation', 'itinerary', 'pnr', 'record locator'] as const;

const REFERENCE = new RegExp(
  `\\b(${REFERENCE_WORDS.join('|')})((?:\\s+\\(?(?:confirmation|reference|ref|number|no|code|id|is)\\b\\.?:?)*)[\\s:#('"–-]{1,4}(?=([a-z0-9]{5,12})(?!\\w|[-/]\\w))`,
  'gi',
);

/** The next code in a list: "AB12CD3 and ZZ99YY8", "AB12CD3, ZZ99YY8". */
const NEXT_CODE = /^['")]*(?:\s*[,(]*\s*(and|or|plus|as well as|&|\+)\s*(?:also\s+)?|\s*[,;/]\s*|\s+)['"(#]*([A-Z0-9]{5,12})(?!\w|[-/]\w)/;
/** XY1234 is as likely to be a flight number. */
const FLIGHT_NUMBER = /^[A-Z]{2,3}\d{2,4}$/;
const isMixed = (code: string) => /[A-Z]/.test(code) && /\d/.test(code);

/** The references one piece of text states. */
function referencesIn(text: string): string[] {
  const out: string[] = [];
  const isReference = (code: string, named: boolean, flightRuledOut: boolean): boolean => {
    if (code !== code.toUpperCase()) return false;
    if (isMixed(code)) return flightRuledOut || !FLIGHT_NUMBER.test(code);
    // Six letters can be a reference, but not in a subject that is all capitals.
    if (/[A-Z]/.test(code)) return named && code.length === 6 && /[a-z]{3}/.test(text);
    return named && code.length >= 7;
  };
  for (const m of text.matchAll(REFERENCE)) {
    const [, lead, filler, code] = m;
    // "booking reference X" names a code; "booking X" only might.
    const named = /ref|number|\bno\b|code|\bid\b/i.test(filler) || /pnr|locator/i.test(lead);
    if (!isReference(code, named, named)) continue;
    out.push(code);
    // The lead word covers the whole list. "and X" can only be another booking; ", X" may be the flight or the place.
    let rest = text.slice(m.index + m[0].length + code.length);
    for (let next = NEXT_CODE.exec(rest); next; next = NEXT_CODE.exec(rest)) {
      if (isReference(next[2], named && !!next[1], !!next[1])) out.push(next[2]);
      rest = rest.slice(next[0].length);
    }
  }
  return out;
}

/** What the facts say in words; the subject line is not among them. */
function factText(item: BacklogItem): string[] {
  const f = item.facts;
  if (!f) return [];
  return [f.summary, f.action?.what ?? '', ...f.asks.map((a) => a.what), ...f.documents.flatMap((d) => [d.name, d.summary])].filter(Boolean);
}

/** The facts and the subject line. */
const allText = (item: BacklogItem): string[] => [item.title ?? '', ...factText(item)];

/** The one booking reference a message states, or null when it states none or several. */
export function bookingRef(item: BacklogItem): string | null {
  const found = new Set(allText(item).flatMap(referencesIn));
  return found.size === 1 ? [...found][0] : null;
}

/** Does it hold another code that could be a second booking, however it is introduced? */
function hasOtherCode(item: BacklogItem, ref: string): boolean {
  const codes = allText(item).flatMap((t) => t.match(/\b[A-Z0-9]{5,12}\b/g) ?? []);
  return codes.some((c) => c !== ref && isMixed(c) && !FLIGHT_NUMBER.test(c));
}

const REFUND = /(?<!\bno )(?<!\bnon-)\b(?:refund(?:s|ed|ing)?|reimburse\w*|compensation)\b/i;
/** Changes that can move the days of a journey. A delay does not: it is hours. */
const MOVED =
  'changed|cancell?ed|rescheduled|retimed|amended|schedule change|cancellation (?:of|confirmed)|(?:change|update|amendment)s? to (?:your|his|her|their|the|a) (?:\\w+ )?(?:booking|flight|trip|reservation|itinerary|stay|journey)';
const MOVE = new RegExp(`\\b(?:${MOVED})\\b`, 'i');
const CHANGE = new RegExp(`\\b(?:delayed|${MOVED})\\b`, 'i');

const DONE = '(?:changed|cancell?ed|rescheduled|amended|refunded|reimbursed)';
const DONE_LIST = `${DONE}(?:(?: for a fee| free| online)?(?:,? or| and|,|/) ?(?:\\w+ly )?${DONE})*`;
/** "if you cancel", "unless it is cancelled"; not "if your flight HAS BEEN cancelled". */
const IF_CANCELLED = '(?:if|unless|in case) (?:(?!been\\b)\\w+ ){0,5}?cancel\\w*';
/**
 * What the terms allow, not what happened: "can be changed for a fee", "full
 * refund if cancelled". Taken out phrase by phrase, so that an event told in
 * the same sentence still counts.
 */
const TERMS = [
  // "If your flight is cancelled, you get a refund."
  /(?<=^|[.;!?\n]\s*)(?:if|should) [^.;!?\n,]*\b(?:is|are|be|gets?|you|he|she|they) (?:\w+ )?(?:cancel|chang|delay|reschedul|amend)[^.;!?\n]*/gi,
  // "Cancel by 5 June for a full refund", "can be cancelled until 5 June for a full refund".
  /\b(?:cancel|can be cancell?ed)\b[^.;!?\n]{0,40}? (?:for|with|and get) (?:a )?(?:full |partial )?refund\b/gi,
  /(?<!\b(?:the|his|her|their|your|two) )\b(?:cancelled|changed) (?:bookings|tickets|reservations) (?:are|can(?:not)?|will)(?: not)?(?: be)?(?: refunded)?\b/gi,
  // A refund and "if cancelled" in one sentence, either way round.
  new RegExp(`\\b(?:refund|reimburse)(?:s|d|ed|ment)?\\b(?=[^.;!?\\n]*\\b${IF_CANCELLED})`, 'gi'),
  new RegExp(`(?<=\\b(?:${IF_CANCELLED}|cancelling|cancellations)\\b[^.;!?\\n]*)\\b(?:refund|reimburse)(?:s|d|ed|ment)?\\b`, 'gi'),
  new RegExp(`\\b(?:can(?:not| not|'t)?|may(?: not)?|not) (?:\\w+ )?be (?:\\w+ly )?${DONE_LIST}`, 'gi'),
  /\bnot (?:been )?(?:changed|cancell?ed|rescheduled|amended|delayed)\b/gi,
  /(?<!\b(?:the|his|her|their|your|this) )\b(?:refunds?|reimbursement|compensation) (?:(?:is|are|only|available|possible|offered|given|payable) )*(?:until\b|before\b|up to \d+ (?:hour|day|week)s?\b|on cancellation\b|in (?:case|the event) of\b|for cancellations\b)/gi,
  /\b(?:refunds?|compensation) (?:(?:is|are) )?(?:not )?(?:available|possible|offered|allowed|permitted|subject to)\b/gi,
  /\b(?:refund|compensation) (?:polic(?:y|ies)|terms|conditions|rules|fees?|options|guarantee|protection|cover)\b/gi,
  /\b(?:free|full|easy|flexible|guaranteed) refunds\b/gi,
  new RegExp(`\\b(?:(?:if|unless|in case) (?:(?!been\\b)\\w+ ){0,5}?|when )(?:delayed|${DONE_LIST})\\b`, 'gi'),
  /\b(?:cover|covers|insurance|protection) (?:for|against) [^.;!?\n,]*/gi,
  /\b(?:any|free|no|make|making|allows?|permits?) (?:\w+ )?(?:(?:change|update|amendment)s? to|cancellation of)\b/gi,
  /\b(?:(?:change|update|amendment)s? to|cancellation of) (?:\w+ ){1,3}(?:can|may|must|costs?|incurs?|(?:is|are) (?:not )?(?:free|allowed|permitted|possible|available|chargeable|subject))\b/gi,
  // A price list or a policy that moved is not his booking.
  /\b(?:prices|fares|rates|fees|terms|conditions|policy|policies) (?:to \w+ )?(?:(?:have|has|were|was|are) )?(?:been )?(?:changed|amended)\b/gi,
  /\bchanged (?:(?:its|their|the|our) )?(?:\w+ )?(?:prices|fares|rates|fees|terms|conditions|policy|policies)\b/gi,
];
const withoutTerms = (text: string) => TERMS.reduce((t, re) => t.replace(re, ' … '), text);
const PRICES = /\b(?:prices?|fares?|rates?|fees?|terms|conditions|polic(?:y|ies)|offers?|sale)\b/i;

const FEEDBACK =
  /\b(?:feedback|survey|questionnaire|how (?:was|did) (?:your|his|her|their|the|we)|rat(?:e|ing) (?:your|his|her|their|the|a|us)|(?:leave|write|share|post|submit) (?:a|your|his|her|their) review|(?:share|describe|tell us about) (?:your|his|her|their) (?:\w+ )?experience)\b/i;
/** Anything here beside a request for feedback means the message may be more than that. */
const MORE_THAN_FEEDBACK =
  /\b(?:chang|cancel|reschedul|delay|disrupt|refund|reimburs|compensat|claim|complain|pay|paid|owe|balance|invoice|charge|baggage|luggage|lost|passport|visa|urgent|expir|voucher|credit)/i;

/** What a message is, or null when that is not clear. A change or a refund outranks everything else. */
export function travelType(item: BacklogItem): TravelType | null {
  const f = item.facts;
  if (!f) return null;
  const texts = factText(item);
  const all = [...allText(item), ...f.amounts.map((a) => a.label)].join('\n');
  const events = withoutTerms(all);
  if (REFUND.test(events)) return 'refund';
  // An advertiser's new prices are a change, but not to a booking.
  const priceNews = item.kind === 'bulk' && !!f.change && PRICES.test(f.change.what) && !bookingRef(item);
  if ((f.change && !priceNews) || CHANGE.test(events)) return 'change';
  if (!texts.some((t) => FEEDBACK.test(t)) || MORE_THAN_FEEDBACK.test(all) || f.amounts.length) return null;
  // Everything it asks of him has to be the feedback itself.
  if (item.needsAction && !f.action) return null;
  if (f.action && !FEEDBACK.test(f.action.what)) return null;
  if (f.asks.some((a) => a.waitingOn !== 'me' || !FEEDBACK.test(a.what))) return null;
  return 'feedback';
}

const RETURN_LABEL = /\b(?:return|inbound|homebound)\b/i;
/** A date ABOUT the return, or about returning something else, is not the return. */
const NOT_THE_JOURNEY = /\b(?:check-? ?in|opens?|closes?|deadline|before|until|by|cancel\w*|chang\w*|refund\w*|reminder|car|hire|rental)\b/i;
const LEG = /((?:[A-Z][\w'-]*\s+)+)(?:to|→)\s+([A-Z][\w'-]*(?:\s+[A-Z][\w'-]*)*)/;
const NOT_A_PLACE = /\d|^(?:flight|train|ferry|outbound|return|inbound|departure|depart|leg)$/i;

interface Leg {
  from: string;
  to: string;
  date: string;
}

const journeyDates = (item: BacklogItem) => (item.facts?.dates ?? []).filter((d) => d.kind === 'event' && !NOT_THE_JOURNEY.test(d.label));
const place = (s: string) => s.split(/\s+/).filter((w) => w && !NOT_A_PLACE.test(w)).join(' ').toLowerCase();

function legs(item: BacklogItem): Leg[] {
  return journeyDates(item).flatMap((d) => {
    const m = LEG.exec(d.label);
    const leg = m && { from: place(m[1]), to: place(m[2]), date: d.date };
    return leg && leg.from && leg.to ? [leg] : [];
  });
}

const SEAT_OR_GATE = /\b(?:seats?|gate|terminal|meal)(?: (?!and\b|but\b)\w+){0,6}? (?:changed|amended|cancell?ed)\b/gi;

/** Did this message move the dates of the journey, or may it have, rather than a seat or a gate? */
function movesDates(item: BacklogItem): boolean {
  const c = item.facts?.change;
  if (c && (/\b(?:dates?|day|return)\b/i.test(c.what) || /\d{4}-\d{2}-\d{2}|\b\d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(c.to))) return true;
  // A change told only in words does not say which day it left standing.
  return MOVE.test(withoutTerms(allText(item).join('\n')).replace(SEAT_OR_GATE, ' … '));
}

/**
 * The return date a booking's messages agree on: a date labelled as the return,
 * or a leg that goes back the way an earlier one came. Dates from before the
 * last message that moved them no longer count. Unclear when they disagree, or
 * when they were moved and the new return is not stated.
 */
export function returnDate(messages: BacklogItem[]): { date: string | null; unclear: boolean } {
  const byAge = [...messages].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  const moved = byAge.findLastIndex(movesDates);
  const out = byAge.flatMap(legs);
  const found = new Set<string>();
  for (const m of byAge.slice(Math.max(0, moved))) {
    for (const d of journeyDates(m)) if (RETURN_LABEL.test(d.label) && !/\boutbound\b/i.test(d.label)) found.add(d.date);
    for (const l of legs(m)) if (out.some((o) => o.from === l.to && o.to === l.from && o.date <= l.date)) found.add(l.date);
  }
  return found.size === 1 ? { date: [...found][0], unclear: false } : { date: null, unclear: found.size > 1 || moved >= 0 };
}

export interface TravelMessage {
  item: BacklogItem;
  type: TravelType | null;
  /** Routine feedback on a finished journey: listed in its booking, kept off every to-do list. */
  suppressed: boolean;
}

export interface Booking {
  ref: string;
  complete: boolean;
  returnDate: string | null;
  returnUnclear: boolean;
  /** Newest first. */
  messages: TravelMessage[];
}

export interface TravelMail {
  /** Active first, then finished; the latest message first within each. */
  bookings: Booking[];
  /** Travel messages with no single reference, all but plain marketing. */
  loose: TravelMessage[];
}

const SPEAKS_OF_BOOKING = new RegExp(`\\b(?:${REFERENCE_WORDS.join('|')})s?\\b`, 'i');

/** Marketing that asks nothing of him, speaks of no booking and is no change, refund or feedback. */
const plainMarketing = (item: BacklogItem, type: TravelType | null) =>
  item.kind === 'bulk' && !type && !item.needsAction && !allText(item).some((t) => SPEAKS_OF_BOOKING.test(t));

/** Sort mail into bookings. A group with no travel message in it (a restaurant, a dentist) is left out. */
export function travelMail(items: BacklogItem[], today: string): TravelMail {
  const groups = new Map<string, BacklogItem[]>();
  const loose: TravelMessage[] = [];
  const newest = [...items].sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  for (const item of newest) {
    const ref = bookingRef(item);
    if (ref) groups.set(ref, [...(groups.get(ref) ?? []), item]);
    else if (item.category === 'travel') {
      const type = travelType(item);
      if (!plainMarketing(item, type)) loose.push({ item, type, suppressed: false });
    }
  }
  const bookings = [...groups]
    .filter(([, list]) => list.some((i) => i.category === 'travel'))
    .map(([ref, list]): Booking => {
      const back = returnDate(list);
      const complete = !!back.date && back.date < today;
      const messages = list.map((item) => {
        const type = travelType(item);
        return { item, type, suppressed: complete && type === 'feedback' && !hasOtherCode(item, ref) };
      });
      return { ref, complete, returnDate: back.date, returnUnclear: back.unclear, messages };
    })
    .sort((a, b) => Number(a.complete) - Number(b.complete));
  return { bookings, loose };
}

/** The messages to keep off a to-do list. */
export function routineIds(mail: TravelMail): string[] {
  return mail.bookings.flatMap((b) => b.messages.filter((m) => m.suppressed).map((m) => m.item.id));
}

/**
 * Travel mail that still needs him: whatever the to-do list holds, and every
 * change and refund, finished journey or not, with a reference or without.
 */
export function actionable(mail: TravelMail, due: ReadonlySet<string>): TravelMessage[] {
  const moved = (m: TravelMessage) => m.type === 'change' || m.type === 'refund';
  return [
    ...mail.bookings.flatMap((b) => b.messages.filter((m) => !m.suppressed && (moved(m) || due.has(m.item.id)))),
    ...mail.loose.filter((m) => moved(m) || due.has(m.item.id)),
  ].sort((a, b) => b.item.observedAt.localeCompare(a.item.observedAt));
}
