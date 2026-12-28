import { describe, expect, it } from 'vitest';
import type { SchoolCalendar } from './forecast';
import type { Category } from './patterns';
import { LIKELY, expectedOn, lapsedHabits, plusDays, scoreAhead, weekAhead, weekdayOf, windowsOf, type DayAt, type Learned } from './week-ahead';

/** A Tuesday. */
const TODAY = '2026-11-24';
const cal = (holidays: Array<{ from: string; to: string; label?: string }> = []) => ({ schoolIds: new Set(['school']), holidays }) as unknown as SchoolCalendar;
const at = (date: string, what: string, over: Partial<DayAt> = {}): DayAt => ({ subject: 'alex', what, placeId: what, category: 'sport' as Category, date, arrive: 1080, leave: 1140, with: [], ...over });
const back = Array.from({ length: 84 }, (_, i) => plusDays(TODAY, -(i + 1)));
const learned = (list: DayAt[], seen = back): Learned => ({ at: list, seen: seen.map((date) => ({ subject: 'alex', date, away: false })), homeId: 'home', parts: [] });
const tuesdays = back.filter((d) => weekdayOf(d) === 1);

describe('what a day is likely to hold', () => {
  it('calls a club gone to every Tuesday likely on a Tuesday, and on no other day', () => {
    const l = learned(tuesdays.map((d) => at(d, 'club')));
    const [e] = expectedOn(l, TODAY, TODAY, cal());
    expect(e).toMatchObject({ what: 'club', went: 12, of: 12, arrive: 1080, leave: 1140 });
    expect(e.chance).toBeGreaterThanOrEqual(LIKELY);
    expect(e.chance).toBeLessThan(1);
    expect(expectedOn(l, plusDays(TODAY, 1), TODAY, cal())).toEqual([]);
  });
  it('does not make a habit of two visits, nor of three in a fortnight', () => {
    expect(expectedOn(learned(tuesdays.slice(0, 2).map((d) => at(d, 'club'))), TODAY, TODAY, cal())).toEqual([]);
    expect(expectedOn(learned(back.slice(0, 3).map((d) => at(d, 'club'))), TODAY, TODAY, cal()).filter((e) => e.chance >= LIKELY)).toEqual([]);
  });
  it('predicts from what came before, and never from the day itself', () => {
    const l = learned(tuesdays.map((d) => at(d, 'club')));
    expect(expectedOn(l, tuesdays[11], tuesdays[11], cal())).toEqual([]);
  });
  it('expects no school in a school holiday, and does not count one against it', () => {
    const term = back.filter((d) => weekdayOf(d) < 5 && !(d >= '2026-10-26' && d <= '2026-10-30'));
    const l = learned(term.map((d) => at(d, 'school', { category: 'school', arrive: 500, leave: 900 }))), off = cal([{ from: '2026-10-26', to: '2026-10-30', label: 'Half term' }, { from: '2026-11-25', to: '2026-11-25', label: 'INSET day' }]);
    expect(expectedOn(l, TODAY, TODAY, off)[0]).toMatchObject({ what: 'school', went: 11, of: 11 });
    expect(expectedOn(l, '2026-11-25', TODAY, off)).toEqual([]);
  });
});

