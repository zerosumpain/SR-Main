import { describe, expect, it } from 'vitest';
import { impactSentence, ledToSomething, outcomes } from './outcomes';
import type { RegisterEntry } from './register';
import type { RecentResult } from './impact.server';

const now = new Date('2026-12-21T20:00:00Z');
const entry = (p: Partial<RegisterEntry>): RegisterEntry => ({
  at: '2026-12-20T10:00:00Z', thoughtId: 'n1', noteTitle: 'A note', source: 'do', kind: 'Diary entry', what: 'Add a walk', state: 'done', href: null, result: null, ref: null, ...p,
});
const build = '/jkai/develop/backlog?item=coverage-watchdog';

describe('what came of it, as one list', () => {
  it('joins what a note set going with what came back, newest first', () => {
    const results: RecentResult[] = [{ kind: 'check', title: 'Is the charge new?', at: '2026-12-21T09:00:00Z', href: '/jkai/daydreams?commission=c1' }];
    const list = outcomes([entry({})], results);
    expect(list.map((o) => [o.kind, o.what])).toEqual([['Double-check', 'Is the charge new?'], ['Diary entry', 'Add a walk']]);
    expect(list[1].note).toEqual({ id: 'n1', title: 'A note' });
  });

  it('tells a shipped build once, from the note that asked for it', () => {
    const list = outcomes(
      [entry({ kind: 'Build brief', what: 'Accepted for build', href: build, ref: 'coverage-watchdog' }), entry({ kind: 'On the build list', href: build })],
      [{ kind: 'build', title: 'Home coverage watchdog', at: '2026-12-21T12:00:00Z', href: build }],
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'Build shipped', what: 'Home coverage watchdog', at: '2026-12-21T12:00:00Z', start: false, note: { id: 'n1' } });
  });

  it('counts each note once, and not a mere draft, what he took back or what is older than the window', () => {
    const list = outcomes(
      [entry({}), entry({ kind: 'Reminder' }), entry({ thoughtId: 'n2', state: 'undone' }), entry({ thoughtId: 'n3', at: '2026-10-01T10:00:00Z' }), entry({ thoughtId: 'n4', state: 'running' }), entry({ thoughtId: 'n5', kind: 'Message drafted' })],
      [],
    );
    expect(ledToSomething(list, now, 28)).toBe(2);
  });
});

describe('the sentence at the top', () => {
  it('leaves out what is nought', () => {
    expect(impactSentence({ windowDays: 28, noticed: 41, rated: 18, useful: 12, led: 5 })).toBe('In the last 28 days it spotted 41 things. You answered 18 and kept 12. 5 led to something.');
    expect(impactSentence({ windowDays: 28, noticed: 1, rated: 0, useful: 0, led: 0 })).toBe('In the last 28 days it spotted 1 thing. You have not answered any yet.');
    expect(impactSentence({ windowDays: 28, noticed: 0, rated: 0, useful: 0, led: 0 })).toBe('It has not left you a note in the last 28 days.');
  });
});
