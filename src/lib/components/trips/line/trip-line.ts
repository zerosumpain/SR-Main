// The Line of a trip: the iPhone app's own idea, brought to /trips (28 Dec
// 2026). A sentence, then one line down the left with a stop for the whole
// trip, a stop for each day and the few things to deal with. It is the page's
// only navigation: it says where you are, what each day holds and what is
// still open. Solid through the days that are planned, dotted to those with
// room in them. PURE.

import type { Ground } from '$lib/now/palette';
import { dayBrief } from '$lib/trips/stages';
import { DAY_STAGES, type DayStage, type LocalDate, type PlannedDay } from '$lib/trips/model';
import { countWord, stampDate, weekday } from '../notes/notes';

/** Each day has one colour, wherever it is drawn: its disc, its page, the map. After five they come round again; the number always says which. */
export const DAY_GROUNDS: readonly Ground[] = ['orange', 'petrol', 'olive', 'pale', 'cream'];
export const dayGround = (i: number): Ground => DAY_GROUNDS[((i % DAY_GROUNDS.length) + DAY_GROUNDS.length) % DAY_GROUNDS.length];
/** The colour of a day as a line or a mark on the page: leaning to the page's own ink, so it reads by day and by night. */
const PAINT: Record<string, string> = { orange: '--c-orange', petrol: '--c-petrol', olive: '--c-olive', pale: '--c-pale', cream: '--text-primary' };
export const dayPaint = (i: number): string => `color-mix(in srgb, var(${PAINT[dayGround(i)]}) 74%, var(--text-primary))`;

export type View = 'trip' | 'book' | 'decide' | 'know' | LocalDate;
const NAMED = ['book', 'decide', 'know'];

export function readView(q: URLSearchParams, dates: LocalDate[]): View {
  const day = q.get('day');
  if (day && dates.includes(day)) return day;
  const v = q.get('view');
  return v && NAMED.includes(v) ? (v as View) : 'trip';
}
export const viewHref = (v: View): string => (v === 'trip' ? '?' : NAMED.includes(v) ? `?view=${v}` : `?day=${v}`);

export interface OpenPartRef {
  date: LocalDate;
  stage: DayStage;
  meal: boolean;
}

export interface DayStop {
  date: LocalDate;
  n: number;
  ground: Ground;
  weekday: string;
  stamp: string;
  /** "Roman Forum, Capitoline Museums and 2 more" */
  line: string;
  /** Morning, lunch, afternoon, evening: filled or not. */
  meter: Array<{ stage: DayStage; full: boolean }>;
  /** How many places it holds. */
  places: number;
  /** Mornings and afternoons with room in them. */
  open: number;
  gone: boolean;
}

/** The first two places, then how many more. */
export function dayLine(day: PlannedDay): string {
  const names = day.stops.filter((s) => s.kind === 'wish').map((s) => s.title);
  if (!names.length) return day.stops.some((s) => s.kind === 'transport') ? 'Travelling' : 'Nothing planned yet';
  const more = names.length - 2;
  return more > 0 ? `${names[0]}, ${names[1]} and ${more} more` : names.join(' and ');
}

export function dayStops(days: PlannedDay[], open: OpenPartRef[], today: LocalDate): DayStop[] {
  return days.map((day, i) => {
    const mine = open.filter((o) => o.date === day.date);
    const brief = dayBrief(day);
    return {
      date: day.date,
      n: i + 1,
      ground: dayGround(i),
      weekday: weekday(day.date),
      stamp: stampDate(day.date),
      line: day.date < today ? dayLine(day).replace(' yet', '') : dayLine(day),
      meter: DAY_STAGES.map((stage) => ({ stage, full: !mine.some((o) => o.stage === stage) && brief[stage].length > 0 })),
      places: day.stops.filter((s) => s.kind === 'wish').length,
      open: mine.filter((o) => !o.meal).length,
      gone: day.date < today,
    };
  });
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the page opens on, as the app's pages do: one sentence that says how things stand. */
export function lineSentence(place: string, stops: DayStop[]): string {
  if (!stops.length) return `${place}, and nothing planned yet.`;
  const n = stops.length;
  const head = `${capital(countWord(n))} ${n === 1 ? 'day' : 'days'} in ${place}.`;
  if (stops.every((s) => s.gone)) return head;
  if (stops.every((s) => !s.places)) return `${head} Nothing chosen yet.`;
  const days = stops.filter((s) => s.open && !s.gone).length;
  if (!days) return `${head} Every day has a plan.`;
  return `${head} ${days === n ? (n === 1 ? 'It still has' : 'Each still has') : `${capital(countWord(days))} still ${days === 1 ? 'has' : 'have'}`} room.`;
}

// ── What to do next ────────────────────────────────────────────────────────

export type StepKey = 'who' | 'stay' | 'shape' | 'gaps' | 'book';
export interface Step {
  key: StepKey;
  label: string;
  done: boolean;
}

export interface StepFacts {
  travellers: number;
  stays: number;
  hasPlan: boolean;
  /** Ways to do the trip waiting to be chosen. */
  shapes: number;
  openParts: number;
  toBook: number;
}

/** The few things between an idea and a trip, in order. Research and the times are the planner's; these are theirs. */
export function steps(f: StepFacts): Step[] {
  return [
    { key: 'who', label: 'Who is going', done: f.travellers > 0 },
    { key: 'shape', label: 'Choose a plan', done: f.hasPlan && f.shapes === 0 },
    { key: 'stay', label: 'Where you’re staying', done: f.stays > 0 },
    { key: 'gaps', label: 'Fill the gaps', done: f.hasPlan && f.shapes === 0 && f.openParts === 0 },
    { key: 'book', label: 'Book ahead', done: f.hasPlan && f.shapes === 0 && f.toBook === 0 },
  ];
}
export const nextStep = (s: Step[]): Step | null => s.find((x) => !x.done) ?? null;
