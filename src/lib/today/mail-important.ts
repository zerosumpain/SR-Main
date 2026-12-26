// Which emails are worth the owner's attention. The reader flags anything that
// asks for something, and that takes in LinkedIn invitations, "rate your order"
// and passcodes that lapsed an hour later. This scores what is left. Pure.
//
// John, 2026-12-26: "Emails direct to me or responding to me are likely to be
// important." So an answer to him is here even when it asks for nothing, until he
// writes back or ticks it off.
import { writtenToHim } from '$lib/daydream/mail-room';
import { otherParties } from '$lib/daydream/mail-words';
import type { MailFacts } from './mail-dates';

export interface ImportantInput {
  id: string;
  title: string | null;
  at: string;
  kind: string | null;
  category: string | null;
  senderDomain: string | null;
  facts: MailFacts;
}

export interface Importance {
  id: string;
  what: string;
  due: string | null;
  /** Whole days to the date; negative once it has passed. */
  days: number | null;
  /** Plain reason, for the page. */
  why: string;
  score: number;
}

const WEIGHT: Record<string, number> = {
  bill: 3, renewal: 3, school: 3, statement: 3, appointment: 3, travel: 3, security: 3,
  personal: 2, work: 2, subscription: 1, delivery: 1, receipt: 1, other: 1,
};
/** Asked for by somebody who wants a click, not an answer. */
const TRIVIAL = /\b(connection (request|invitation)s?|invitations?|i want to connect|survey|poll|feedback|rate|review your (recent )?(experience|purchase|order)|how many stars|optional(ly)?|verification code|passcode|one-time|terms of (service|use)|delivery instructions|set a password|reset (your|the|my) .{0,30}password|password reset|reset link|run failed)\b/i;
const SERIOUS = /\b(turned off|suspend(ed)?|deleted?|deletion|clos(ed|ure)|final (notice|reminder)|overdue|unpaid|failed|declined|expir(es?|ing|ed)|last day|cancell?ed|penalty|court|unauthori[sz]ed)\b/i;

const DAY = 86_400_000;
/** An ask with no date in it is news for a fortnight; a sign-in alert for three days. */
const UNDATED_DAYS = 14;
const SECURITY_DAYS = 3;
/** How long after its date a missed one still shows, if it was one of the things that matter. */
const LATE_DAYS = 3;
/** Further off than this it can wait, unless it is one of them. */
const FAR_DAYS = 45;
const MATTERS = 3;
const FLOOR = 3;
const ANSWERED_HIM = 3;
const WROTE_TO_HIM = 1;

const daysBetween = (date: string, now: Date) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`)) / DAY);

export function importanceOf(m: ImportantInput, now: Date): Importance | null {
  const f = m.facts;
  const to = writtenToHim(m);
  const reply = to === 'reply';
  const who = otherParties(f.parties)[0] ?? m.senderDomain;
  const what = f.action?.what?.trim() || (reply ? `Read what ${who ?? 'they'} wrote back` : '');
  if (!what || f.doneAt) return null;
  if (!reply && (m.category === 'newsletter' || m.category === 'offer')) return null;
  // Waiting on them, not on him.
  if (!reply && f.asks?.length && f.asks.every((a) => a.waitingOn === 'them')) return null;
  const words = `${m.title ?? ''} ${what}`;
  if (!reply && TRIVIAL.test(words)) return null;
  const due = f.action?.by ?? null;
  const days = due ? daysBetween(due, now) : null;
  const age = (now.getTime() - Date.parse(m.at)) / DAY;
  if (days !== null ? days < -LATE_DAYS : age > (m.category === 'security' ? SECURITY_DAYS : UNDATED_DAYS)) return null;
  const weight = m.category === 'security' ? 2 : (WEIGHT[m.category ?? 'other'] ?? 1);
  if (days !== null && weight < MATTERS && (days < 0 || days > FAR_DAYS)) return null;
  let score = WEIGHT[m.category ?? 'other'] ?? 1;
  if (days !== null) score += days <= 14 ? 2 : 1;
  if (SERIOUS.test(words)) score += 2;
  if (m.kind === 'correspondence' && m.category !== 'other') score += 1;
  score += reply ? ANSWERED_HIM : to ? WROTE_TO_HIM : 0;
  if (score < FLOOR) return null;
  const why = reply ? 'it answers something you wrote' : days !== null && days < 0 ? 'its date has passed' : days !== null ? 'it has a date' : SERIOUS.test(words) ? 'something stops if you do nothing' : `it asks you for something`;
  return { id: m.id, what, due, days, why, score };
}

const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);
/** The same thing asked twice, in slightly different words. */
function alike(a: string, b: string): boolean {
  const [x, y] = [tokens(a), tokens(b)];
  const both = [...x].filter((t) => y.has(t)).length;
  return both > 0 && both / Math.min(x.size, y.size) >= 0.6;
}

/** The ones that matter, soonest first; of a run of the same email, only the latest. */
export function pickImportant(rows: readonly ImportantInput[], now: Date, limit = 40): Importance[] {
  const latest = new Set<string>();
  const asked = new Map<string, string[]>();
  const out: Importance[] = [];
  for (const m of [...rows].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const found = importanceOf(m, now);
    if (!found) continue;
    const key = `${m.senderDomain ?? ''} ${(m.title ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').trim()}`;
    const dated = found.due ? `${m.senderDomain ?? ''} ${found.due}` : key;
    if (latest.has(key) || latest.has(dated)) continue;
    const from = asked.get(m.senderDomain ?? '') ?? [];
    if (from.some((w) => alike(w, found.what))) continue;
    asked.set(m.senderDomain ?? '', [...from, found.what]);
    latest.add(key).add(dated);
    out.push(found);
  }
  return out.sort((a, b) => (a.days ?? 99) - (b.days ?? 99) || b.score - a.score).slice(0, limit);
}
