import { describe, expect, it } from 'vitest';
import { startHandoff, type Handoff } from '$lib/selfimprove/handoff';
import { buildDesk, stillLanding, type DeskInput, type DeskPullView, type DevelopWork, type QueueWork } from './desk';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const url = (repo: string, n: number) => `https://github.com/zerosumpain/${repo}/pull/${n}`;

const pull = (number: number, over: Partial<DeskPullView> = {}): DeskPullView => ({
  id: `p${number}`, repo: 'zerosumpain/SR-Main', number, title: `Change ${number}`, url: url('SR-Main', number), author: 'someone', isDraft: false,
  createdAt: day(1), updatedAt: day(1), mergedAt: null, branch: 'feat/x', base: 'master', headSha: 'a'.repeat(40), mergeCommit: null,
  additions: 1, deletions: 1, changedFiles: 1, mergeable: 'MERGEABLE', checkState: 'SUCCESS', checks: [], body: '', files: [],
  supersededBy: null, revertedBy: null, consequence: 'It ships.', touchesSchema: false, verdict: { ready: true, reason: 'Ready to merge' }, ...over,
});
const idea = (slug: string, h: Partial<Handoff>, over: Partial<QueueWork> = {}): QueueWork => ({
  slug, title: `Idea ${slug}`, detail: 'Why it matters', criteria: ['It works'], handoff: startHandoff({ repo: 'SR-Main', at: day(1), ...h }), ...over,
});
const build = (buildId: string, over: Partial<DevelopWork> = {}): DevelopWork => ({
  buildId, title: `Build ${buildId}`, area: 'x', group: 'waiting', step: 'Try it', tone: 'action', detail: '', updatedAt: day(1),
  checks: { met: 0, total: 0 }, round: null, prUrl: null, backlogSlug: null, ...over,
});
const desk = (over: Partial<DeskInput>) => buildDesk({ open: [], merged: [], queue: [], builds: [], released: [], ...over }, NOW);

describe('one line per piece of work', () => {
  it('puts an idea and its pull request on one line, with the idea’s reasons', () => {
    const { work } = desk({ open: [pull(5)], queue: [idea('a', { state: 'ready', link: 'http://preview.test/', prUrl: url('SR-Main', 5), measure: { what: 'Opens', now: '0', target: '3' } })] });
    expect(work).toHaveLength(1);
    expect(work[0]).toMatchObject({ key: 'sr-main-5', origin: 'idea', why: 'Why it matters', promise: 'Opens: from 0 to 3', test: 'http://preview.test/', answer: 'a', home: '/jkai/develop/backlog?item=a', group: 'you' });
  });
  it('does the same for a build', () => {
    const { work } = desk({ open: [pull(6)], builds: [build('b1', { prUrl: url('SR-Main', 6) })] });
    expect(work.map((w) => [w.origin, w.home])).toEqual([['develop', '/jkai/develop/b1']]);
  });
  it('drops an old build of an idea the queue has taken, by slug or by title', () => {
    const { work, quietBuilds } = desk({ queue: [idea('a', {}), idea('c', { state: 'live' })], builds: [build('1', { backlogSlug: 'a' }), build('2', { title: 'idea  C' })] });
    expect(work.map((w) => w.key)).toEqual(['idea-a']);
    expect(quietBuilds).toBe(0);
  });
  it('does not repeat an idea whose pull request has merged', () => {
    const d = desk({ merged: [pull(7, { mergedAt: day(0) })], queue: [idea('a', { state: 'ready', prUrl: url('SR-Main', 7) })] });
    expect(d.work).toEqual([]);
    expect(d.gone[0]).toMatchObject({ origin: 'idea', release: null });
  });
  it('tells the same number in two repositories apart', () => {
    const { work } = desk({ open: [pull(5), pull(5, { id: 'q', repo: 'zerosumpain/SR-Drive' })], queue: [idea('a', { prUrl: url('SR-Drive', 5) })] });
    expect(work.find((w) => w.origin === 'idea')?.repo).toBe('SR-Drive');
  });
});

describe('what it needs from him', () => {
  const only = (over: Partial<DeskInput>) => desk(over).work[0];
  it.each([
    [{}, 'you', 'yours', 'Ready to merge'],
    [{ isDraft: true, verdict: { ready: false, reason: 'Draft' } }, 'moving', 'building', 'Still a draft'],
    [{ checkState: 'PENDING', verdict: { ready: false, reason: 'Checks are running' } }, 'moving', 'checking', 'Checks are running'],
    [{ checkState: 'FAILURE', verdict: { ready: false, reason: 'x' } }, 'you', 'yours', 'Checks failed'],
    [{ supersededBy: 9 }, 'you', 'yours', 'Close it: #9 replaces it'],
    [{ updatedAt: day(30) }, 'quiet', 'yours', 'Merge it or close it'],
  ] as const)('places a pull request %#', (over, group, bay, step) => {
    expect(only({ open: [pull(1, over as Partial<DeskPullView>)] })).toMatchObject({ group, bay, step });
  });
  it.each([
    [{}, 'line', null],
    [{ state: 'building' as const }, 'moving', null],
    [{ state: 'ready' as const, link: 'http://p.test/' }, 'you', 'a'],
    [{ state: 'ready' as const, link: 'http://p.test/', approvedAt: day(0) }, 'moving', null],
  ])('places an idea with no pull request %#', (h, group, answer) => {
    expect(only({ queue: [idea('a', h)] })).toMatchObject({ group, answer });
  });
  it('asks about a build that failed, and only counts one that was stopped or forgotten', () => {
    const d = desk({ builds: [build('f', { group: 'stopped', tone: 'urgent', step: 'Failed' }), build('s', { group: 'stopped', tone: 'quiet' }), build('o', { updatedAt: day(40) }), build('d', { group: 'done' })] });
    expect(d.work.map((w) => [w.key, w.group, w.trouble])).toEqual([['build-f', 'you', true]]);
    expect(d.quietBuilds).toBe(2);
  });
  it('puts what he can finish now above what is stuck, and tidying last', () => {
    const d = desk({
      open: [pull(1, { supersededBy: 2 }), pull(2, { mergeable: 'CONFLICTING', verdict: { ready: false, reason: 'x' } }), pull(3)],
      queue: [idea('t', { state: 'ready', link: 'http://p.test/' }), idea('q', {})],
    });
    expect(d.work.map((w) => w.key)).toEqual(['idea-t', 'sr-main-3', 'sr-main-2', 'sr-main-1', 'idea-q']);
  });
});

describe('merged is not live', () => {
  it('names the release that carried it, and watches one that has none yet', () => {
    const fresh = new Date(NOW - 60_000).toISOString();
    const { gone } = desk({ merged: [pull(1, { mergedAt: fresh }), pull(2, { mergedAt: fresh }), pull(3, { mergedAt: day(1) })], released: [{ repo: 'zerosumpain/SR-Main', number: 1, version: '2026.12.24.1', at: fresh }] });
    expect(gone[0].release?.version).toBe('2026.12.24.1');
    expect(gone.map((g) => stillLanding(g, NOW))).toEqual([false, true, false]);
  });
});
