/** The writer's words, checked: citations that resolve, and no address it was not given. PURE. */
import { CITATION, JOINED, listed, outsideCode } from '../marks';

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

const NOT_AN_END = /\b(e\.g|i\.e|etc|vs|cf|al|Dr|Mr|Mrs|Ms|Prof|St|No|pp?|approx)\.(?=\s)/gi;

/** Statements that ought to have a source: not headings, tables, questions, or a line that introduces a list. */
export function sentencesOf(markdown: string): string[] {
  const out: string[] = [];
  let code = false;
  for (const raw of markdown.split('\n')) {
    if (/^\s*```/.test(raw)) {
      code = !code;
      continue;
    }
    const line = raw.trim();
    if (code || !line || /^#{1,6}\s/.test(line) || line.startsWith('|') || /^[-*_]{3,}$/.test(line)) continue;
    const text = line
      .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
      .replace(NOT_AN_END, '$1')
      // "Fees rose. [3]" cites the sentence before it.
      .replace(/([.!?])\s*((?:\[\d[\d,;\s]*\]\s*)+)/g, (_, stop: string, marks: string) => ` ${marks.trim()}${stop} `);
    for (const s of text.split(/(?<=[.!?]["'\u201d\u2019)]?)\s+(?=["'\u201c\u2018(*_]*[\p{Lu}\p{N}])/u)) {
      const said = s.trim();
      const words = said.replace(CITATION, ' ').match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
      if (words >= 5 && !/[?:]["')*_]*$/.test(said)) out.push(said);
    }
  }
  return out;
}

export function measureCited(markdowns: string[], known: ReadonlySet<number>): { sentences: number; cited: number } {
  const all = markdowns.flatMap(sentencesOf);
  return { sentences: all.length, cited: all.filter((s) => citedNumbers(s).some((n) => known.has(n))).length };
}
export const shareCited = (c: { sentences: number; cited: number }): number => (c.sentences ? c.cited / c.sentences : 1);
