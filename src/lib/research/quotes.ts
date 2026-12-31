/** Is this quote really on the page? Code decides, never a model. */

/** Shorter than this and a match says nothing. */
const MIN_CHARS = 8;

const FOLD: Record<string, string> = {
  '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'", '`': "'", '´': "'",
  '“': '"', '”': '"', '„': '"', '‟': '"', '″': '"', '«': '"', '»': '"',
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '―': '-', '−': '-',
  '…': '...',
};
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/;

/** The folded text, and for each of its characters where that came from. */
function fold(text: string): { out: string; at: number[] } {
  let out = '';
  const at: number[] = [];
  let space = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (INVISIBLE.test(ch)) continue;
    if (/\s/.test(ch)) {
      space = out.length > 0;
      continue;
    }
    if (space) {
      out += ' ';
      at.push(i - 1);
      space = false;
    }
    const mapped = FOLD[ch] ?? (ch.toLowerCase().length === 1 ? ch.toLowerCase() : ch);
    for (const c of mapped) {
      out += c;
      at.push(i);
    }
  }
  return { out, at };
}

const wordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/** Where the quote is, in the page's own words; null when it is not there. */
export function locateQuote(text: string, quote: string): { start: number; quote: string } | null {
  // Models wrap a quote in quote marks and finish it with their own full stop.
  const wanted = fold(quote).out.replace(/^["'\s]+|["'\s]+$/g, '').replace(/[.,;:]+$/, '').trim();
  if (wanted.length < MIN_CHARS) return null;
  const page = fold(text);
  for (let from = page.out.indexOf(wanted); from !== -1; from = page.out.indexOf(wanted, from + 1)) {
    const end = from + wanted.length;
    // Not from the middle of a word or a number: "12 per cent" is not inside "112 per cent".
    if (wordChar(wanted[0]) && wordChar(page.out[from - 1])) continue;
    if (wordChar(wanted[wanted.length - 1]) && wordChar(page.out[end])) continue;
    const start = page.at[from];
    return { start, quote: text.slice(start, page.at[end - 1] + 1) };
  }
  return null;
}
