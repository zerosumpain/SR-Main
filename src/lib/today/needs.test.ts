import { describe, expect, it } from 'vitest';
import { backOn, isDay, readState, tidy } from './needs-state';
import { assemble, dueWords, emailItem, forPhone, siteItem, todoItem } from './waiting';

const now = new Date('2026-12-24T12:00:00Z');
const todo = (id: string, text: string, due: string | null = null) => todoItem({ id, text, due, at: '2026-12-20T09:00:00Z', doneAt: null }, now);
const mail = (p: object = {}) =>
  emailItem({ id: 'm', what: 'Pay the bill', due: '2026-12-24', days: 0, why: 'it has a date', score: 5, title: 'Bill', from: 'Example Water', at: '2026-12-20T09:00:00Z', category: 'bill', url: 'https://mail.example/m', ...p }, now);

describe('the list', () => {
  it('says when in words', () => {
    expect(['2026-12-22', '2026-12-24', '2026-12-25', '2027-01-04', null].map((d) => dueWords(d, now))).toEqual(['Was due Tue 22 Dec', 'Due today', 'Due tomorrow', 'By Mon 4 Jan', '']);
  });
  it('marks what other people should not read over his shoulder', () => {
    expect(mail().quiet).toBeUndefined();
    expect(mail({ category: 'school' }).quiet).toBe(true);
    expect(todo('a', 'Ring the hospital').quiet).toBe(true);
  });
  it('sends every item somewhere, on this site where it can', () => {
    const list = assemble([siteItem({ id: 'services', text: 'X is down', href: '#machines', tone: 'urgent' }), mail()], { moreIdeas: 0, missing: [] });
    expect(list.items.map((i) => i.href)).toEqual(['/admin#machines', 'https://mail.example/m']);
  });
  it('is sent to the phone in the three parts it knows, its count as it words it', () => {
    const list = assemble([mail(), siteItem({ id: 'services', text: 'X is down', href: '#machines', tone: 'urgent' })], { moreIdeas: 0, missing: [] });
    expect(list.count).toBe(2);
    expect(forPhone({ ...list, putOff: [mail()] })).toMatchObject({ count: 1, items: [{ part: 'stopped' }, { part: 'later', kind: 'email' }] });
    expect(forPhone({ ...list, putOff: [mail()] })).not.toHaveProperty('putOff');
  });
});

describe('what it keeps', () => {
  it('reads only what is well formed, and forgets what is long over', () => {
    const s = readState({ todos: [{ id: 'a', text: 'A', at: 'x', due: '2026-02-31' }, { text: 'no id' }, null, { id: 'b', text: 'B', at: 'x', doneAt: '2026-10-01T00:00:00Z' }], later: { 'mail:1': '2026-12-30', 'mail:2': '2026-12-24', 'mail:3': 'soon' } });
    expect(s.todos.map((t) => [t.id, t.due])).toEqual([['a', null], ['b', null]]);
    expect(tidy(s, now)).toEqual({ todos: [s.todos[0]], later: { 'mail:1': '2026-12-30' } });
    expect(readState(null)).toEqual({ todos: [], later: {} });
    expect(isDay('2026-13-01')).toBe(false);
  });
  it('brings back what is put off before it is due', () => {
    expect([null, '2027-02-01', '2026-12-28', '2026-12-25', '2026-12-20'].map((d) => backOn(d, now))).toEqual(['2026-12-31', '2026-12-31', '2026-12-27', '2026-12-25', '2026-12-25']);
  });
});
