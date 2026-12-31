/** Citations as they are written in the text: `[3]` or `[7, 14]`. PURE. */

const LIST = String.raw`\[([1-9]\d{0,3}(?:\s*[,;]\s*[1-9]\d{0,3})*)\](?!\()`;
const WORD = String.raw`[\p{L}\p{N}_]`;

/**
 * Not the words of a Markdown link, not a range such as `[0, 1]` (pages are
 * numbered from 1), and not an index, which follows its word with no space.
 */
export const CITATION = new RegExp(String.raw`(?<!${WORD}(?:\[[^\]]*\])*)${LIST}`, 'gu');
/** A citation written hard against the word before it, or an index: only the pages held can tell. */
export const JOINED = new RegExp(String.raw`(?<=${WORD})${LIST}`, 'gu');

export const listed = (inner: string): number[] => [...new Set(inner.split(/[,;]/).map((n) => Number(n.trim())))];

const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
/** Change Markdown everywhere but inside its code. */
export const outsideCode = (markdown: string, change: (text: string) => string): string =>
  markdown.split(CODE).map((part, i) => (i % 2 ? part : change(part))).join('');

/** What follows a finding: the pages that bear it out, then those that speak against it. */
export const marksOf = (cites: number[], against: number[]): string =>
  `${cites.length ? ` [${cites.join(', ')}]` : ''}${against.length ? ` (against: ${against.join(', ')})` : ''}`;
/** The same marks, to take out again. */
export const MARKS = /\s*(?:\[\d[\d,;\s]*\]|\(against: \d[\d,\s]*\))/g;
