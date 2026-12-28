import { describe, expect, it } from 'vitest';
import { nextStep, progressOf, tileOf } from './board';
import type { Proposal, Thinking } from './proposals/proposal';

const proposal: Proposal = { title: 'T', recommendation: 'Do it.', reasons: [{ point: 'p', from: '', url: null }], against: '', options: [], unsure: '', gain: '£40', effort: '', by: '2027-01-14', steps: [{ who: 'you', text: 'Look' }, { who: 'jkai', text: 'Send it' }, { who: 'jkai', text: 'File it' }], prepared: null };
const thinking = (over: Partial<Thinking> = {}): Thinking => ({ state: 'ready', at: '', begun: null, by: 'daydream', threadId: 't', question: '', steps: [], proposal, why: '', lead: null, ...over });
const note = (t: Thinking | null, over = {}) => ({ thinking: t, summary: 'Spotted this.\n\nAnd more.', next: null, stage: 'spotted', bucket: 'decide', commission: null, stale: false, living: false, ...over }) as unknown as Parameters<typeof tileOf>[0];

describe('a tile', () => {
  it('says what to do, what it is worth and by when, and leaves out what it was not told', () => {
    expect(tileOf(note(thinking()))).toEqual({ shape: 'proposal', label: 'Proposal', text: 'Do it.', facts: [{ k: 'Worth', v: '£40' }, { k: 'By', v: '14 Jan' }] });
  });
  it('says so when it has only been spotted, is being thought about, or is best left', () => {
    expect(tileOf(note(null))).toMatchObject({ shape: 'lead', label: 'Spotted', text: 'Spotted this.' });
    expect(tileOf(note(null, { stale: true })).label).toBe('Probably past its date');
    expect(tileOf(note(thinking({ state: 'asked' }))).label).toBe('Next to be thought through');
    expect(tileOf(note(thinking({ state: 'thinking', question: 'Is it covered?' })))).toMatchObject({ shape: 'thinking', text: 'Is it covered?' });
    expect(tileOf(note(thinking({ state: 'leave', why: 'It changes nothing.' })))).toMatchObject({ shape: 'leave', text: 'It changes nothing.' });
    expect(tileOf(note(thinking({ state: 'failed' }))).shape).toBe('lead');
  });
  it('counts the steps done and names the one in hand', () => {
    expect(progressOf(note(thinking({ steps: [{ title: 'A', status: 'done' }, { title: 'B', status: 'doing' }, { title: 'C', status: 'todo' }] })))).toEqual({ done: 1, of: 3, at: 'B' });
  });
  it('offers jkai the first step that is its own and has not been handed over', () => {
    expect(nextStep(note(thinking()))).toEqual({ index: 1, text: 'Send it' });
    const [a, b, c] = proposal.steps;
    expect(nextStep(note(thinking({ proposal: { ...proposal, steps: [a, { ...b, takenAt: 'x' }, c] } })))?.index).toBe(2);
    expect(nextStep(note(thinking({ threadId: null })))).toBeNull();
    expect(nextStep(note(null))).toBeNull();
  });
});
