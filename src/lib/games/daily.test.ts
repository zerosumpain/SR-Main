import { describe, expect, it } from 'vitest';
import { dayBefore, forget, guess, londonDay, nudge, openDay, parseBook, points, streak, toWire, vote, weekOf, KEEP_DAYS, POOL, type DailyBook } from './daily';
import { QUESTIONS } from './daily-questions';
import { ANSWERS } from './words/answers';
import { isWord } from './wordle-race';

const NOON = Date.parse('2026-12-28T12:00:00Z'); // a Monday
const DAY = 86_400_000;
const JOHN = { id: 'p_john', name: 'John' };
const SAM = { id: 'p_sam', name: 'Sam' };
const KIM = { id: 'p_kim', name: 'Kim' };
const ALL = [JOHN, SAM, KIM];
const PEOPLE = new Set(ALL.map((p) => p.id));
const rng = () => 0.5;
const book = (): DailyBook => ({ days: [] });

/** Plays the day's word right first time. */
function win(b: DailyBook, id: string, now: number) {
  const d = openDay(b, now, rng);
  return guess(b, id, { date: d.date, word: d.word }, now, rng);
}
const wrong = (b: DailyBook, now: number, n: number) => ANSWERS.filter((w) => w !== openDay(b, now, rng).word).slice(0, n);

describe('the day', () => {
  it('is London’s, and the same word and question for everybody all day', () => {
    expect(londonDay(Date.parse('2026-06-30T23:30:00Z'))).toBe('2026-07-01');
    expect(londonDay(Date.parse('2026-12-30T23:30:00Z'))).toBe('2026-12-30');
    const b = book();
    const first = openDay(b, NOON, () => 0.2);
    expect(openDay(b, NOON + 3600_000, () => 0.9)).toBe(first);
    expect(isWord(first.word)).toBe(true);
  });

  it('repeats no word or question while the book remembers, and keeps only so many days', () => {
    const b = book();
    for (let i = 0; i < 60; i++) openDay(b, NOON + i * DAY, () => (i * 0.37) % 1);
    expect(b.days).toHaveLength(KEEP_DAYS);
    expect(new Set(b.days.map((d) => d.word)).size).toBe(KEEP_DAYS);
    expect(new Set(b.days.map((d) => d.question)).size).toBe(KEEP_DAYS);
  });

  it('has plenty of questions, each a whole one, none twice', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(QUESTIONS).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) expect(q).toMatch(/\?$/);
    expect(ANSWERS.length).toBeGreaterThan(POOL);
  });

  it('refuses a move for yesterday', () => {
    const b = book();
    const d = openDay(b, NOON, rng);
    expect(() => guess(b, SAM.id, { date: d.date, word: d.word }, NOON + DAY, rng)).toThrow(/new day/);
  });
});

describe('guessing', () => {
  it('takes six guesses, then stops; a refused guess costs nothing', () => {
    const b = book();
    const { date } = openDay(b, NOON, rng);
    expect(() => guess(b, SAM.id, { date, word: 'zzzzz' }, NOON, rng)).toThrow(/word list/);
    expect(() => guess(b, SAM.id, { date, word: 'cat' }, NOON, rng)).toThrow(/Five/);
    expect(b.days[0].plays[SAM.id]).toBeUndefined();
    const six = wrong(b, NOON, 6);
    six.forEach((word, i) => expect(guess(b, SAM.id, { date, word }, NOON, rng)).toBe(i === 5));
    expect(() => guess(b, SAM.id, { date, word: b.days[0].word }, NOON, rng)).toThrow(/finished/);
    expect(points(b.days[0].plays[SAM.id])).toBe(0);
  });
});

