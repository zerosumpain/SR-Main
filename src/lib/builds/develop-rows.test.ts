import { describe, expect, it } from 'vitest';
import { newDelivery, type DeliveryState } from '$lib/jkai/development';
import { memberDeliveryState } from '$lib/member-view';
import { developRow, developSentence, developStep, type DevelopSource } from './develop-rows';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const REV = 'a'.repeat(40);
const grant = (expires: number) => `https://preview.example.test/?__sr_grant=${Buffer.from(JSON.stringify({ expires })).toString('base64url')}.x`;
const accepted = (over: Partial<DeliveryState> = {}): DeliveryState => {
  const s = newDelivery('Save a comparison', 'Health', ['It saves']);
  s.brief.acceptedAt = '2026-12-20T00:00:00Z';
  return { ...s, stage: 'building', ...over };
};
const step = (state: DeliveryState, status = 'paused', outcome: string | null = null) => developStep({ state, status, outcome }, NOW);

describe('what a feature is waiting for', () => {
  it.each<[string, DeliveryState, string, string | null, string, string]>([
    ['a new draft', newDelivery('Save a comparison'), 'paused', null, 'waiting', 'Check the brief'],
    ['an accepted brief', accepted(), 'paused', null, 'waiting', 'Start the build'],
    ['a paused session', accepted({ session: { engine: 'pi', id: 's', file: null, recovery: null } }), 'paused', null, 'waiting', 'Carry on building'],
    ['an open question', accepted({ decisions: [{ id: 'q', question: 'Who can see it?', answer: null }] }), 'paused', null, 'waiting', 'Answer its question'],
    ['a saved version', accepted({ stage: 'review', candidate: REV }), 'paused', null, 'waiting', 'Prepare a preview'],
    ['a live preview', accepted({ stage: 'review', candidate: REV, preview: { url: grant(NOW + 60_000), status: 'ready', detail: '' } }), 'paused', null, 'waiting', 'Try it'],
    ['an expired preview', accepted({ stage: 'review', candidate: REV, preview: { url: grant(NOW - 60_000), status: 'ready', detail: '' } }), 'paused', null, 'waiting', 'Refresh the preview'],
    ['a running worker', accepted(), 'running', null, 'underway', 'Building'],
    ['autopilot', accepted({ autopilot: { enabled: true, rounds: 1, maxRounds: 6, startedAt: '' } }), 'paused', null, 'underway', 'On autopilot'],
    ['an open pull request', accepted({ stage: 'pr_open' }), 'paused', null, 'underway', 'Waiting for the checks'],
    ['a failed pull request', accepted({ stage: 'pr_open', release: { revision: REV, ci: 'failure' } as DeliveryState['release'] }), 'paused', null, 'waiting', 'See why the checks failed'],
    ['a failure', accepted(), 'failed', null, 'stopped', 'Failed'],
    ['one he stopped', accepted(), 'completed', 'stopped_by_user', 'stopped', 'Stopped'],
    ['one that made nothing', accepted(), 'completed', null, 'stopped', 'Ended with nothing to try'],
    ['an accepted preview-only feature', accepted({ stage: 'accepted', acceptedAt: 'today', candidate: REV }), 'completed', null, 'done', 'Accepted'],
    ['one ready to release', accepted({ stage: 'accepted', acceptedAt: 'today', batch: REV, candidate: REV, releasePolicy: 'pull_request', gate: { passed: true, evidence: '', revision: REV } }), 'completed', null, 'waiting', 'Release it'],
    ['one in production', accepted({ stage: 'deployed' }), 'completed', 'stopped_by_user', 'done', 'Live'],
  ])('%s', (_name, state, status, outcome, group, words) => {
    expect(step(state, status, outcome)).toMatchObject({ group, step: words });
  });
});

describe('a feature as a row', () => {
  const source = (state: DeliveryState, title = 'Save a comparison'): DevelopSource => ({ buildId: 'b', title, status: 'paused', outcome: null, updatedAt: '2026-12-21T10:00:00Z', state });

  it('leads with the question, and never repeats the title', () => {
    expect(developRow(source(accepted({ decisions: [{ id: 'q', question: 'Who can see it?', answer: null }] })), NOW).detail).toBe('Who can see it?');
    expect(developRow(source(accepted()), NOW).detail).toBe('');
    expect(developRow(source(accepted(), 'Another name'), NOW).detail).toBe('Save a comparison');
  });

  it('cuts a long brief to one line', () => {
    const state = accepted();
    state.brief.constraints = 'word '.repeat(200);
    expect(developRow(source(state), NOW).detail.length).toBeLessThanOrEqual(240);
  });

  it('carries nothing he wrote or was asked, for a member', () => {
    const state = accepted({ decisions: [{ id: 'q', question: 'SECRET question', answer: null }] });
    state.brief.constraints = 'SECRET constraint';
    state.autopilot = { enabled: true, rounds: 1, maxRounds: 6, startedAt: '', stopReason: 'SECRET reason' };
    expect(JSON.stringify(developRow(source(memberDeliveryState(state)), NOW))).not.toContain('SECRET');
  });
});

describe('the sentence under the title', () => {
  it('counts what waits, then what runs', () => {
    expect(developSentence([])).toBe('Nothing is waiting for you.');
    expect(developSentence([{ group: 'waiting' }])).toBe('1 build is waiting for you.');
    expect(developSentence([{ group: 'waiting' }, { group: 'waiting' }, { group: 'underway' }])).toBe('2 builds are waiting for you. 1 under way.');
    expect(developSentence([{ group: 'waiting' }], true)).not.toContain('you');
  });
});
