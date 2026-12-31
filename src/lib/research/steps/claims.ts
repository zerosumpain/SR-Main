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

const literal = (s: string) => s.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['\u2018\u2019]/g, `['\u2018\u2019]`);
/** "; the page gives no effect size", "; funding and uncertainty are not stated": what a page leaves out is not a finding. */
const LEFT_OUT = [
  /;\s*(?:and |but )?(?:the|this) (?:web ?)?(?:page|article|abstract) (?:gives? no|says? nothing|has no|does not)\b[^;]*$/i,
  /;\s*(?:and |but )?(?:the |its )?(?:numerical )?(?:study design|effect size|sample size|uncertainty|funding|funder)\b[^;]*\b(?:is|are|was|were) not (?:stated|given|reported)\b[^;]*$/i,
];
const DATED = String.raw`(?: on \d{4}-\d{2}-\d{2}| on \d{1,2} \p{L}+ \d{4}| in \d{4})?`;
const SAID = /^(.{3,200}?)\s(says|states|reports|explains|teaches|notes)\s(that\s)?(.+)$/su;

/**
 * The thing itself, without the page it was read on: that is kept beside the
 * finding, and said in it, it keeps two publishers who agree from being joined.
 * An organisation that "says that" something is left alone: there, who says it
 * may be the point.
 */
export function bareClaim(content: string, page: { title?: string | null; publisher?: string | null }): string {
  let out = content.trim();
  for (let before = ''; before !== out; ) {
    before = out;
    for (const re of LEFT_OUT) out = out.replace(re, '.');
  }
  const [title, publisher] = [page.title, page.publisher].map((n) => (n && n.trim().length > 3 ? literal(n) : null));
  for (const name of [title, publisher]) {
    if (!name) continue;
    out = out
      .replace(new RegExp(String.raw`,? according to (?:the )?${name}(?=[.,;]|$)`, 'iu'), '')
      .replace(new RegExp(String.raw`,? reported (?:by|in) (?:the )?${name}${DATED},?(?= )`, 'iu'), '');
  }
  const said = SAID.exec(out);
  if (said && (said[3] || /^(?:says|states)$/.test(said[2])) && !/^(?:it|its|they|their|he|she|his|her|we|our|this|these)\b/i.test(said[4])) {
    const names = [title, publisher].filter((n) => n !== null);
    const ofPage = /\b(?:page|article)\b/i.test(said[1]) || (!!title && title.toLowerCase() !== publisher?.toLowerCase() && new RegExp(title, 'iu').test(said[1]));
    const rest = names.reduce((s, n) => s.replace(new RegExp(n, 'giu'), ' '), said[1]).replace(/\d{4}-\d{2}-\d{2}|['\u2019]s\b|\b(?:the|this|an?|page|article|by|from|on)\b|[^\p{L}\p{N}]/giu, '');
    if (ofPage && !rest) out = said[4][0].toUpperCase() + said[4].slice(1);
  }
  return out.length < 10 ? content : out;
}

/** "This page is kept by volunteers and checked each spring": the page on its own upkeep, never an answer to anything. */
export const aboutThePage = (quote: string): boolean =>
  !/[.!?]\s+\p{Lu}/u.test(quote.trim()) && /^\W*this (?:web ?page|page|web ?site|article) (?:is|was|has been) (?:last |regularly )?(?:kept|maintained|checked|updated|reviewed|edited|written|printed|published|hosted)\b/i.test(quote);

/** Everything the second says, the first says too, and something more. */
export function saysMore(a: string, b: string): boolean {
  const [x, y] = [wordsOf(a), wordsOf(b)];
  return y.size < x.size && [...y].every((w) => x.has(w));
}
