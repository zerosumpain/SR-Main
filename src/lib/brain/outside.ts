// src/lib/brain/outside.ts
//
// What may leave the house. An ambition's question goes to a search or a research
// run with everything of his taken out. The model that words it is told to leave
// those out; this does not rely on that. PURE: `outside.server.ts` reads the names.
//
// SR-Jkai-Core's `jkai/thinking/mull.ts` holds the same rules for its own thinking.

const PRIVATE: readonly RegExp[] = [
  /\bhttps?:\/\/\S+/gi,
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g,
  /\b\d+(?:\.\d+)?\s?(?:bpm|kg|lbs?|stones?|ms|mmol(?:\/l)?|mmhg|kcal|%)(?![a-z])/gi,
  /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/gi,
  /\+?\d[\d ()-]{8,}\d/g,
  /\b(?=[A-Z\d-]*\d)[A-Z\d-]{9,}\b/g,
];
/** What he has, owes or is paid. A budget he gave for the thing itself is part of the question. */
const MONEY: readonly RegExp[] = [
  /(?:£|\$|€)\s?\d[\d,]*(?:\.\d+)?\s?(?:k|m)?\b/gi,
  /\b\d[\d,]*(?:\.\d+)?\s?(?:pounds|quid|euros?|dollars|gbp|eur|usd)\b/gi,
];

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** First names that are words too. One that opens a sentence may be only the word ("Will it…"); any other name is a name. */
const ALSO_A_WORD = /^(?:Will|May|April|June|August|Summer|Autumn)$/;
const onlyAWord = (name: string, all: string, at: number): boolean => ALSO_A_WORD.test(name) && /(?:^|[.?!:]\s*)$/.test(all.slice(0, at));

export interface His {
  /** Everybody his graph knows by name. */
  people: readonly string[];
  /** Where he works, lives and goes, and what is in his diary, by name. */
  named: readonly string[];
}

/**
 * The question with anything of his taken out. `budget` keeps sums of money:
 * only for one he said himself as a limit on what is being looked for.
 */
export function forOutside(text: string, his: His, o: { max?: number; budget?: boolean } = {}): string {
  let out = text;
  for (const re of [...PRIVATE, ...(o.budget ? [] : MONEY)]) out = out.replace(re, ' ');
  return withoutNames(out, his).replace(/\s+([,.;:?!])/g, '$1').replace(/\s+/g, ' ').trim().slice(0, o.max ?? 600).trim();
}

/** Does it name somebody he knows, or somewhere that is his? */
export const namesHis = (text: string, his: His): boolean => withoutNames(text, his) !== text;

function withoutNames(text: string, his: His): string {
  let out = text;
  for (const name of his.named.map((n) => n.trim())) {
    // Three letters or fewer count only as initials, written as he writes them: "Gym" is a word.
    const initials = name.length <= 3;
    if (initials && !/\p{Lu}.*\p{Lu}/u.test(name)) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, initials ? 'gu' : 'giu'), ' ');
  }
  for (const name of his.people.map((n) => n.trim()).filter((n) => n.length > 2)) {
    const whole = name.includes(' ');
    out = out.replace(new RegExp(`(?<![\\p{L}])${escaped(name)}(?![\\p{L}])`, whole ? 'giu' : 'gu'), (m, at: number) => (!whole && onlyAWord(m, out, at) ? m : 'someone'));
    const first = name.split(/\s+/)[0];
    if (first !== name && first.length > 2) {
      out = out.replace(new RegExp(`(?<![\\p{L}])${escaped(first)}(?![\\p{L}])`, 'gu'), (m, at: number, all: string) => (onlyAWord(m, all, at) ? m : 'someone'));
    }
  }
  return out;
}
