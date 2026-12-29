import { describe, expect, it } from 'vitest';
import { briefPrompt, briefSlotAt, lookFirst, pickHeadlines, readBrief, whyOf, type Material } from './brief';
import { discussionOf } from './comments';
import { NOW, story } from './fixture';
import { pulses, type Pulse } from './pulse';

const pulse = (popularity: number, velocity = 0): Pulse => ({ popularity, velocity, perHour: 60, measured: true, trend: 'rising', line: [] });
const material: Material[] = [
  { key: 'a', title: 'Exams move to April 2027', sourceLabel: 'GOV.UK', opening: 'Exams will start on 12 April 2027 in 3,000 schools.', comments: Array(6).fill('This will not give teachers enough time.'), commentCount: 80 },
  { key: 'b', title: 'A small tool', sourceLabel: 'Lobsters', opening: '', comments: [], commentCount: 0 },
];
const reply = (over: object) => `Here: ${JSON.stringify({
  lede: 'Exams move to April in 3,000 schools, and commenters doubt there is time.', overall: 'One thread is worth reading today.',
  headlines: [{ key: 'a', line: 'Exams will start in April in 3,000 schools.' }],
  threads: [{ key: 'a', mood: 'against', says: 'Commenters say teachers will not have enough time.' }], ...over,
})}`;
const read = (over: object = {}) => readBrief(reply(over), material, '2026-12-28', 'now', 's');

describe('when it is written', () => {
  it('is three times a day, by the clock in London', () => {
    expect(briefSlotAt(new Date('2026-12-28T06:00:00Z'))).toBeNull();
    expect(briefSlotAt(new Date('2026-12-28T06:50:00Z'))).toBe('2026-12-28:morning');
    expect(briefSlotAt(new Date('2026-07-01T11:20:00Z'))).toBe('2026-07-01:midday');
    expect(briefSlotAt(new Date('2026-12-28T23:00:00Z'))).toBe('2026-12-28:evening');
  });
});

describe('what it is written from', () => {
  it('takes no more than three from a wire, and keeps a line for the public sector', () => {
    const many = Array.from({ length: 9 }, (_, i) => story(String(i), { score: 100 * (i + 1) }));
    const official = story('g', { source: 'govuk', publishedAt: '2026-12-28T09:00:00Z' });
    const all = [...many, official, story('l', { source: 'lobsters', score: 9 }), story('m', { source: 'lobsters', score: 2 })];
    const picked = pickHeadlines(all, pulses(all, {}, NOW), NOW);
    expect(picked.filter((s) => s.source === 'hacker-news')).toHaveLength(3);
    expect(picked.at(-1)?.key).toBe('govuk:g');
  });
  it('asks for a thread only where there was one to read', () => {
    expect(briefPrompt({ material, today: '2026-12-28', mark: 'M' })).toContain('and no others: a.');
    expect(briefPrompt({ material: [material[1]], today: '2026-12-28', mark: 'M' })).toContain('- threads: []');
  });
  it('reads the bigger of two discussions', () => {
    const s = story('1', { commentCount: 90, own: { score: 1, commentCount: 10 }, alsoOn: [{ source: 'lobsters', sourceLabel: 'Lobsters', discussionUrl: 'https://lobste.rs/s/abc123/x', score: 5, commentCount: 80 }] });
    expect(discussionOf(s)).toEqual({ wire: 'lobsters', id: 'abc123', count: 80 });
    expect(discussionOf(story('x', { source: 'govuk' }))).toBeNull();
  });
});

describe('what may be printed', () => {
  it('is what the stories say, with the title where a line is missing', () => {
    expect(read()).toMatchObject({ headlines: [{ key: 'a', line: 'Exams will start in April in 3,000 schools.' }, { key: 'b', line: 'A small tool' }], threads: [{ key: 'a', read: 6, of: 80 }] });
  });
  it('is not a figure they do not give', () => {
    expect(read({ headlines: [{ key: 'a', line: 'Exams will start in 9,000 schools in April.' }] })?.headlines[0].line).toBe('Exams move to April 2027');
    expect(read({ threads: [{ key: 'a', mood: 'against', says: 'About 70% of commenters are against the change.' }] })).toMatchObject({ threads: [], overall: '' });
    expect(read({ lede: 'Exams move to April in 9,000 schools this coming year.' })).toBeNull();
  });
  it('is not a thread nobody read, or a mood that was not offered', () => {
    expect(read({ threads: [{ key: 'b', mood: 'agree', says: 'Commenters like this small tool a lot.' }] })?.threads).toEqual([]);
    expect(read({ threads: [{ key: 'a', mood: 'furious', says: 'Commenters say teachers will not have time.' }] })?.threads).toEqual([]);
    expect(readBrief('no', material, '2026-12-28', 'now', 's')).toBeNull();
  });
});

describe('what to look at first', () => {
  const [big, mine] = [story('big'), story('mine')];
  const p = { [big.key]: pulse(1, 1), [mine.key]: pulse(0.3) };
  const about = { [mine.key]: { score: 0.95, names: ['Pupil Register'], why: 'It changes who may ask for it.', judged: true } };
  it('puts his own above the biggest, and says why in the words it was judged by', () => {
    expect(lookFirst([big, mine], p, about, new Set())).toEqual([{ key: mine.key, why: 'It changes who may ask for it.' }, { key: big.key, why: 'Gaining 60 votes and comments an hour on Hacker News, and speeding up.' }]);
  });
  it('drops one that has been read, and works with no graph at all', () => {
    expect(lookFirst([big, mine], p, about, new Set([mine.key])).map((f) => f.key)).toEqual([big.key]);
    expect(lookFirst([big, mine], p, {}, new Set()).map((f) => f.key)).toEqual([big.key]);
  });
  it('gives a reason it can stand behind', () => {
    expect(whyOf(big, { ...pulse(1), measured: false, trend: null }, null)).toBe('Among the most talked about on Hacker News.');
  });
});
