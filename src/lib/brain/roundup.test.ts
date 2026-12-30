import { describe, expect, it } from 'vitest';
import { aimLines, roundUp, roundUpText, type AimWeek, type HeldNote } from './roundup';

// Invented.
const week: AimWeek = { id: 'a1', words: 'Play a whole piece on the piano without stopping', moved: 'You have the first two pages', looks: 2, done: ['Added a practice slot to your diary'], needs: ['Which piece is it?'] };
const note = (id: string, score: number, ambitionId: string | null = null): HeldNote => ({ id, title: `Note ${id}`, href: `/n/${id}`, ambitionId, score });
const at = '2027-03-07T18:00:00Z';

describe('one ambition in the round-up', () => {
  it('says what moved and what was done, then what it needs', () => {
    expect(aimLines(week)).toEqual(['You have the first two pages. jkai looked at it twice. Added a practice slot to your diary.', 'It needs from you: Which piece is it?']);
  });
  it('is one line when nothing is needed', () => {
    expect(aimLines({ ...week, moved: null, looks: 0, done: [], needs: [] })).toEqual(['Nothing moved this week.']);
  });
});

describe('the whole round-up', () => {
  const held = [note('p', 1, 'a1'), ...['1', '2', '3', '4', '5', '6', '7'].map((n) => note(n, Number(n)))];
  const r = roundUp({ at, weeks: [week], held, mail: 3, site: [] });

  it('keeps each ambition its own notes, then the five best of the rest and a count', () => {
    expect(r.ambitions[0].notes.map((n) => n.id)).toEqual(['p']);
    expect(r.best.map((n) => n.id)).toEqual(['7', '6', '5', '4', '3']);
    expect(r.more).toBe(2);
    expect(r.needs).toBe(1);
  });
  it('sends counts only: no title, name or figure from any of it', () => {
    const push = roundUpText(r);
    expect(push).toEqual({ title: 'Your week with jkai is ready', body: '1 thing needs you. 1 ambition on. 7 other things to read. 3 notes from your mail.' });
  });
  it('says when nothing needs him', () => {
    expect(roundUpText(roundUp({ at, weeks: [{ ...week, needs: [] }], held: [], mail: 0, site: [] })).body).toBe('Nothing needs you. 1 ambition on.');
  });
});