describe('what a phone is told', () => {
  it('nothing about the word, or how others did, until it has finished', () => {
    const b = book();
    win(b, SAM.id, NOON);
    const before = toWire(b, JOHN, ALL, NOON, rng);
    expect(JSON.stringify(before)).not.toContain(b.days[0].word);
    expect(before.others).toEqual([{ id: SAM.id, name: 'Sam', done: true, solved: null, marks: null }]);
    expect(before.week.find((w) => w.id === SAM.id)?.points).toBe(0);
    win(b, JOHN.id, NOON);
    const after = toWire(b, JOHN, ALL, NOON, rng);
    expect(after.word.answer).toBe(b.days[0].word);
    expect(after.others[0]).toMatchObject({ solved: true, marks: [Array(5).fill('correct')] });
    expect(after.week.find((w) => w.id === SAM.id)?.points).toBe(6);
  });

  it('how others answered only once it has answered, and yesterday’s in full', () => {
    const b = book();
    const { date } = openDay(b, NOON, rng);
    vote(b, SAM.id, { date, for: KIM.id }, PEOPLE, NOON, rng);
    expect(toWire(b, JOHN, ALL, NOON, rng).question).toMatchObject({ tally: null, answered: 1 });
    vote(b, JOHN.id, { date, for: SAM.id }, PEOPLE, NOON, rng);
    vote(b, JOHN.id, { date, for: KIM.id }, PEOPLE, NOON, rng);
    expect(toWire(b, JOHN, ALL, NOON, rng).question.tally).toEqual([{ id: KIM.id, name: 'Kim', votes: 2 }]);
    expect(() => vote(b, JOHN.id, { date, for: 'p_nobody' }, PEOPLE, NOON, rng)).toThrow(/family/);
    expect(toWire(b, SAM, ALL, NOON + DAY, rng).yesterday).toMatchObject({ tally: [{ name: 'Kim', votes: 2 }] });
  });
});

describe('streaks and weeks', () => {
  it('count finished days in a row; today not yet played does not break one', () => {
    const b = book();
    for (const i of [0, 1, 2]) win(b, SAM.id, NOON + i * DAY);
    expect(streak(b, SAM.id, londonDay(NOON + 3 * DAY))).toBe(3);
    expect(streak(b, SAM.id, londonDay(NOON + 4 * DAY))).toBe(0);
    expect(streak(b, SAM.id, londonDay(NOON + 2 * DAY))).toBe(3);
  });

  it('start on Monday', () => {
    expect(weekOf('2026-12-28')).toEqual(['2026-12-28']);
    expect(weekOf('2027-01-03')).toHaveLength(7);
    expect(dayBefore('2027-01-01')).toBe('2026-12-31');
  });
});

describe('the nudge', () => {
  it('goes once a day, in the daytime, to people who play and have not started', () => {
    const b = book();
    win(b, SAM.id, NOON);
    win(b, KIM.id, NOON);
    expect(nudge(b, SAM.id, NOON)).toEqual([]); // nobody has played before today
    win(b, SAM.id, NOON + DAY);
    expect(nudge(b, SAM.id, NOON + DAY + 9 * 3600_000)).toEqual([]); // 21:00
    expect(nudge(b, SAM.id, NOON + DAY)).toEqual([KIM.id]);
    expect(nudge(b, SAM.id, NOON + DAY)).toEqual([]);
  });
});

describe('the book', () => {
  it('survives storage, and anything odd in it', () => {
    const b = book();
    win(b, SAM.id, NOON);
    expect(parseBook(JSON.parse(JSON.stringify(b)))).toEqual(b);
    for (const bad of [null, 'x', 3, {}, { days: 1 }, { days: [null, { date: 'soon' }] }]) expect(parseBook(bad)).toEqual({ days: [] });
  });

  it('forgets a person completely', () => {
    const b = book();
    const { date } = openDay(b, NOON, rng);
    win(b, SAM.id, NOON);
    vote(b, KIM.id, { date, for: SAM.id }, PEOPLE, NOON, rng);
    const left = forget(b, [SAM.id]);
    expect(JSON.stringify(left)).not.toContain(SAM.id);
    expect(left.days[0].plays[KIM.id].vote).toBeNull();
  });
});
