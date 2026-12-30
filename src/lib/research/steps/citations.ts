/** The writer's words, checked: citations that resolve, and no address it was not given. PURE. */
import { CITATION, JOINED, listed, outsideCode } from '../marks';
import { isJudgement } from './judgement';

export function citedNumbers(markdown: string): number[] {
  const out = new Set<number>();
  outsideCode(markdown, (text) => {
    for (const m of text.matchAll(CITATION)) for (const n of listed(m[1])) out.add(n);
    return text;
  });
  return [...out].sort((a, b) => a - b);
}

/** Keep only citations of pages the writer was really given. */
export function dropUnknown(markdown: string, known: ReadonlySet<number>): string {
  return outsideCode(markdown, (text) =>
    text
      // "fares rose[3]" is given its space; anything else against a word may be an index, and stays.
      .replace(JOINED, (whole, inner: string) => (listed(inner).every((n) => known.has(n)) ? ` ${whole}` : whole))
      .replace(CITATION, (_, inner: string) => {
        const keep = listed(inner).filter((n) => known.has(n));
        return keep.length ? `[${keep.join(', ')}]` : '';
      })
      .replace(/\s*\[F\d+(?:\s*,\s*F\d+)*\]/g, '')
      .replace(/[ \t]+([.,;:])/g, '$1'),
  );
}

/**
 * No pictures, no markup and no links of the writer's own. It has read
 * strangers' pages and, for the owner, his files: an address it made up could
 * carry one to the other when the report is opened.
 */
export function tame(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, (_, words: string) => (/^[\d,;\s]+$/.test(words) ? `[${words}]` : words))
    .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, '')
    .replace(/<\/?[a-z!][^>]*>/gi, '')
    .replace(/\b(?:https?:)?\/\/[^\s)\]]+/gi, '')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

/**
 * The writer is handed findings with a standing each. A reader was not, so no
 * word of that reaches them. The words quoted from a page are left as they are.
 */
export const forTheReader = (text: string): string =>
  text.split(/("[^"\n]*"|\u201c[^\u201d\n]*\u201d)/).map((part, i) => (i % 2 ? part : part
    .replace(/\b(the|these|those|neither|either|any|no) (?:supplied|provided) (?=(?:findings?|checks?|evidence|material|notes|page details|pages?|sources?)\b)/gi, '$1 ')
    .replace(/\b(is|are|was|were) marked (?:as )?single(?:[- ]source)?\b/gi, '$1 from one source')
    .replace(/\b(is|are|was|were) marked (?:as )?(agreed|disputed|contradicted)\b/gi, '$1 $2'))).join('');

