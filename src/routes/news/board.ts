/**
 * The news desk as a departures board: which five stories go up on it, and how
 * each is set out on one run of flaps. The flaps themselves are $lib/now/flaps.
 */
import { boardRows, COUNT_FLAPS, countFlaps } from '$lib/now/flaps';
import type { NewsSort, NewsStory, NewsView } from '$lib/news/types';

export const LINES = 5;
const TIME = 5;
const CODE = 3;
/** Time and source, each with a blank flap after it. */
const LEAD = TIME + 1 + CODE + 1;

/** Two boards, the wide one and the phone's (820px and below, as the clock has it). Neither depends on the window, so the server can set them. */
export const WIDE = { cols: 60, rows: 2 } as const;
export const PHONE = { cols: 24, rows: 4 } as const;

/** What the big figure on a line counts, on the board and in the list, and what the lamps are to scale with. */
export type Measure = 'points' | 'heat';
export const measureOf = (sort: NewsSort): Measure => (sort === 'heat' ? 'heat' : 'points');
/** Heat is kept as 0 to 1 and read out of a hundred. */
export const heatOf = (s: Pick<NewsStory, 'heat'>): number => Math.round(Math.min(1, Math.max(0, s.heat)) * 100);
export const figureOf = (s: Pick<NewsStory, 'heat' | 'score'>, by: Measure): number => (by === 'heat' ? heatOf(s) : s.score);

/**
 * The five for the board, and the rest in the order they came. `stories` is
 * already filtered and in order. Time is not a judgement, so on the two views
 * that are about what matters a desk in time order still puts up the five with
 * the most points. Heat breaks ties, which is every story in a lane that has no
 * votes; it does not choose, because the newest item of a feed without votes is
 * always at full heat and five of those would hold the board all day.
 */
export function pickBoard(stories: readonly NewsStory[], view: NewsView, sort: NewsSort): { top: NewsStory[]; rest: NewsStory[] } {
  const ranked = sort === 'time' && (view === 'top' || view === 'best') ? stories.toSorted((a, b) => b.score - a.score || b.heat - a.heat) : stories;
  const top = ranked.slice(0, LINES);
  const up = new Set(top.map((s) => s.key));
  return { top, rest: stories.filter((s) => !up.has(s.key)) };
}

const london = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o });
const CLOCK = london({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DATE = london({ year: 'numeric', month: '2-digit', day: '2-digit' });
const WEEKDAY = london({ weekday: 'short' });
const MONTH = london({ month: 'short' });
const DAY = london({ day: '2-digit' });

/** Five flaps: "14:32" today, "MON" in the last week, "12DEC" for anything else. `now` is when the desk was gathered, so server and browser agree. */
export function flapTime(iso: string, now: string): string {
  const at = new Date(iso);
  const from = new Date(now);
  if (!Number.isFinite(+at) || !Number.isFinite(+from)) return ' '.repeat(TIME);
  const age = +from - +at;
  const text = DATE.format(at) === DATE.format(from) ? CLOCK.format(at) : age > 0 && age < 6 * 86_400_000 ? WEEKDAY.format(at) : `${DAY.format(at)}${MONTH.format(at).slice(0, 3)}`;
  return text.toUpperCase().padEnd(TIME).slice(0, TIME);
}
export const flapCode = (code: string): string => code.slice(0, CODE).padEnd(CODE);

export interface Line {
  rows: string[];
  figures: [number, number][];
  /** The headline did not fit, so it has to be printed in full as well. */
  cut: boolean;
}
/** One story on one run of flaps. Always the same number of rows, so a line that changes turns over and never moves the page. */
export function boardLine(s: { title: string; time: string; code: string; figure: number } | null, small: boolean): Line {
  const { cols, rows } = small ? PHONE : WIDE;
  const figures: [number, number][] = [[0, LEAD - 1], [cols - COUNT_FLAPS, cols]];
  const blank = ' '.repeat(cols);
  if (!s) return { rows: Array.from({ length: rows }, () => blank), figures, cut: false };
  const lead = `${s.time} ${flapCode(s.code)} `;
  const count = countFlaps(s.figure).slice(-COUNT_FLAPS);
  const across = small ? cols : cols - LEAD - 1 - COUNT_FLAPS;
  const set = boardRows(s.title, across, small ? rows - 1 : rows);
  const words = set.rows.map((r) => r + ' '.repeat(across - [...r].length));
  const lines = small
    ? [lead.padEnd(cols - COUNT_FLAPS) + count, ...words]
    : words.map((w, i) => (i ? ' '.repeat(LEAD) : lead) + w + ' ' + (i ? ' '.repeat(COUNT_FLAPS) : count));
  return { rows: Array.from({ length: rows }, (_, i) => lines[i] ?? blank), figures, cut: set.cut };
}
/** Something for the board to say when there is nothing to put on it. */
export function boardNotice(text: string, small: boolean): Line {
  const { cols, rows } = small ? PHONE : WIDE;
  const set = boardRows(text, small ? cols : cols - LEAD, rows).rows.map((r) => (small ? r : ' '.repeat(LEAD) + r).padEnd(cols));
  return { rows: Array.from({ length: rows }, (_, i) => set[i] ?? ' '.repeat(cols)), figures: [], cut: false };
}
