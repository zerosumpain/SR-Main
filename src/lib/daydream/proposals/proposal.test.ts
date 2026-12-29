import { describe, expect, it } from 'vitest';
import { goesQuietly, leadOf, nextLead, noteWords, readPerDay, readProposal, readThinking, stepHref, withThinking, withoutThinking, type LeadRow, type Thinking } from './proposal';
import { proposal } from './proposal.fixture';

const thinking = (over: Partial<Thinking> = {}): Thinking => ({ state: 'ready', at: '2026-12-27T10:00:00Z', begun: '2026-12-27', by: 'daydream', threadId: 't1', question: 'Is it covered?', steps: [], proposal, why: '', lead: { title: 'A bike', body: 'And a policy.' }, ...over });

describe('what the note keeps', () => {
  it('comes back as it went in, one entry, beside whatever else is there', () => {
    const other = [{ kind: 'open', label: 'Open', payload: '{}' }];
    const once = withThinking(other, thinking());
    expect(readThinking(withThinking(once, thinking({ state: 'leave', proposal: null, why: 'No' })))).toMatchObject({ state: 'leave', why: 'No' });
    expect(once).toHaveLength(2);
    expect(readThinking(once)).toEqual(thinking());
    expect(withoutThinking(once)).toEqual(other);
  });
  it('reads anything else as nothing', () => {
    expect(readThinking(null)).toBeNull();
    expect(readThinking([{ kind: 'thinking', label: '', payload: 'not json' }])).toBeNull();
    expect(readThinking(withThinking([], thinking({ proposal: null })))).toBeNull();
    expect(readProposal({ ...proposal, steps: [] })).toBeNull();
    expect(readProposal({ ...proposal, reasons: [{ point: 'x', from: 'y', url: 'javascript:alert(1)' }], by: 'soon' })).toMatchObject({ reasons: [{ url: null }], by: null });
  });
  it('says the reasons to whoever reads only the note', () => {
    expect(noteWords(proposal)).toEqual({ title: proposal.title, narrative: 'Ask them to add it before it renews.\n\nOne item is covered up to £2,000. It cost £4,650.\n\nAgainst it: It puts the premium up.\n\nNext: Photograph the frame number' });
  });
  it('takes a whole number a day, up to eight', () => {
    expect([0, 3, 8, 9, -1, 1.5, '3', null].map(readPerDay)).toEqual([0, 3, 8, null, null, null, null, null]);
  });
  it('sends a step into its own thread, and the lead with what he said', () => {
    expect(stepHref('a b', 'Send it & file it')).toBe('/jkai?c=a%20b&q=Send%20it%20%26%20file%20it&send=1');
    expect(leadOf({ title: 'T', narrative: 'It is so.\n\nNext: Do it', explanation: 'E', note: 'I tried that' }, [])).toEqual({ title: 'T', body: 'It is so.', next: 'Do it', said: 'I tried that', sources: [] });
  });
});

describe('told to leave it', () => {
  const n = { by: 'daydream' as const, delivered: false, answered: false, went: null };
  it('goes without a word, unless the second look let it onto the page or he knows of it', () => {
    expect(goesQuietly(n)).toBe(true);
    expect(goesQuietly({ ...n, went: 'held' })).toBe(true);
    for (const over of [{ went: 'page' as const }, { went: 'tell' as const }, { by: 'john' as const }, { delivered: true }, { answered: true }]) expect(goesQuietly({ ...n, ...over })).toBe(false);
  });
});

describe('which is next', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  const row = (id: string, over: Partial<LeadRow> = {}): LeadRow => ({ id, kind: 'think_suggest', createdAt: new Date('2026-12-27T08:00:00Z'), settled: false, stale: false, thinking: null, went: 'page', ...over });
  const next = (rows: LeadRow[], room = true) => nextLead(rows, now, room)?.id ?? null;
  it('is what he asked for, oldest first, room or no room', () => {
    const asked = (at: string) => thinking({ state: 'asked', at, proposal: null });
    const rows = [row('best', { went: 'tell' }), row('b', { thinking: asked('2026-12-27T11:00:00Z') }), row('a', { thinking: asked('2026-12-27T10:00:00Z') })];
    expect(next(rows)).toBe('a');
    expect(next(rows, false)).toBe('a');
  });
  it('is otherwise the one that held up best, then the newest', () => {
    const rows = [row('old', { went: 'tell' }), row('new', { went: 'tell', createdAt: new Date('2026-12-27T09:00:00Z') }), row('page', { createdAt: new Date('2026-12-27T11:00:00Z') })];
    expect(next(rows)).toBe('new');
    expect(next(rows, false)).toBeNull();
  });
  it('is never one answered, past, knocked down, cold, thought through already, or of a kind that is a proposal anyway', () => {
    expect(next([row('1', { settled: true }), row('2', { stale: true }), row('3', { went: 'held' }), row('4', { createdAt: new Date('2026-12-23T08:00:00Z') }), row('5', { thinking: thinking() }), row('6', { kind: 'think_health_plan' }), row('7', { kind: 'think_build' })])).toBeNull();
  });
});
