// src/lib/daydream/mail-words.ts
//
// Reading the words of an email or a calendar entry: who it is with, which words
// tell it apart, and whether it may be written large. PURE. Shared by what goes
// together (`joined/`) and the one list (`$lib/today`), which is above this.
import { normaliseName } from '$lib/intel-client/names';

/** One entry of the family calendar's copy, which SR-Jkai-Core keeps (`intel.family_calendar`). */
export interface CalendarEntry {
  title: string;
  start: string;
  end: string | null;
  location: string | null;
}

/** Who an email is with, the owner left out: the reader marks him "(me)". */
export function otherParties(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set((raw as Partial<{ name: string; role: string }>[]).filter((p) => typeof p?.name === 'string' && p.name.trim() && !/\bme\b/i.test(p.role ?? '')).map((p) => p.name!.trim()))];
}

const FIRM = /\b(ltd|limited|plc|inc|llc|company|college|school|academy|university|team|support|services?|group|club|events?|shop|store|bank|trust|council|marketplace|online|news|media|cloud|flights|calendar|customer|careers?|agency|associates|insurance|energy|travel|holidays?|hotels?|uk|usa)\b/i;
const FIRM_ROLE = /\b(platform|service|retailer|supplier|company|airline|brand|organi[sz](er|ation))\b/i;
const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u;
/**
 * Is whoever an email is from a person? By the name the reader gave the sender:
 * two to four capitalised words that are not a firm's, nor the name of the domain
 * it came from ("Google Flights", from google.com). One word could be either, so
 * it does not count: a scam from a private address may call itself one brand word.
 */
export function fromPerson(parties: unknown, domain: string | null): boolean {
  const name = otherParties(parties)[0]?.replace(/^(mr|mrs|ms|miss|mx|dr)\.?\s+/i, '') ?? '';
  const role = (parties as Array<{ name?: string; role?: string }>).find?.((p) => p?.name?.trim() === otherParties(parties)[0])?.role ?? '';
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4 || words[0] === 'The' || !words.every((w) => NAME_WORD.test(w)) || FIRM.test(name) || FIRM_ROLE.test(role)) return false;
  const at = (domain ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  return !(at.includes(flat(name)) || (words[0].length >= 4 && at.includes(flat(words[0]))));
}

const STOP = new Set('the and for with from your our you this that have has was were will are all day days week weekend trip visit holiday party family meeting call time school home house work birthday dinner lunch please thank order booking confirmation email january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday'.split(' '));
/** Words distinctive enough to tie two texts together. */
export const tellingWords = (text: string): string[] => [...new Set(normaliseName(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))];

/** Other people see the front page: nothing about cards, sign-ins, school or health is written large on it. */
const QUIET = new Set(['statement', 'security', 'school']);
const HEALTH = /\b(treatment|prescription|medic\w*|clinic\w*|hospital|surgery|patient|pharmac\w*|dentist|dental|doctor|therap\w*|weight[- ]loss|blood|scan|test results?|appointment with)\b/i;
export const forTheWall = (x: { category: string | null; words: string }): boolean =>
  !QUIET.has(x.category ?? '') && !HEALTH.test(x.words) && !/\b(credit card|overdraft|loan|debt|arrears|balance)\b/i.test(x.words);
