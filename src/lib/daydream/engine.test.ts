import { describe, expect, it } from 'vitest';
import { gap, handedOut, marks, mostly, planOf, segsOf, thingsOfLook, thingsOfNow, whereIs, type Thing } from './engine';
import { questionLook, type Look } from './looks';

const look = (over: Partial<Look> = {}): Look => ({
  kind: 'mail', waiting: 23, missed: 2, steps: [], refused: [], groups: [],
  items: [
    { id: 'a', score: 83, points: { recent: 32, date: 34, ask: 15, you: 0, stake: 2 }, older: false, came: 'passed', why: 'Already on your list' },
    { id: 'b', score: 6, points: { recent: 0, date: 0, ask: 0, you: 0, stake: 6 }, older: true, came: 'note', noteId: 'n1' },
  ],
  ...over,
});
const about = { a: { from: 'Pedalsure', says: 'It renews.', day: '2026-12-23', href: null, stream: 'Email' } };
const things = () => thingsOfLook(look(), about, { n1: 'Your price went up' });

describe('what is in a look', () => {
  it('keeps the record’s own scores, points and outcomes', () => {
    const [a, b] = things();
    expect(a).toMatchObject({ title: 'It renews.', score: 83, came: 'passed', why: 'Already on your list', streams: ['Email'] });
    expect(a.segs).toEqual([{ weight: 'date', points: 34 }, { weight: 'recent', points: 32 }, { weight: 'ask', points: 15 }, { weight: 'stake', points: 2 }]);
    expect(b).toMatchObject({ came: 'note', why: 'Your price went up', title: 'An item that is no longer there' });
    expect(mostly(a)).toBe('date');
    expect(gap(a)).toBe(0);
  });

  it('says why the second look knocked a note down', () => {
    const check = { id: 'n1', title: 'Your price went up', went: 'held' as const, verdict: 'wrong' as const, matters: 'yes' as const, why: 'It was wrong. The price is the same.', doubts: [], opened: 1 };
    const down = look({ checks: [check], items: [{ ...look().items[1], came: 'held' }] });
    expect(thingsOfLook(down, about, { n1: 'Your price went up' })[0]).toMatchObject({ came: 'held', why: 'It was wrong. The price is the same.' });
    const asked = questionLook({ channel: 'home', outcome: 'efficiency', notes: { created: 1 }, checks: [check] }, () => 'Home')!;
    expect(asked.question).toEqual({ label: 'Home', notes: 0 });
    expect(thingsOfLook(asked, {})[0]).toMatchObject({ came: 'held', why: check.why });
  });

  it('says when a note was thrown out beside a thing with no reason', () => {
    const bare = look({ refused: ['note "X"'], items: [{ ...look().items[0], why: undefined }] });
    expect(thingsOfLook(bare, about)[0].why).toContain('thrown out');
    expect(thingsOfLook({ ...bare, refused: [] }, about)[0].why).toBe('It gave no reason.');
  });

  it('decides nothing about what is still on the table', () => {
    const [x] = thingsOfNow({ at: '2026-12-25T08:00:00Z', kind: 'mail', items: [{ id: 'a', score: 83, points: look().items[0].points }], groups: [], steps: [] }, about);
    expect(x.came).toBeNull();
    expect(planOf([x], 0).things[0].decided).toBeNull();
  });
});

describe('the run', () => {
  const plan = () => planOf(things(), 1);

  it('gains one weight at a time, sits, is read about, and only then decided', () => {
    const p = plan(), a = p.things[0];
    expect(whereIs(a, -1).where.at).toBe('waiting');
    expect(whereIs(a, a.out + 10)).toMatchObject({ gained: 0, where: { at: 'moving', leg: 0 } });
    expect(whereIs(a, a.weights[1])).toMatchObject({ gained: 2, where: { at: 'moving', leg: 2, f: 0 } });
    expect(whereIs(a, a.seat)).toMatchObject({ gained: 4, where: { at: 'seat' } });
    expect(p.reads[0]).toBeGreaterThan(p.seated);
    expect(a.decided!).toBeGreaterThan(p.reads[0]);
    expect(whereIs(a, p.end).where.at).toBe('decided');
  });

  it('has handed out every point by the end, and none at the start', () => {
    const p = plan(), end = handedOut(things(), p, p.end), start = handedOut(things(), p, 0);
    expect(end.stake).toEqual({ points: 8, things: 2 });
    expect(Object.values(end).reduce((n, x) => n + x.points, 0)).toBe(89);
    expect(Object.values(start).every((x) => x.points === 0)).toBe(true);
  });

  it('steps through what is settled, in order', () => {
    const m = marks(plan());
    expect(m).toEqual([...m].sort((a, b) => a - b));
    expect(m).toHaveLength(5);
    expect(marks(planOf([], 0))).toEqual([]);
  });
});

describe('a question', () => {
  const label = (c: string, o: string) => `${c}/${o}`;
  it('is read from a run from before there were looks', () => {
    const q = questionLook({ channel: 'home', outcome: 'efficiency', notes: { created: 1, merged: 0 }, rejected: ['x'] }, label)!;
    expect(q).toMatchObject({ kind: 'question', question: { label: 'home/efficiency', notes: 1 }, refused: ['x'], steps: [] });
    expect(thingsOfLook(q, {})[0]).toMatchObject({ came: 'note', segs: [], why: '1 note written' });
  });
  it('is nothing when none was asked', () => {
    expect(questionLook({ channel: 'research', outcome: 'research', skipped: 'no interest due' }, label)).toBeNull();
    expect(questionLook({ budget: {} }, label)).toBeNull();
  });
});

it('leaves out a weight that gave nothing', () => expect(segsOf({ recent: 0, date: 3 })).toEqual([{ weight: 'date', points: 3 }]));
