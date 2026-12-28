import { describe, expect, it } from 'vitest';
import { startHandoff, type Handoff } from '$lib/selfimprove/handoff';
import type { BacklogItemData } from '$lib/selfimprove/types';
import type { WorkflowDay, WorkflowDayRow } from '$lib/workflows-client/day';
import {
  TURNED_DOWN, asksFaceId, askingItem, assemble, bestIdeas, connectionItem, flowItems, gateItem, ideaItem, likeIt, noteItem, readyItem, withFixes,
  type DoctorNote, type GateRow, type ReadyRow, type WaitingItem,
} from './waiting';

const now = new Date('2026-12-22T21:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();

const gate = (p: Partial<GateRow>): GateRow => ({
  jobId: 'job-1', key: 'confirm:c1', kind: 'confirm', conversationId: 't1', status: 'gated', openedAt: ago(0.1),
  payload: { type: 'confirm', confirmId: 'c1', prompt: 'Send email?', card: { title: 'Send this email?', rows: [{ label: 'To', value: 'robin@example.com' }, { label: 'Subject', value: 'Saturday' }, { label: 'Message', value: 'Hi' }] } },
  ...p,
});

describe('what jkai has stopped on', () => {
  it('is its card in a line, with the frame the chat draws', () => {
    expect(gateItem(gate({}), now)).toMatchObject({
      id: 'gate:job-1:confirm:c1', kind: 'approval', part: 'now', title: 'Send this email?', detail: 'robin@example.com · Saturday', thread: 't1',
      gate: { jobId: 'job-1', key: 'confirm:c1', kind: 'confirm' },
    });
  });
  it('reads a card from before cards had rows', () => {
    expect(gateItem(gate({ payload: { prompt: 'Run the thing?\nIt runs the thing.' } }), now)).toMatchObject({ title: 'Run the thing?', detail: null });
  });
  it('knows a plan, a question and a key', () => {
    expect(gateItem(gate({ kind: 'plan', key: 'plan:p', payload: { plan: { summary: 'Three small changes', steps: [{}, {}] } } }), now)).toMatchObject({ kind: 'plan', title: 'Go ahead with this plan?', detail: 'Three small changes' });
    expect(gateItem(gate({ kind: 'clarify', key: 'clarify:q', payload: { questions: [{ text: 'Which Sam?' }, { text: 'When?' }] } }), now)).toMatchObject({ kind: 'question', title: 'Which Sam?', detail: 'And 1 more to answer' });
    expect(gateItem(gate({ kind: 'secret_request', key: 'secret:s', payload: { title: 'Mapbox', reason: 'To draw the map' } }), now)).toMatchObject({ kind: 'key', title: 'Mapbox', detail: 'To draw the map' });
    expect(gateItem(gate({ kind: 'reply_code' }), now)).toBeNull();
  });
  it('carries the private form for a key, and for a password a connection wants', () => {
    const form = { id: 's', title: 'Key for Mapbox', fields: [{ name: 'token', label: 'Token', secret: true }], jobId: 'job-1', requestId: 's' };
    expect(gateItem(gate({ kind: 'secret_request', key: 'secret:s', payload: { title: 'Mapbox', form } }), now)).toMatchObject({ title: 'Key for Mapbox', form });
    const link = { group: 'Integrations', status: 'auth_expired' as const, fixHint: null, fixUrl: 'https://example.com/admin/connections', since: null };
    const apple = connectionItem({ ...link, id: 'integration:apple-calendar:1', label: 'Apple Calendar', detail: 'iCloud HTTP 401' });
    expect(apple.form).toMatchObject({ connection: 'integration:apple-calendar:1', fields: [{ name: 'password', secret: true }, { name: 'username' }] });
    expect(apple.detail).toMatch(/^Apple has stopped accepting the password/);
    expect(apple.rows.at(-1)).toMatchObject({ label: 'What to do', value: expect.stringMatching(/tried with Apple before it is saved/) });
    // A phone whose Face ID is not set up has the page to fall back on.
    expect(apple.link).toEqual({ label: 'Do it on the website instead', url: link.fixUrl });
    // A sign-in is only ever done on its own page, and that page is opened at once.
    const gmail = connectionItem({ ...link, id: 'gmail:1', label: 'Gmail', detail: 'invalid_grant' });
    expect(gmail.form).toBeUndefined();
    expect(gmail.link).toMatchObject({ label: 'Sign in to Google', url: expect.stringMatching(/\/api\/gmail\/connect$/) });
  });
  it('offers nothing but to put it off for a connection nobody can repair by pressing', () => {
    const down = connectionItem({ id: 'elevenlabs', label: 'ElevenLabs', group: 'AI', status: 'broken', detail: 'timed out', fixHint: 'Check the key', fixUrl: 'https://example.com/x', since: null });
    expect(down).toMatchObject({ title: 'ElevenLabs has stopped working', answers: [{ op: 'snooze' }] });
    expect(down.link).toBeUndefined();
    expect(down.form).toBeUndefined();
    expect(down.rows.at(-1)?.value).toMatch(/nothing to change here/);
  });
  it('says a turn that died holding was cut off, for a day, and offers to ask again', () => {
    const cut = gateItem(gate({ status: 'interrupted', openedAt: ago(5) }), now);
    expect(cut).toMatchObject({ kind: 'cut', part: 'stopped', title: 'Send this email?', thread: 't1', answers: [{ op: 'ask', label: 'Ask it again' }] });
    expect(cut?.gate).toBeUndefined();
    const plan = gate({ status: 'interrupted', kind: 'plan', key: 'plan:p', payload: { plan: { summary: 'Add a walk at 16:00.', steps: [{}] } } });
    expect(gateItem(plan, now)?.title).toBe('Add a walk at 16:00.');
    expect(gateItem(gate({ status: 'interrupted', openedAt: ago(25) }), now)).toBeNull();
    expect(gateItem(gate({ status: 'interrupted', conversationId: null }), now)).toBeNull();
    expect(gateItem(gate({ status: 'done' }), now)).toBeNull();
  });
});

const run = (p: Partial<WorkflowDayRow>): WorkflowDayRow => ({ slug: 'briefing', workflowId: 'wf-1', title: 'Morning briefing', ran: 1, failed: 1, running: false, lastAt: '2026-12-22T07:00:00Z', lastStatus: 'failed', error: 'HTTP 401', ...p });
const day = (p: Partial<WorkflowDay>): WorkflowDay => ({ ran: 0, failed: 0, running: 0, waiting: [], rows: [], next: null, schedulesOn: 0, ...p });
const note = (p: Partial<DoctorNote>): DoctorNote => ({
  id: 'k1', status: 'proposed', fixKind: 'unclassified', workflowId: 'wf-9', workflowName: 'canvas:price-watch', canvasSlug: 'price-watch', symptom: 'HTTP 500',
  cause: 'The shop moved its page.', fix: 'Point it at the new address.', occurrences: 4, lastSeen: ago(3), ...p,
});

describe('workflows and the doctor', () => {
  it('sends him to the workflow for a question jkai has while building it', () => {
    const item = askingItem({ slug: 'jokes', title: 'Hourly jokes', question: 'Which\nroom should it play in?', at: ago(1) });
    expect(item).toMatchObject({ id: 'flow-build:jokes', kind: 'flow', part: 'stopped', title: 'Hourly jokes', detail: 'Which room should it play in?', flow: 'jokes', answers: [], rows: [] });
    expect(item.link).toBeUndefined();
    expect(askingItem({ slug: 'jokes', title: 'J', question: null, at: ago(1) }).detail).toBe('jkai has a question before it can build it');
  });

  it('offers a failed one a second go, or jkai, and hands jkai what it said', () => {
    const [f] = flowItems(day({ rows: [run({}), run({ workflowId: 'ok', lastStatus: 'completed' })] }));
    expect(f).toMatchObject({ id: 'flow:wf-1', part: 'stopped', detail: 'Failed at 07:00', flow: 'briefing' });
    expect(f.answers.map((a) => a.op)).toEqual(['run', 'ask']);
    expect(f.answers[1].ask).toContain('“HTTP 401”');
  });
  it('makes one broken workflow one item, with the doctor’s reason on it', () => {
    const { flows, fixes } = withFixes(flowItems(day({ rows: [run({})] })), [note({ workflowId: 'wf-1', cause: 'The key ran out.' })], false);
    expect(fixes).toEqual([]);
    expect(flows[0].rows).toContainEqual({ label: 'Why', value: 'The key ran out.' });
  });
  it('groups the rest by workflow and says a yes is jkai’s to carry out', () => {
    const { fixes } = withFixes([], [note({}), note({ id: 'k2' })], false);
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({ id: 'fix:wf-9', part: 'later', title: 'Price watch keeps going wrong' });
    expect(fixes[0].rows).toContainEqual({ label: 'Also', value: '1 more note on the same workflow' });
    expect(fixes[0].answers[0].ask).toContain('Point it at the new address.');
  });
  it('leaves out the site’s own timer, what is dealt with, and a sign-in the connection already says', () => {
    const all = [note({ workflowName: 'Daydream commissioning maintenance' }), note({ status: 'dismissed' }), note({ fixKind: 'expired-oauth' })];
    expect(withFixes([], all, true).fixes).toEqual([]);
    expect(withFixes([], all, false).fixes).toHaveLength(1);
  });
});

const ready = (h: Partial<Handoff> = {}): ReadyRow => ({ slug: 'tides', title: 'Tide times', detail: 'A table of them.', criteria: ['It lists a week'], handoff: startHandoff({ repo: 'SR-Main', at: ago(2), state: 'ready', prUrl: 'https://github.com/zerosumpain/SR-Main/pull/1', ...h }) });

describe('finished work', () => {
  it('can be tried, or sent back with a reason, and is merged on the site', () => {
    expect(readyItem(ready({ link: 'http://preview.test/', note: 'Try a neap tide' }), 'https://x/work')).toMatchObject({ id: 'build:tides', part: 'stopped', version: ago(2), answers: [{ op: 'back', text: expect.any(String) }], link: { label: 'Try it', url: 'http://preview.test/' } });
    const plain = readyItem(ready(), 'https://x/work')!;
    expect(plain.link).toEqual({ label: 'Open it on the site', url: 'https://x/work' });
    expect(plain.rows).toContainEqual({ label: 'It must', value: 'It lists a week' });
  });
  it('is only what is finished and unanswered', () => {
    expect([ready({ state: 'queued' }), ready({ state: 'building' }), ready({ state: 'live' }), ready({ approvedAt: ago(1) })].map((r) => readyItem(r, 'x'))).toEqual([null, null, null, null]);
  });
});

const idea = (slug: string, p: Partial<BacklogItemData> = {}): BacklogItemData => ({ slug, title: slug, detail: `About ${slug}`, kind: 'feature', status: 'open', priority: 2, attempts: 0, createdAt: ago(100), updatedAt: ago(100), ...p });
const cited = (n: number) => Array.from({ length: n }, () => ({})) as BacklogItemData['citations'];
const brief = (p: object = {}) => ({
  problem: '', outcome: 'A weekly digest', acceptanceCriteria: ['It arrives on Sunday'], constraints: [], nonGoals: ['No charts'], dependencies: [], implementationNotes: [], validation: [],
  assumptions: [], openQuestions: [], decisions: [], relatedItems: [], effort: 'small', risk: 'low', readiness: { score: 90, status: 'ready', reason: '' }, assistantSummary: 'One email a week.', modelId: 'm', groomedAt: ago(1), revision: 2, ...p,
}) as NonNullable<BacklogItemData['grooming']>;

describe('ideas', () => {
  const best = (all: BacklogItemData[], wanted = 9) => bestIdeas(all, 4, wanted).ideas.map((i) => i.title);

  it('come most important first, then most asked for, then newest', () => {
    const got = best([
      idea('Heating alarm', { priority: 1, createdAt: ago(9) }), idea('Tide tables', { priority: 1, citations: cited(2) }), idea('Bird song log', { priority: 1, createdAt: ago(2) }), idea('Paint colours', { priority: 3, citations: cited(9) }),
    ]);
    expect(got).toEqual(['Tide tables', 'Bird song log', 'Heating alarm', 'Paint colours']);
  });
  it('are read only as far as they are wanted', () => {
    const all = ['Tide tables', 'Bird song log', 'Heating alarm'].map((t) => idea(t));
    expect(bestIdeas(all, 4, 2)).toMatchObject({ ideas: [{}, {}], more: 1 });
  });
  it('are not the same thing in other words, on the list or already decided', () => {
    const one = 'Event Discovery via Ticketmaster', two = 'Add Ticketmaster as a Daydream event-discovery source';
    expect(best([idea(one, { priority: 1 }), idea(two)])).toEqual([one]);
    expect(best([idea(one, { status: 'abandoned', parkedReason: TURNED_DOWN }), idea(two)])).toEqual([]);
    expect(best([idea(one, { status: 'abandoned', parkedReason: 'Stale' }), idea(two)])).toEqual([two]);
    expect(best([idea(one, { status: 'shipped' }), idea(two)])).toEqual([]);
    expect(best([idea('Weekly synthesis digest'), idea('Cross-signal synthesis engine')])).toHaveLength(2);
    expect(likeIt(idea(one), [idea(one), idea(two), idea('Tide tables')], 4).map((i) => i.title)).toEqual([two]);
  });
  it('say what he would get, not how the miner filed them', () => {
    const i = ideaItem(idea('Air quality', { detail: '[data_source for daydream] It is verified but unused. Value: Pollen in the health notes. Integration path: Poll it hourly.' }));
    expect(i.detail).toBe('Pollen in the health notes.');
    expect(i.rows).toEqual([{ label: 'What you would get', value: 'Pollen in the health notes.' }, { label: 'Why', value: 'It is verified but unused.' }, { label: 'How', value: 'Poll it hourly.' }]);
    expect(ideaItem(idea('Plain', { detail: 'Just an idea.' })).rows).toEqual([{ label: 'The idea', value: 'Just an idea.' }]);
  });
  it('leave out what is settled, building, spent, or about the engine', () => {
    const got = best([
      idea('Tide tables'),
      idea('a', { status: 'shipped' }), idea('b', { buildRef: 'delivery:1' }), idea('c', { commissionId: 'x' }), idea('d', { attempts: 4 }), idea('e', { kind: 'engine' }), idea('f', { grooming: brief({ acceptedAt: ago(1) }) }),
    ]);
    expect(got).toEqual(['Tide tables']);
  });
  it('are planned before they are queued', () => {
    expect(ideaItem(idea('x', { citations: cited(3) }))).toMatchObject({ part: 'later', answers: [{ op: 'brief' }, { op: 'later' }, { op: 'no' }] });
    const planned = ideaItem(idea('x', { grooming: brief() }));
    expect(planned.answers.map((a) => a.op)).toEqual(['accept', 'later', 'no']);
    expect(planned.version).toBeTruthy();
    expect(planned.rows).toContainEqual({ label: 'Done when', value: 'It arrives on Sunday' });
  });
});

describe('the list', () => {
  const item = (id: string, kind: WaitingItem['kind'], part: WaitingItem['part'], at: string | null): WaitingItem => ({ id, kind, part, title: id, detail: null, at, rows: [], answers: [] });
  it('is what jkai holds for, longest first, then what stopped, then what can wait, and counts only the first two', () => {
    const list = assemble([
      item('idea-1', 'idea', 'later', ago(1)), item('idea-2', 'idea', 'later', ago(0)), item('note', 'note', 'later', ago(1)), item('build', 'build', 'stopped', ago(1)),
      item('old', 'connection', 'stopped', ago(9)), item('new', 'connection', 'stopped', ago(2)), item('late', 'approval', 'now', ago(1)), item('first', 'plan', 'now', ago(2)),
    ], { moreIdeas: 4, missing: ['the ideas'] });
    expect(list.items.map((i) => i.id)).toEqual(['first', 'late', 'new', 'old', 'build', 'note', 'idea-1', 'idea-2']);
    expect(list).toMatchObject({ count: 5, moreIdeas: 4, missing: ['the ideas'] });
  });

  it('says it needs Face ID exactly where the route will ask for it', () => {
    const every = [
      ...flowItems(day({ rows: [run({})], waiting: [{ slug: 's', title: 'S', at: ago(1) }] })),
      ...withFixes([], [note({})], false).fixes,
      connectionItem({ id: 'apple', label: 'Apple Calendar', group: 'g', status: 'auth_expired', detail: 'HTTP 401', fixHint: null, fixUrl: 'https://example.com', since: null }),
      noteItem({ id: 'n', title: 'N', reason: 'report_back', reasonLabel: 'A report came back', createdAt: ago(1) }),
      ideaItem(idea('x')), ideaItem(idea('x', { grooming: brief() })),
      readyItem(ready(), 'x')!,
    ];
    const answers = every.flatMap((i) => i.answers.map((a) => ({ id: i.id, ...a })));
    expect(answers.some((a) => a.faceId)).toBe(true);
    for (const a of answers) expect(!!a.faceId, `${a.id} ${a.op}`).toBe(asksFaceId(a.id, a.op));
  });
});
