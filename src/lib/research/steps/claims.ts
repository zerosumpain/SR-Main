/** Do two findings say the same thing? The part code can settle alone. PURE. */
import { stem } from './relevance';

const FILLER = new Set('the a an of in on at to for and or by with is are was were be been has have had that this it its as from'.split(' '));
/** Words that say opposite things of the same subject. */
const OPPOSITES = [
  ['rise rose risen rising increase grow grew', 'fall fell fallen falling decrease shrink shrank'],
  ['gain gained win won', 'loss lost lose'], ['more', 'less fewer'], ['higher high', 'lower low'], ['above', 'below'], ['up', 'down'],
  ['support', 'oppose'], ['legal', 'illegal'], ['allow permit', 'ban banned forbid'], ['before', 'after'], ['start started', 'end ended'],
  ['open opened', 'close closed'], ['true', 'false'], ['pass passed', 'fail failed'], ['accept accepted approve approved', 'reject rejected'],
  ['better', 'worse'], ['safe', 'unsafe'], ['first', 'last'], ['minimum', 'maximum'], ['largest', 'smallest'],
].map((pair) => pair.map((side) => side.split(' ').map(stem)));
/** One of these changed and the finding may say the opposite, however alike the rest is. */
const TURNS = new Set([...OPPOSITES.flat(2), ...['over', 'under', 'least', 'most'].map(stem)]);

/** The words of a finding that carry meaning, for `alike`. */
export const wordsOf = (text: string): Set<string> =>
  new Set((text.toLowerCase().match(/[\p{L}]+/gu) ?? []).filter((w) => !FILLER.has(w)).map(stem));

/** Every figure, written one way. */
export function numbersIn(text: string): string[] {
  return [...new Set((text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, '')))))].sort();
}
export const sameNumbers = (a: string, b: string): boolean => numbersIn(a).join('|') === numbersIn(b).join('|');

const negated = (text: string) => /\b(no|not|never|none|neither|nor|without|cannot|fails? to|failed to)\b|n['\u2019]t\b/i.test(text);

/** Share of words two findings have in common, 0 to 1. */
export function alike(x: Set<string>, y: Set<string>): number {
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / (x.size + y.size - both);
}
export const likeness = (a: string, b: string): number => alike(wordsOf(a), wordsOf(b));

/**
 * Does one deny what the other says? One is put in the negative and the other
 * is not, or each has the opposite of a word in the other. Rough on purpose:
 * two findings kept apart by mistake lose nothing, and two joined lose a dispute.
 */
export function opposed(a: string, b: string): boolean {
  if (negated(a) !== negated(b)) return true;
  const [x, y] = [wordsOf(a), wordsOf(b)];
  const only = (mine: Set<string>, side: string[], other: string[]) => side.some((w) => mine.has(w)) && !other.some((w) => mine.has(w));
  return OPPOSITES.some(([p, q]) => (only(x, p, q) && only(y, q, p)) || (only(x, q, p) && only(y, p, q)));
}

/** Certain enough to join without asking: nearly the same words, the same figures, and nothing that turns the meaning. */
export function plainlySame(a: string, b: string): boolean {
  if (!sameNumbers(a, b) || negated(a) !== negated(b) || likeness(a, b) < 0.8) return false;
  const [x, y] = [wordsOf(a), wordsOf(b)];
  return ![...x].some((w) => !y.has(w) && TURNS.has(w)) && ![...y].some((w) => !x.has(w) && TURNS.has(w));
}
