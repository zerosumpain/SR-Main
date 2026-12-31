import { describe, expect, it } from 'vitest';
import { keepNew, markQuotes, nothingSeen, numbersOf, pickSources, pollMs, readInput, standingCounts, streams } from '$lib/research/words/run';

const source = (id: string, o: Record<string, unknown> = {}) => ({ id, title: id, publisher: null, url: `https://example.org/${id}`, isNew: false, findings: 0, fetchedAt: null, readState: 'read', ...o }) as never;
const finding = (id: string, o: Record<string, unknown> = {}) => ({ id, standing: 'single', dismissed: false, isCounter: false, evidence: [], ...o }) as never;

describe('sources', () => {
  const all = [source('a', { findings: 1 }), source('b', { findings: 5 }), source('c', { isNew: true }), source('d', { readState: 'unreadable' })];
  it('lists new first, then the most used', () => {
    expect(pickSources(all, [], 'all', '').map((s) => s.id)).toEqual(['c', 'b', 'a', 'd']);
  });
  it('filters', () => {
    const findings = [finding('f', { standing: 'agreed', evidence: [{ sourceId: 'a', stance: 'supports' }, { sourceId: 'b', stance: 'contradicts' }] })];
    expect(pickSources(all, findings, 'agree', '').map((s) => s.id)).toEqual(['a']);
    expect(pickSources(all, [], 'unread', '').map((s) => s.id)).toEqual(['d']);
    expect(pickSources(all, [], 'new', '').map((s) => s.id)).toEqual(['c']);
    expect(pickSources(all, [], 'all', 'ORG/B').map((s) => s.id)).toEqual(['b']);
  });
});

it('keeps the pages against a finding apart from those behind it', () => {
  const said = (number: number, stance: string) => ({ sourceId: `s${number}`, number, stance, quote: '' });
  expect(numbersOf({ number: 3, evidence: [said(4, 'contradicts'), said(3, 'supports'), said(1, 'supports')] })).toEqual({ backing: [1, 3], against: [4] });
  expect(numbersOf({ number: 2, evidence: [] })).toEqual({ backing: [2], against: [] });
});

it('counts findings by how they stand, leaving out dismissed ones', () => {
  expect(standingCounts([finding('a'), finding('b', { dismissed: true }), finding('c', { standing: 'agreed' })]).map((s) => [s.id, s.n])).toEqual([
    ['agreed', 1],
    ['single', 1],
  ]);
});

it('keeps the new marks after the run is read again', () => {
  const seen = nothingSeen();
  const run = (isNew: boolean) => ({ sources: [{ id: 's', isNew }], updates: [{ id: 'u', isNew }], counts: {} }) as never;
  keepNew(run(true), seen);
  expect(keepNew(run(false), seen).counts).toMatchObject({ newSources: 1, updates: 1 });
});

it('asks again only for a live run made of steps, and streams only a quick one', () => {
  expect(pollMs({ engine: 'steps', live: true, status: 'working' })).toBe(5000);
  expect(pollMs({ engine: 'steps', live: true, status: 'resting' })).toBe(15000);
  expect(pollMs({ engine: 'steps', live: false, status: 'complete' })).toBeNull();
  expect(pollMs({ engine: 'classic', live: true, status: 'working' })).toBeNull();
  expect(streams({ engine: 'classic', status: 'draft' })).toBe(true);
  expect(streams({ engine: 'classic', status: 'complete' })).toBe(false);
});

it('tells an address from a question', () => {
  expect(readInput('https://example.org/a www.example.org /drive?file=ab%201')).toEqual({ urls: ['https://example.org/a', 'https://www.example.org'], driveFileIds: ['ab 1'], question: '' });
  expect(readInput('Is https://example.org right?')).toMatchObject({ urls: [], question: 'Is https://example.org right?' });
});

it('marks the quoted words in the kept text', () => {
  const parts = markQuotes('The cat sat on the mat.', [{ quote: 'the mat', start: null }, { quote: 'cat sat', start: 4 }, { quote: 'absent', start: 0 }]);
  expect(parts.filter((p) => p.mark).map((p) => p.text)).toEqual(['cat sat', 'the mat']);
  expect(parts.map((p) => p.text).join('')).toBe('The cat sat on the mat.');
});