/** Markdown as one run of plain words, citations taken out. */
export function plainWords(markdown: string): string {
  return tame(markdown)
    .replace(CITATION, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`]+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
}

/** Holds the place of a full stop that ends nothing, so that it can be put back. */
const HELD = '\uE000';
const NOT_AN_END = /\b(e\.g|i\.e|etc|vs|cf|al|Dr|Mr|Mrs|Ms|Prof|St|No|pp?|approx)\.(?=\s)/gi;

/** Where the writer gives its own weighing: all of the text, none of it, or under these headings (small letters). */
export type Ours = boolean | ReadonlySet<string>;

/** Each line in order: its sentences, or null where it is a heading, a table, code or a rule. `lead` is a list's own mark. */
function linesOf(markdown: string, where: Ours = false): Array<{ raw: string; lead: string; sentences: string[] | null; ours: boolean }> {
  let code = false;
  let ours = where === true;
  let level = 0;
  return markdown.split('\n').map((raw) => {
    const fence = /^\s*```/.test(raw);
    if (fence) code = !code;
    const line = raw.trim();
    const heading = code || typeof where === 'boolean' ? null : /^(#{1,6})\s+(.*?)[\s#:]*$/.exec(line);
    if (heading && typeof where !== 'boolean') {
      const named = where.has(heading[2].replace(/[*_]+/g, '').toLowerCase());
      // A heading below one of ours is part of it.
      if (named || heading[1].length <= level) [ours, level] = [named, heading[1].length];
    }
    if (fence || code || !line || /^#{1,6}\s/.test(line) || line.startsWith('|') || /^[-*_]{3,}$/.test(line)) return { raw, lead: '', sentences: null, ours };
    const lead = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?/.exec(raw)![0];
    const text = raw
      .slice(lead.length)
      .replace(NOT_AN_END, `$1${HELD}`)
      // "Fees rose. [3]" cites the sentence before it.
      .replace(/([.!?])\s*((?:\[\d[\d,;\s]*\]\s*)+)/g, (_, stop: string, marks: string) => ` ${marks.trim()}${stop} `)
      .trim();
    return { raw, lead, ours, sentences: text.split(/(?<=[.!?]["'\u201d\u2019)]?)\s+(?=["'\u201c\u2018(*_]*[\p{Lu}\p{N}])/u) };
  });
}

const wordsIn = (sentence: string): string[] => sentence.replace(CITATION, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const isStatement = (sentence: string) => wordsIn(sentence).length >= 5 && !/[?:]["')*_]*$/.test(sentence);

/** Statements that ought to have a source: not headings, tables, questions, or a line that introduces a list. */
export const sentencesOf = (markdown: string): string[] =>
  linesOf(markdown).flatMap((l) => (l.sentences ?? []).filter(isStatement).map((s) => s.replaceAll(HELD, '')));

/** The only words a sentence may use and still be about the answer, not about the world. */
const LINKING = new Set(
  ('a an the and or but so yet nor to of in on at as by for from with into is are was were be been it its this that these those there here they them what which how why who where when ' +
   'both all each some none other others another one two three four five six first second third last next then also again still only not no below above before after together ' +
   'overall however therefore finally further more most less very quite rather far taken broadly briefly simply put short sum up out same different differ differs differing disagree disagrees ' +
   'agree agrees mixed clear unclear weak strong thin settled unsettled direction we you important worth noting keep mind remember ' +
   'answer answers question questions source sources page pages finding findings evidence research section sections part parts point points thing things reason reasons way ways matter matters ' +
   'option options side sides view views picture account accounts case detail details follow follows following look looks consider weigh stand stands turn turns come comes set sets explain explains').split(' '),
);
/** "The pages do not say what it costs": what was read being silent or divided has no page to cite. */
const ABOUT_THE_READING =
  /^(?:(?:however|but|so|still|also|yet|overall),?\s+)?(?:(?:the|these|those|both|all|none|neither|of|no|two)\s+){0,3}(?:pages?|sources?|findings|studies|papers|documents)(?:\s+(?:read|found|here|listed|seen))?\s+(?:(?:do|does|did)(?:\s+not|n['\u2019]t)\s+(?:say|state|give|mention|cover|settle|answer|explain|agree)|disagree|differ|conflict|(?:are|were)\s+(?:silent|divided|split))\b(?!.*(?:[,;:\d]|\b(?:and|but|because|although|though|while|since|as)\b))/i;
const isLinking = (sentence: string) => wordsIn(sentence).every((w) => LINKING.has(w)) || ABOUT_THE_READING.test(sentence.replace(/^[\s"'*_(]+/, ''));

const isCited = (s: string, known: ReadonlySet<number>) => citedNumbers(s).some((n) => known.has(n));
/** It says something of the world and names no page. */
const bare = (s: string, known: ReadonlySet<number>, ours: boolean) => isStatement(s) && !isCited(s, known) && !isLinking(s) && !isJudgement(s, ours);

/** The words Studio puts after a sentence that rests on nothing. */
const NO_SOURCE = '(no source)';

/**
 * Say so after every statement that names no page, in the text itself, so that
 * it is seen wherever the answer goes: the page, a report, the phone, read aloud.
 */
export function markUnsourced(markdown: string, known: ReadonlySet<number>, where: Ours = false): string {
  const marked = (s: string, ours: boolean) => bare(s, known, ours) && !s.includes(NO_SOURCE);
  return linesOf(markdown, where)
    .map(({ raw, lead, sentences, ours }) =>
      sentences?.some((s) => marked(s, ours))
        ? lead + sentences.map((s) => (marked(s, ours) ? s.replace(/\s*([.!]*["'\u201d\u2019)*_]*)$/, ` ${NO_SOURCE}$1`) : s)).join(' ').replaceAll(HELD, '.')
        : raw)
    .join('\n');
}

/** Of the statements that need a source, how many have one. The writer's own judgement needs none and is not counted. */
export function measureCited(texts: Array<{ markdown: string; ours?: Ours }>, known: ReadonlySet<number>): { sentences: number; cited: number } {
  const all = texts.flatMap((t) => linesOf(t.markdown, t.ours).flatMap((l) => (l.sentences ?? []).filter(isStatement).map((s) => ({ s, ours: l.ours }))));
  const cited = all.filter(({ s }) => isCited(s, known)).length;
  return { cited, sentences: cited + all.filter(({ s, ours }) => bare(s, known, ours)).length };
}
export const shareCited = (c: { sentences: number; cited: number }): number => (c.sentences ? c.cited / c.sentences : 1);
