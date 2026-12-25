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

const STOP = new Set('the and for with from your our you this that have has was were will are all day days week weekend trip visit holiday party family meeting call time school home house work birthday dinner lunch please thank order booking confirmation email january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday'.split(' '));
/** Words distinctive enough to tie two texts together. */
export const tellingWords = (text: string): string[] => [...new Set(normaliseName(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))];

/** Other people see the front page: nothing about cards, sign-ins, school or health is written large on it. */
const QUIET = new Set(['statement', 'security', 'school']);
const HEALTH = /\b(treatment|prescription|medic\w*|clinic\w*|hospital|surgery|patient|pharmac\w*|dentist|dental|doctor|therap\w*|weight[- ]loss|blood|scan|test results?|appointment with)\b/i;
export const forTheWall = (x: { category: string | null; words: string }): boolean =>
  !QUIET.has(x.category ?? '') && !HEALTH.test(x.words) && !/\b(credit card|overdraft|loan|debt|arrears|balance)\b/i.test(x.words);
