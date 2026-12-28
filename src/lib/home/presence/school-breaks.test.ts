import { describe, expect, it } from 'vitest';
import { diaryItems, effectsOf, readDiary } from './diary';
import { diaryEntries, isBreak, type DiaryEntry } from './school-breaks';

/** The breaks the forecast goes by before jkai has read anything. */
const breaksFrom = (entries: DiaryEntry[]) => effectsOf(readDiary(diaryItems(entries.map((e) => ({ ...e, location: null, calendar: 'x' })), '2026-07-01', '2027-08-01'), {}, new Set(), ['ann'])).holidays;

describe('school breaks from the family calendar', () => {
  it('knows a break from a trip, a sale or a camp', () => {
    for (const t of ['School hols', 'Half term', 'Half-term', 'INSET day', 'School closed', 'Easter holidays']) expect(isBreak(t), t).toBe(true);
    for (const t of ['Ski holiday', 'Half term camp', 'Forest holidays', 'Summer sale', 'School play', 'Half term activities booking']) expect(isBreak(t), t).toBe(false);
  });
  it('ends a whole-day entry on the day before its end', () => {
    expect(breaksFrom([{ title: 'Half term', start: '2026-10-26', end: '2026-10-31' }])).toEqual([{ from: '2026-10-26', to: '2026-10-30', label: 'Half term' }]);
    expect(breaksFrom([{ title: 'INSET day', start: '2026-11-02T00:00:00.000Z', end: '2026-11-03T00:00:00.000Z' }])[0]).toMatchObject({ from: '2026-11-02', to: '2026-11-02' });
  });
  it('drops a break longer than any there is, and says each once', () => {
    const e = { title: 'School hols', start: '2026-07-20', end: '2026-09-02' };
    expect(breaksFrom([e, { ...e }])).toHaveLength(1);
    expect(breaksFrom([{ ...e, end: '2027-07-20' }])).toEqual([]);
  });
  it('reads a calendar it does not recognise as empty', () => {
    for (const v of [null, 3, {}, { months: null }, { months: { a: [{ nope: 1 }] } }]) expect(diaryEntries(v)).toEqual([]);
    expect(diaryEntries({ months: { '2026-10': [{ title: 'Half term', start: '2026-10-26' }] } })).toEqual([{ title: 'Half term', start: '2026-10-26', end: null }]);
  });
});
