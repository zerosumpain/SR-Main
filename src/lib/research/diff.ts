/** What a page says now against what it said, paragraph by paragraph, with the noise taken out. */

export interface Change {
  op: 'added' | 'removed';
  text: string;
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? )?';
const DATE = `${DAY}(?:\\d{4}-\\d\\d-\\d\\d(?:t[\\d:.+z-]+)?|\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th)? ${MONTH}(?: \\d{4})?|${MONTH} \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|${MONTH} \\d{4})`;
const TIME = '(?:,? (?:at )?\\d{1,2}[:.]\\d\\d(?::\\d\\d)?(?: ?[ap]\\.?m\\.?)?(?: ?(?:gmt|bst|utc))?)?';

// Only dates that stamp the page. A date inside a sentence, such as a deadline, is what the page says.
const STAMP = new RegExp(
  `(?:last (?:updated|modified|reviewed|checked|edited)|page (?:updated|generated)|updated|published|posted|retrieved|accessed|today is)(?: on)?:? ?${DATE}${TIME}`,
  'g',
);
const ONLY_DATE = new RegExp(`^${DATE}${TIME}$`);
const AGO = /\b(?:\d+|an?|a few) (?:second|sec|minute|min|hour|hr|day|week|month|year)s? ago\b|\b(?:yesterday|just now)\b/g;
const COUNTER = /\b[\d,.]+ ?[km]? (?:views?|reads?|comments?|shares?|likes?|followers?|subscribers?|replies|upvotes?|online|people (?:are )?(?:viewing|reading))\b|\b(?:views|comments|shares|likes): ?[\d,.]+[km]?\b|\b\d+ min(?:ute)? read\b/g;
const COOKIE = /\b(?:we use cookies|this (?:site|website) uses cookies|accept (?:all )?cookies|reject (?:all )?cookies|cookie (?:settings|preferences|policy|consent)|manage (?:your )?cookies)\b/;
const FURNITURE = /^(?:share(?: this (?:page|article))?|print(?: this page)?|back to top|skip to (?:main )?content|advertisement|loading\.*|read more|copyright .*|© .*)$/;

/** The part of a paragraph that means something; empty when none of it does. */
export function normalise(paragraph: string): string {
  const p = paragraph.toLowerCase().replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  // A short paragraph about cookies is a banner; a long one is an article about them.
  if (p.length < 400 && COOKIE.test(p)) return '';
  const rest = p.replace(STAMP, ' ').replace(AGO, ' ').replace(COUNTER, ' ').replace(/\s+/g, ' ').trim();
  if (ONLY_DATE.test(rest) || FURNITURE.test(rest)) return '';
  return /[\p{L}\p{N}]/u.test(rest) ? rest : '';
}

const paragraphs = (text: string) =>
  text.split(/\n+/).map((raw) => ({ raw: raw.trim(), key: normalise(raw) })).filter((p) => p.key);

/** The meaningful content as one string: two reads that match it say the same thing. */
export const essence = (text: string): string => paragraphs(text).map((p) => p.key).sort().join('\n');

/** Removed then added. A paragraph that only moved is not a change. */
export function diffText(before: string, after: string): Change[] {
  const missing = (from: string, against: string): string[] => {
    const have = new Map<string, number>();
    for (const p of paragraphs(against)) have.set(p.key, (have.get(p.key) ?? 0) + 1);
    return paragraphs(from)
      .filter((p) => {
        const n = have.get(p.key) ?? 0;
        if (n) have.set(p.key, n - 1);
        return !n;
      })
      .map((p) => p.raw);
  };
  return [
    ...missing(before, after).map((text): Change => ({ op: 'removed', text })),
    ...missing(after, before).map((text): Change => ({ op: 'added', text })),
  ];
}
