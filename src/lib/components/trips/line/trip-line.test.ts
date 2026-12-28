import { describe, expect, it } from 'vitest';
import type { PlannedDay, PlannedStop } from '$lib/trips/model';
import { dayGround, dayLine, dayStops, lineSentence, nextStep, readView, steps, viewHref } from './trip-line';

const wish = (title: string, stage: PlannedStop['stage'] = 'morning') => ({ id: title, kind: 'wish', wishId: title, title, location: null, arriveMin: 600, departMin: 660, waitSec: 0, locked: false, bookingId: null, warnings: [], stage }) as PlannedStop;
const day = (date: string, ...names: string[]): PlannedDay => ({ date, stayId: null, legs: [], warnings: [], stops: names.map((n) => wish(n)) });

describe('the line', () => {
  const days = [day('2027-02-22', 'Forum', 'Capitoline', 'Pantheon', 'Pincio'), day('2027-02-23', 'Vatican'), day('2027-02-24')];
  it('says what each day holds', () => {
    expect(days.map(dayLine)).toEqual(['Forum, Capitoline and 2 more', 'Vatican', 'Nothing planned yet']);
  });
  it('a stop per day, with its open parts; an unchosen dinner is not a gap in the day', () => {
    const s = dayStops(days, [{ date: '2027-02-23', stage: 'afternoon', meal: false }, { date: '2027-02-23', stage: 'evening', meal: true }], '2027-02-23');
    expect(s.map((x) => [x.n, x.open, x.gone])).toEqual([[1, 0, true], [2, 1, false], [3, 0, false]]);
    expect(s[0].meter.map((m) => m.full)).toEqual([true, false, false, false]);
    expect(lineSentence('Rome', s)).toBe('Three days in Rome. One still has room.');
  });
  it('comes round to the first colour after five days', () => {
    expect(dayGround(5)).toBe(dayGround(0));
  });
  it('reads and writes the address, and ignores a day that is not in the plan', () => {
    const q = (s: string) => readView(new URLSearchParams(s), ['2027-02-22']);
    expect([q('day=2027-02-22'), q('day=2030-01-01'), q('view=book'), q('view=x'), q('')]).toEqual(['2027-02-22', 'trip', 'book', 'trip', 'trip']);
    expect(['trip', 'book', '2027-02-22'].map(viewHref)).toEqual(['?', '?view=book', '?day=2027-02-22']);
  });
  it('the next thing to do is the first not done', () => {
    const f = { travellers: 2, stays: 0, hasPlan: true, shapes: 0, openParts: 3, toBook: 1 };
    expect(nextStep(steps(f))?.key).toBe('stay');
    expect(nextStep(steps({ ...f, stays: 1 }))?.key).toBe('gaps');
    expect(nextStep(steps({ ...f, stays: 1, openParts: 0, toBook: 0 }))).toBe(null);
  });
});
