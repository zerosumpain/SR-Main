// src/lib/brain/roundup.ts
//
// Sunday's round-up: the one message of a week with an ambition on, in place of
// the weekly digest (`daydream/act/loops.server.ts`). PURE and client-safe:
// the reasons a note is held for it, and how it is worded. Reading and keeping
// it is `roundup.server.ts`.

export const ROUNDUP_KEY = 'jkai.roundup';
/** Why a note that can wait did not interrupt him. On the feed like any `feed_only`. */
export const ROUNDUP_REASON = 'feed_only: round-up';
/** Something done by itself that is not about today: told on Sunday. */
export const DONE_REASON = 'feed_only: done by itself';
/** Other things shown; the rest are counted. */
export const BEST_SHOWN = 5;
const NOTES_PER_AIM = 3;
const LINE_MAX = 200;

export interface RoundUpNote {
  id: string;
  title: string;
  href: string;
}

export interface HeldNote extends RoundUpNote {
  ambitionId: string | null;
  score: number;
}

/** What one ambition's week came to. */
export interface AimWeek {
  id: string;
  words: string;
  /** The last thing found or measured for it this week. */
  moved: string | null;
  looks: number;
  /** Things done for it, as they were said at the time. */
  done: string[];
  /** Open questions and plans waiting on him. */
  needs: string[];
}

export interface RoundUp {
  /** When it was put together. */
  at: string;
  ambitions: Array<{ id: string; words: string; lines: string[]; notes: RoundUpNote[] }>;
  best: RoundUpNote[];
  /** Held notes not shown. */
  more: number;
  /** Notes left in the Mail room. */
  mail: number;
  /** The site's own week. */
  site: string[];
  /** How many things need him. */
  needs: number;
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const sentence = (s: string): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  const cut = t.length > LINE_MAX ? `${t.slice(0, LINE_MAX - 1).trimEnd()}…` : t;
  return /[.!?…]$/.test(cut) ? cut : `${cut}.`;
};

/** One or two lines: what moved and what jkai did, then what it needs from him. */
export function aimLines(w: AimWeek): string[] {
  const did = [
    ...(w.looks ? [`jkai looked at it ${w.looks === 1 ? 'once' : w.looks === 2 ? 'twice' : `${w.looks} times`}.`] : []),
    ...w.done.slice(0, 2).map(sentence),
    ...(w.done.length > 2 ? [`${count(w.done.length - 2, 'other thing')} done.`] : []),
  ];
  const first = [w.moved ? sentence(w.moved) : 'Nothing moved this week.', ...did].join(' ');
  return w.needs.length ? [first, `It needs from you: ${w.needs.map(sentence).join(' ')}`] : [first];
}

/** The week's held notes: each ambition's own, then the few best of the others and how many are left. */
export function roundUp(opts: { at: string; weeks: readonly AimWeek[]; held: readonly HeldNote[]; mail: number; site: readonly string[] }): RoundUp {
  const shown = new Set<string>();
  const plain = ({ id, title, href }: HeldNote): RoundUpNote => (shown.add(id), { id, title, href });
  const ranked = [...opts.held].sort((a, b) => b.score - a.score);
  const ambitions = opts.weeks.map((w) => ({ id: w.id, words: w.words, lines: aimLines(w), notes: ranked.filter((n) => n.ambitionId === w.id).slice(0, NOTES_PER_AIM).map(plain) }));
  const best = ranked.filter((n) => !shown.has(n.id)).slice(0, BEST_SHOWN).map(plain);
  return { at: opts.at, ambitions, best, more: opts.held.length - shown.size, mail: opts.mail, site: [...opts.site], needs: opts.weeks.reduce((n, w) => n + w.needs.length, 0) };
}

/** The push: counts only. No name, figure or title is in it; the detail is behind the link. */
export function roundUpText(r: RoundUp): { title: string; body: string } {
  const others = r.best.length + r.more;
  return {
    title: 'Your week with jkai is ready',
    body: [
      r.needs ? `${count(r.needs, 'thing')} ${r.needs === 1 ? 'needs' : 'need'} you.` : 'Nothing needs you.',
      `${count(r.ambitions.length, 'ambition')} on.`,
      ...(others ? [`${count(others, 'other thing')} to read.`] : []),
      ...(r.mail ? [`${count(r.mail, 'note')} from your mail.`] : []),
    ].join(' '),
  };
}
