import { describe, expect, it } from 'vitest';
import type { BriefLint, DeliveryState } from '$lib/constants/development';
import { newDelivery } from '$lib/jkai/development';
import type { BacklogItemData } from '$lib/selfimprove/types';
import type { WorkflowDay, WorkflowDayRow } from '$lib/workflows-client/day';
import {
  TURNED_DOWN, asksFaceId, askingItem, assemble, bestIdeas, buildItem, connectionItem, flowItems, gateItem, ideaItem, likeIt, noteItem, withFixes, wouldDo,
  type BuildRow, type DoctorNote, type GateRow, type WaitingItem,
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
  it('offers nothing to press for a connection nobody can repair by pressing', () => {
    const down = connectionItem({ id: 'elevenlabs', label: 'ElevenLabs', group: 'AI', status: 'broken', detail: 'timed out', fixHint: 'Check the key', fixUrl: 'https://example.com/x', since: null });
    expect(down).toMatchObject({ title: 'ElevenLabs has stopped working', answers: [] });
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

const lint = (p: Partial<BriefLint> = {}): BriefLint => ({ revision: 1, at: ago(1), lane: { lane: 'site', reason: '', source: 'grooming' }, findings: [], routesChecked: true, ...p });
const elsewhere = { lane: 'other-repo', repo: 'zerosumpain/SR-Jkai-Core', reason: 'It changes the chat.', source: 'grooming' } satisfies BriefLint['lane'];
const state = (p: Partial<DeliveryState>, brief: Partial<DeliveryState['brief']> = {}): DeliveryState => {
  const s = newDelivery('A thing');
  return { ...s, commissioned: true, ...p, brief: { ...s.brief, outcome: 'It does a thing', ...brief } };
};
const build = (s: DeliveryState, p: Partial<BuildRow> = {}): BuildRow => ({ buildId: 'b1', title: 'A thing', status: 'paused', outcome: null, updatedAt: ago(48), revision: 7, state: s, ...p });

describe('builds', () => {
  it('puts the brief’s question first, and can be answered, built as it stands, or dropped', () => {
    const i = buildItem(build(state({ stage: 'brief', autopilot: { enabled: false, rounds: 0, maxRounds: 6, startedAt: ago(50), stopReason: 'A question in it needs you.' } }, { questions: 'Which inbox?\nHow often?' })), now)!;
    expect(i).toMatchObject({ id: 'build:b1', kind: 'build', part: 'stopped', detail: 'Which inbox?', version: '7' });
    expect(i.rows.some((r) => r.label === 'Why it stopped')).toBe(false);
    expect(i.rows).toContainEqual({ label: 'Its questions', value: 'Which inbox?\nHow often?' });
    expect(i.answers.map((a) => a.op)).toEqual(['answer', 'build', 'drop']);
  });
  it('does not offer an answer that would only stop again, when it belongs in another repository', () => {
    const i = buildItem(build(state({ stage: 'brief' }, { questions: '- Which inbox?', lint: lint({ lane: elsewhere }) })), now)!;
    expect(i.detail).toBe('It belongs in SR-Jkai-Core, and only the site can be built from here');
    expect(i.answers.map((a) => a.label)).toEqual(['Talk it over with jkai', 'Build it on the site anyway', 'Drop it']);
    expect(i.rows).toContainEqual({ label: 'Why', value: 'It changes the chat.' });
  });
  it('reads a nightly brief, which arrives whole, as the one line that says what it is for', () => {
    const whole = '## Accepted implementation brief\n\nFeature: A thing\nProblem: It is missing.\nDesired outcome: One tidy list.\nDelivery profile: small\n\nAcceptance criteria:\n- It lists.';
    const i = buildItem(build(state({ stage: 'brief', autopilot: { enabled: false, rounds: 0, maxRounds: 6, startedAt: ago(9), stopReason: 'Autopilot will not accept this brief on its own: its score is low.' } }, { outcome: whole })), now)!;
    expect(i.rows).toContainEqual({ label: 'What it would do', value: 'One tidy list.' });
    expect(i.detail).toBe('Its score is low.');
    expect(wouldDo('## Heading\nJust this.')).toBe('Just this.');
  });
  it('takes the dashes off a model’s questions', () => {
    const i = buildItem(build(state({ stage: 'brief' }, { questions: '- Which inbox?\n- How often?' })), now)!;
    expect(i.rows[0]).toEqual({ label: 'Its questions', value: 'Which inbox?\nHow often?' });
  });
  it('asks a worker’s question', () => {
    const i = buildItem(build(state({ stage: 'needs_input', decisions: [{ id: 'd1', question: 'Blue or green?', answer: null }] }, { acceptedAt: ago(60) }), { status: 'paused' }), now)!;
    expect(i).toMatchObject({ detail: 'Blue or green?' });
    expect(i.answers.map((a) => a.op)).toEqual(['answer', 'drop']);
  });
  it('points at the pull request when that is all that is left', () => {
    const i = buildItem(build(state({ stage: 'accepted', acceptedAt: ago(90), release: { prUrl: 'https://github.com/x/y/pull/1', awaitingOwner: 'CI passed on a draft pull request.' } as DeliveryState['release'] }, { acceptedAt: ago(99) }), { status: 'completed' }), now)!;
    expect(i).toMatchObject({ detail: 'CI passed on a draft pull request.', answers: [], link: { url: 'https://github.com/x/y/pull/1' } });
    const auto = { enabled: false, rounds: 1, maxRounds: 6, startedAt: ago(90), stopReason: 'This candidate already has a pull request open.' };
    const left = buildItem(build(state({ stage: 'accepted', acceptedAt: ago(90), autopilot: auto, release: { prUrl: 'https://x/1', awaitingOwner: 'CI passed.' } as DeliveryState['release'] }, { acceptedAt: ago(99) }), { status: 'completed' }), now)!;
    expect(left.answers.map((a) => a.label)).toEqual(['Leave it']);
  });
  it('leaves out what he stopped, what nobody has touched in three months, and what is under way', () => {
    const stopped = { enabled: false, rounds: 0, maxRounds: 6, startedAt: ago(50), stopReason: 'Stopped by you.' };
    expect(buildItem(build(state({ autopilot: stopped })), now)).toBeNull();
    expect(buildItem(build(state({}), { updatedAt: ago(24 * 91) }), now)).toBeNull();
    expect(buildItem(build(state({}, { acceptedAt: ago(9) }), { status: 'running' }), now)).toBeNull();
    expect(buildItem(build(state({ commissioned: false })), now)).toBeNull();
  });
});

const idea = (slug: string, p: Partial<BacklogItemData> = {}): BacklogItemData => ({ slug, title: slug, detail: `About ${slug}`, kind: 'feature', status: 'open', priority: 2, attempts: 0, createdAt: ago(100), updatedAt: ago(100), ...p });
const cited = (n: number) => Array.from({ length: n }, () => ({})) as BacklogItemData['citations'];
const brief = (p: object = {}) => ({
  problem: '', outcome: 'A weekly digest', acceptanceCriteria: ['It arrives on Sunday'], constraints: [], nonGoals: ['No charts'], dependencies: [], implementationNotes: [], validation: [],
  assumptions: [], openQuestions: [], decisions: [], relatedItems: [], effort: 'small', risk: 'low', readiness: { score: 90, status: 'ready', reason: '' }, assistantSummary: 'One email a week.', modelId: 'm', groomedAt: ago(1), revision: 2, lint: lint(), ...p,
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
  it('are not offered a yes that would lead nowhere', () => {
    const i = ideaItem(idea('x', { grooming: brief({ lint: lint({ lane: elsewhere }) }) }));
    expect(i.answers.map((a) => a.op)).toEqual(['ask', 'later', 'no']);
    expect(i.detail).toContain('SR-Jkai-Core');
  });
});

describe('the list', () => {
  const item = (id: string, kind: WaitingItem['kind'], part: WaitingItem['part'], at: string | null): WaitingItem => ({ id, kind, part, title: id, detail: null, at, rows: [], answers: [] });
  it('is what jkai holds for, longest first, then what stopped, then what can wait, and counts only the first two', () => {
    const list = assemble([
      item('idea-1', 'idea', 'later', ago(1)), item('idea-2', 'idea', 'later', ago(0)), item('note', 'note', 'later', ago(1)), item('build', 'build', 'stopped', ago(1)),
      item('old', 'connection', 'stopped', ago(9)), item('new', 'connection', 'stopped', ago(2)), item('late', 'approval', 'now', ago(1)), item('first', 'plan', 'now', ago(2)),
    ], { moreIdeas: 4, missing: ['your builds'] });
    expect(list.items.map((i) => i.id)).toEqual(['first', 'late', 'new', 'old', 'build', 'note', 'idea-1', 'idea-2']);
    expect(list).toMatchObject({ count: 5, moreIdeas: 4, missing: ['your builds'] });
  });

  it('says it needs Face ID exactly where the route will ask for it', () => {
    const every = [
      ...flowItems(day({ rows: [run({})], waiting: [{ slug: 's', title: 'S', at: ago(1) }] })),
      ...withFixes([], [note({})], false).fixes,
      connectionItem({ id: 'apple', label: 'Apple Calendar', group: 'g', status: 'auth_expired', detail: 'HTTP 401', fixHint: null, fixUrl: 'https://example.com', since: null }),
      noteItem({ id: 'n', title: 'N', reason: 'report_back', reasonLabel: 'A report came back', createdAt: ago(1) }),
      ideaItem(idea('x')), ideaItem(idea('x', { grooming: brief() })),
      buildItem(build(state({ stage: 'brief' }, { lint: lint({ lane: elsewhere }) })), now)!,
      buildItem(build(state({ stage: 'brief' }, { questions: 'Which?' })), now)!, buildItem(build(state({ stage: 'brief' })), now)!,
      buildItem(build(state({ stage: 'review', candidate: 'abc' }, { acceptedAt: ago(1) })), now)!,
      buildItem(build(state({ stage: 'needs_input', decisions: [{ id: 'd', question: 'Q?', answer: null }] }, { acceptedAt: ago(1) })), now)!,
    ];
    const answers = every.flatMap((i) => i.answers.map((a) => ({ id: i.id, ...a })));
    expect(answers.some((a) => a.faceId)).toBe(true);
    for (const a of answers) expect(!!a.faceId, `${a.id} ${a.op}`).toBe(asksFaceId(a.id, a.op));
  });
});
