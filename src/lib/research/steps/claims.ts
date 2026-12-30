/** Do two findings say the same thing? The part code can settle alone. PURE. */
import { stem } from './relevance';

const FILLER = new Set('the a an of in on at to for and or by with is are was were be been has have had that this it its as from'.split(' '));
/** One of these changed and the finding may say the opposite, however alike the rest is. */
const TURNS = new Set(
  ('rise rose risen rising fall fell fallen falling increase decrease grow grew shrink shrank more less fewer higher lower high low above below up down over under gain gained loss lost win won lose ' +
   'support oppose legal illegal allow ban banned permit forbid before after start started end ended open opened close closed true false pass passed fail failed accept accepted reject rejected ' +
   'approve approved better worse safe unsafe first last minimum maximum least most largest smallest').split(' ').map(stem),
);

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

/** Certain enough to join without asking: nearly the same words, the same figures, and nothing that turns the meaning. */
export function plainlySame(a: string, b: string): boolean {
  if (!sameNumbers(a, b) || negated(a) !== negated(b) || likeness(a, b) < 0.8) return false;
  const [x, y] = [wordsOf(a), wordsOf(b)];
  return ![...x].some((w) => !y.has(w) && TURNS.has(w)) && ![...y].some((w) => !x.has(w) && TURNS.has(w));
}
