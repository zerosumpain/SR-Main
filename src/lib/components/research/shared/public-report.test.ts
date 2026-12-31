import { describe, expect, it } from 'vitest';
import { QUOTE_LIMIT, publicReport, shortQuote } from './public-report';

const source = (number: number, url = `https://example.org/${number}`) => ({ id: `s${number}`, number, url, title: `Page ${number}`, publisher: 'example.org', publishedAt: null });

const run = (patch: Partial<Parameters<typeof publicReport>[0]> = {}): Parameters<typeof publicReport>[0] => ({
  topic: 'Is the invented bridge open?',
  status: 'complete',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  completedAt: new Date('2026-12-02T10:00:00Z'),
  report: { summary: 'It is open [1].', answer: 'It is open [1].', sections: [], tables: [], disputes: [], openQuestions: ['Who painted it?'], wouldChange: [], cited: null },
  sources: [source(1), source(2), source(3, 'drive:files/abc')],
  quotes: [],
  dismissed: new Set(),
  ...patch,
});

describe('publicReport', () => {
  it('shows the answer once, the date it finished, and only what was used', () => {
    const out = publicReport(run());
    expect(out.answer).toBe('');
    expect(out.date).toBe('2026-12-02T10:00:00.000Z');
    expect(out.note).toBeNull();
    expect(out.sources.map((s) => s.number)).toEqual([1]);
    expect(JSON.stringify(out)).not.toContain('Who painted');
  });

  it('never lists anything that is not a web page, even when nothing is cited', () => {
    const out = publicReport(run({ report: null, status: 'failed' }));
    expect(out.sources.map((s) => s.number)).toEqual([1, 2]);
    expect(out.note).toBe('This research did not finish.');
  });

  it('leaves out a disagreement whose findings were all dismissed', () => {
    const report = { ...run().report!, disputes: [{ headline: 'Gone', factIds: ['a'] }, { headline: 'Kept', factIds: ['a', 'b'] }] };
    expect(publicReport(run({ report, dismissed: new Set(['a']) })).disputes).toEqual(['Kept']);
  });

  it('keeps quotes short and few', () => {
    const long = 'word '.repeat(200);
    const out = publicReport(run({ quotes: [long, 'two', 'three'].map((quote) => ({ sourceId: 's1', quote })) }));
    expect(out.sources[0].quotes).toHaveLength(2);
    expect(shortQuote(long).length).toBeLessThanOrEqual(QUOTE_LIMIT + 1);
  });
});