describe('the week', () => {
  const l = learned(tuesdays.map((d) => at(d, 'club')));
  it('has seven days, and predicts nothing of one they are away for', () => {
    const w = weekAhead(l, [], TODAY, { ...cal(), away: [{ subject: 'alex', title: 'A week by the sea', from: '2026-11-24', to: '2026-11-26' }] });
    expect(w).toHaveLength(7);
    expect(w[0]).toMatchObject({ away: 'A week by the sea', expected: [], house: [], out: {} });
    expect(w[3].away).toBeNull();
  });
  it('leaves out only the one who is away, and never says everyone is in without them', () => {
    const both: Learned = { ...l, at: [...l.at, ...tuesdays.map((d) => at(d, 'choir', { subject: 'sam' }))], seen: [...l.seen, ...back.map((date) => ({ subject: 'sam', date, away: false }))] };
    const [day] = weekAhead(both, [], TODAY, { ...cal(), away: [{ subject: 'alex', title: 'A conference', from: TODAY, to: TODAY }] });
    expect(day).toMatchObject({ away: null, gone: [{ subject: 'alex', title: 'A conference' }], full: [] });
    expect(day.expected.map((e) => e.subject)).toEqual(['sam']);
    expect(Object.keys(day.out)).toEqual(['sam']);
  });
  it('expects nobody at work on a day off, and does not count one against it', () => {
    const work = learned(tuesdays.slice(1).map((d) => at(d, 'office', { category: 'work' }))), off = (date: string) => ({ ...cal(), workIds: new Set(['office']), offWork: [{ subject: 'alex', title: 'Off', from: date, to: date }] });
    expect(expectedOn(work, TODAY, TODAY, off(TODAY))).toEqual([]);
    expect(expectedOn(work, TODAY, TODAY, cal())[0]).toMatchObject({ went: 11, of: 12 });
    expect(expectedOn(work, TODAY, TODAY, off(tuesdays[0]))[0]).toMatchObject({ went: 11, of: 11 });
  });
  it('carries what is in the diary for the day', () => {
    const plan = { key: 'k', title: 'Dentist', who: ['alex'], date: '2026-11-25', start: 540, end: 570, location: null }, w = weekAhead(l, [], TODAY, cal(), [plan]);
    expect(w.map((d) => d.plans?.length)).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });
  it('joins hours into a stretch, on three days or more', () => {
    const hours = Array.from({ length: 24 }, (_, h) => ({ empty: h >= 9 && h < 12 ? 0.8 : 0, full: 0, days: 5 }));
    expect(windowsOf(hours, 'empty')).toEqual([{ from: 540, to: 720, share: 0.8, days: 5 }]);
    expect(windowsOf(hours.map((h) => ({ ...h, days: 2 })), 'empty')).toEqual([]);
  });
});

describe('how good it has been', () => {
  it('counts school apart from everywhere else', () => {
    const l = learned([...tuesdays.map((d) => at(d, 'club')), ...back.filter((d) => weekdayOf(d) < 5).map((d) => at(d, 'school', { category: 'school', arrive: 500, leave: 900 }))]);
    const s = scoreAhead(l, TODAY, cal(), 21);
    expect(s.school).toEqual({ right: 15, of: 15 });
    expect(s.likely).toEqual({ right: 3, of: 3 });
    expect(s.arriveOut).toBe(0);
  });
  it('marks a call wrong when they did not go', () => {
    const l = learned(tuesdays.slice(1).map((d) => at(d, 'club')));
    expect(scoreAhead(l, TODAY, cal(), 7).likely).toEqual({ right: 0, of: 1 });
  });
});

describe('what has stopped', () => {
  it('notices three Tuesdays missed after two months of them', () => {
    expect(lapsedHabits(learned(tuesdays.slice(3).map((d) => at(d, 'club'))), TODAY, cal())).toEqual([expect.objectContaining({ placeId: 'club', weekday: 1, went: 9, of: 9, missed: 3 })]);
  });
  it('does not call two misses of a now-and-then thing stopped', () => {
    const list = tuesdays.slice(2).filter((_, i) => i % 3 !== 1).map((d) => at(d, 'club'));
    expect(lapsedHabits(learned(list), TODAY, cal())).toEqual([]);
  });
  it('says nothing when it moved to another day, or it was the holidays', () => {
    const gone = tuesdays.slice(3).map((d) => at(d, 'club'));
    expect(lapsedHabits(learned([...gone, at(plusDays(TODAY, -5), 'club')]), TODAY, cal())).toEqual([]);
    expect(lapsedHabits(learned(gone), TODAY, cal([{ from: plusDays(TODAY, -22), to: plusDays(TODAY, -1) }]))).toEqual([]);
  });
});
