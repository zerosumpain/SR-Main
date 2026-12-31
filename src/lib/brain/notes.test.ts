import { describe, expect, it } from 'vitest';
import { toFeedNote, type ThinkRow } from '$lib/daydream/think/notes';
import { storeSolve, type SolvePlan } from '$lib/daydream/act/solution';
import { notePage, pressOf, roundUpPage } from './notes';
import { roundUp } from './roundup';

const row = (over: Partial<ThinkRow> = {}): ThinkRow => ({
  id: 'n1',
  kind: 'think_suggest',
  title: 'The piano could be tuned',
  narrative: 'Two keys stick when you practise.\n\nNext: Ring a tuner about the piano.',
  explanation: 'What it read.',
  evidence: [],
  status: 'new',
  suppressedReason: null,
  feedback: null,
  createdAt: new Date('2033-03-01T10:00:00Z'),
  deliveredAt: null,
  note: null,
  ...over,
});
const feed = (over: Partial<ThinkRow> = {}) => toFeedNote(row(over), new Set(), undefined, new Date('2033-03-02T10:00:00Z'));
const solved = (plan: SolvePlan, done = false) => [storeSolve(plan, done ? { at: '2033-03-01T11:00:00Z', message: 'Turned off light.piano_lamp.' } : null)];

describe('notePage', () => {
  it('puts the note in plain parts', () => {
    const page = notePage(feed({ feedback: 'never_kind' }), { id: 'a1', words: 'Play a whole piece' });
    expect(page).toMatchObject({ text: 'Two keys stick when you practise.', next: 'Ring a tuner about the piano.', verdict: 'never', press: null, thinking: null, check: null });
    expect(page.ask).toBe('Talk me through this: “The piano could be tuned”. It suggests: Ring a tuner about the piano.');
  });

  it('names a light by its name, never its id', () => {
    const page = notePage(feed({ proposedActions: solved({ kind: 'home', entities: ['light.piano_lamp'] }, true) }), null);
    expect(page.press).toMatchObject({ label: 'Turn off piano lamp', done: 'Turned off piano lamp.', undo: true });
    expect(page.press?.what).not.toContain('light.');
  });

  it('never gives a tool’s name for a source', () => {
    const page = notePage(feed({ evidence: [{ kind: 'think-card', id: 'piano_lesson_log:[]@2033-03-01' }] }), null);
    expect(page.sources).toEqual([{ text: 'Something else it read', href: null }]);
  });

  it('offers a page to open as a link, not a press', () => {
    const n = feed({ proposedActions: solved({ kind: 'open', url: 'https://example.org/tuners', label: 'See the tuners' }) });
    expect(pressOf(n)?.via).not.toBe('solve');
    expect(notePage(n, null).sources).toContainEqual({ text: 'See the tuners', href: 'https://example.org/tuners' });
  });
});

describe('roundUpPage', () => {
  it('keeps the contract’s fields and no others', () => {
    const page = roundUpPage(
      roundUp({ at: '2033-03-06T18:00:00Z', weeks: [], held: [{ id: 'n1', title: 'The piano', href: '/x', ambitionId: null, score: 1 }], mail: 0, site: [] }),
      [{ id: 'n2', title: 'Next week’s' }],
    );
    expect(page).toEqual({ at: '2033-03-06T18:00:00Z', ambitions: [], plans: [], best: [{ id: 'n1', title: 'The piano' }], more: 0, rest: [], mail: 0, site: [], held: [{ id: 'n2', title: 'Next week’s' }] });
    expect(roundUpPage(null, [{ id: 'n2', title: 'Next week’s' }])).toMatchObject({ at: null, best: [], held: [{ id: 'n2' }] });
  });
});
