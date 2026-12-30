import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BacklogItemData } from '$lib/selfimprove/types';

const m = vi.hoisted(() => ({
  ready: null as unknown, item: null as unknown, open: [] as unknown[],
  answer: vi.fn(), groom: vi.fn(), draft: vi.fn(), update: vi.fn(), priority: vi.fn(), park: vi.fn(), doctor: vi.fn(), act: vi.fn(), day: vi.fn(), asking: vi.fn(), start: vi.fn(),
  mail: [] as unknown[], papers: { actions: [] as unknown[], dates: [] as unknown[] }, state: { todos: [], later: {} } as import('./needs-state').NeedsState, site: [] as unknown[], ambitions: [] as unknown[], answerAsk: vi.fn(), mark: vi.fn(), patch: vi.fn(), dates: vi.fn(),
  joined: [] as import('$lib/daydream/joined/joined.server').JoinedNote[], doIt: vi.fn(), undoIt: vi.fn(), solve: vi.fn(), rate: vi.fn(), reason: vi.fn(), reopen: vi.fn(),
}));
vi.mock('$lib/db', () => ({ db: { execute: async () => ({ rows: [] }) } }));
vi.mock('$lib/brain/plans.server', () => ({ plansForHim: async () => [] }));
vi.mock('$lib/site-review/queue.server', () => ({ loadQueue: async () => (m.ready ? [m.ready] : []), queueItem: async () => m.ready, answerItem: m.answer }));
vi.mock('$lib/site-review/backlog-ports.server', () => ({ backlogPorts: () => ({ groom: m.groom }) }));
vi.mock('$lib/selfimprove/backlog', () => ({
  MAX_ATTEMPTS: 4, getBacklogItem: async () => m.item, listBacklog: async () => m.open, saveBriefDraft: m.draft, updateBacklogItem: m.update, setPriority: m.priority, setParked: m.park,
}));
vi.mock('$lib/workflows-client/doctor-client', () => ({ doctorOverview: m.doctor, actOnDoctorFinding: m.act }));
vi.mock('$lib/workflows-client/day.server', () => ({ loadWorkflowDay: m.day, workflowsAsking: m.asking }));
vi.mock('$lib/workflows-client/start-run', () => ({ startRun: m.start }));
vi.mock('$lib/connectors/watch-store', () => ({ connectorAttention: async () => ({ items: [], checkedAt: null }) }));
vi.mock('$lib/daydream/summary.server', () => ({ loadDaydreamSummary: async () => ({ waiting: [] }) }));
vi.mock('$lib/daydream/joined/joined.server', () => ({ loadJoined: async (_now: Date, o: { id?: string } = {}) => m.joined.filter((j) => !o.id || j.id === o.id), reopenJoined: m.reopen }));
vi.mock('$lib/daydream/act/act.server', () => ({ doIt: m.doIt, undoIt: m.undoIt }));
vi.mock('$lib/daydream/act/solution.server', () => ({ runSolution: m.solve, undoSolution: vi.fn() }));
vi.mock('$lib/daydream/thought-store', () => ({ recordFeedback: m.rate }));
vi.mock('$lib/daydream/reasons.server', () => ({ recordReason: m.reason }));
vi.mock('./mail-asks.server', () => ({ mailAsks: async () => m.mail, mailDates: m.dates, markMailDone: m.mark }));
vi.mock('./site-needs.server', () => ({ SITE_NEEDS: [['the comments', async () => m.site]] }));
vi.mock('./needs-state.server', () => ({
  loadNeedsState: async () => m.state,
  changeNeedsState: async (_now: Date, fn: (s: typeof m.state) => { state: typeof m.state; out: unknown }) => {
    const { state, out } = fn(m.state);
    m.state = state;
    return out;
  },
}));
vi.mock('$lib/server/extracted-app', () => ({ getFromExtracted: async () => m.papers, requestExtracted: m.patch }));
vi.mock('$lib/brain/ambitions.server', async () => ({
  AmbitionError: (await import('$lib/brain/ambitions')).AmbitionError,
  asksWaiting: async () => m.ambitions,
  answerAsk: m.answerAsk,
}));

import { addToList, answerWaiting, loadNeeds, loadWaiting, waitingSubject } from './waiting.server';

const now = new Date('2026-12-22T21:00:00Z');
const at = '2026-12-22T09:00:00Z';
const ask = (id: string, op: string, p: { text?: string; version?: string | null } = {}) => answerWaiting({ id, op, text: '', version: null, ...p }, now);

const idea = (p: Partial<BacklogItemData> = {}): BacklogItemData => ({ slug: 'digest', title: 'Weekly digest', detail: 'One email', kind: 'feature', status: 'open', priority: 1, attempts: 0, createdAt: at, updatedAt: at, ...p });
const brief = (p: object = {}) => ({
  outcome: 'A digest', acceptanceCriteria: [], nonGoals: [], assumptions: [], openQuestions: [], effort: 'small', risk: 'low', assistantSummary: 'One email a week.', groomedAt: at, revision: 2,
  lint: { revision: 2, at, lane: { lane: 'site', reason: '', source: 'grooming' }, findings: [], routesChecked: true }, ...p,
}) as unknown as NonNullable<BacklogItemData['grooming']>;

beforeEach(() => {
  vi.clearAllMocks();
  m.ready = null; m.item = null; m.open = [];
  m.draft.mockImplementation(async (_slug: string, grooming: object) => ({ ...(m.item as object), grooming }));
  m.park.mockImplementation(async () => idea());
  m.act.mockResolvedValue({ status: 200, body: { ok: true } });
  m.doctor.mockResolvedValue({ stories: [] });
  m.day.mockResolvedValue({ ran: 0, failed: 0, running: 0, waiting: [], rows: [], next: null, schedulesOn: 0 });
  m.asking.mockResolvedValue([]);
  m.mail = []; m.papers = { actions: [], dates: [] }; m.state = { todos: [], later: {} }; m.site = []; m.joined = []; m.ambitions = [];
  m.mark.mockResolvedValue(true);
  m.patch.mockResolvedValue({ status: 200 });
  m.dates.mockResolvedValue({ coming: [], changed: [] });
});

describe('what Face ID signs', () => {
  it('is the item, the button, the version he read and a fingerprint of his words', () => {
    // The app's own test holds these two lines (`WaitingTests`).
    expect(waitingSubject({ id: 'build:b1', op: 'build', version: '7', text: '' })).toBe('build:b1/build/7/-');
    expect(waitingSubject({ id: 'build:b1', op: 'answer', version: '7', text: 'Blue, please.' })).toBe(
      'build:b1/answer/7/2998bd1f487a49a2f40742f1515c08889f72aa0abb08b099bc903f609e015760',
    );
  });
});

describe('what goes together', () => {
  const join = (p: Partial<(typeof m.joined)[number]> = {}): (typeof m.joined)[number] => ({
    id: 'n1', title: 'Your passport and Lisbon', summary: 'It runs out in February.', next: 'Renew it', stake: 'risk', worth: 88, why: 'Portugal may turn you away at the desk.', createdAt: at, until: '2027-01-05',
    parts: [{ ref: 'trip:t', stream: 'trip', title: 'Lisbon', href: '/trips/t', quiet: false }, { ref: 'file:f', stream: 'file', title: 'passport.pdf', href: '/drive?file=f', quiet: false }],
    press: { by: 'do', kind: 'reminder', label: 'Reminder: renew passport, 28 December 09:00', done: false, undoable: false }, ...p,
  });
  it('is on the list with why it matters, its own press and a way to hand it to jkai, and does not count as needing him', async () => {
    m.joined = [join(), join({ id: 'n2', press: null })];
    const { items, count } = await loadWaiting({ now, held: true });
    expect(count).toBe(0);
    expect(items.map((i) => i.id)).toEqual(['joined:n1', 'joined:n2']);
    expect(items[0]).toMatchObject({ kind: 'joined', part: 'later', detail: 'Portugal may turn you away at the desk.', due: '2027-01-05', from: 'Trip and document' });
    expect(items[0].answers.map((x) => x.op)).toEqual(['do', 'ask', 'good', 'snooze', 'no']);
    expect(items[0].answers[0].label).toBe('Set the reminder');
    expect(items[0].answers[1].ask).toContain('daydream note n1');
    expect(items[1].answers.map((x) => x.op)).not.toContain('do');
  });
  const mail = (id: string, p: object = {}) => ({ id, what: 'Cancel it or let it renew', due: '2026-12-31', days: 9, why: 'it has a date', score: 50, title: 'Your renewal', from: 'Example Cover', at, category: 'insurance', url: null, ...p });
  const withMail = (p = {}) => join({ until: '2027-01-05', press: null, parts: [{ ref: 'email:m1', stream: 'email', title: 'Your renewal', href: null, quiet: false }, { ref: 'file:f', stream: 'file', title: 'cover.pdf', href: null, quiet: false }], ...p });
  it('takes the place of an email it is about: its day, its count and its Done, so nothing is said twice or lost', async () => {
    m.joined = [withMail()];
    m.mail = [mail('m1'), mail('m2', { what: 'Another', due: '2026-12-28' })];
    const { items, count } = await loadWaiting({ now, held: true });
    expect(items.map((i) => [i.id, i.part, i.due])).toEqual([['mail:m2', 'due', '2026-12-28'], ['joined:n1', 'due', '2026-12-31']]);
    expect(count).toBe(2);
    expect(items[1].answers.map((x) => x.op)).toEqual(['ask', 'done', 'snooze', 'no']);
    expect(items[1].rows).toContainEqual({ label: 'The email asks', value: 'Cancel it or let it renew' });
  });
  it('gives the email its own row back when the join is put off or gone', async () => {
    m.mail = [mail('m1')];
    m.joined = [withMail()];
    m.state = { todos: [], later: { 'joined:n1': '2026-12-29' } };
    const list = await loadWaiting({ now, held: true });
    expect(list.items.map((i) => i.id)).toEqual(['mail:m1']);
    expect(list.putOff?.map((i) => i.id)).toEqual(['joined:n1']);
    m.joined = []; m.state = { todos: [], later: {} };
    expect((await loadWaiting({ now, held: true })).items.map((i) => i.id)).toEqual(['mail:m1']);
  });
  it('does not bring back an email he put off', async () => {
    m.mail = [mail('m1')];
    m.joined = [withMail()];
    m.state = { todos: [], later: { 'mail:m1': '2026-12-29' } };
    const list = await loadWaiting({ now, held: true });
    expect(list).toMatchObject({ count: 0, items: [{ id: 'joined:n1', part: 'later' }], putOff: [{ id: 'mail:m1' }] });
  });
  it('ticks the email off with it, and puts both back', async () => {
    m.joined = [withMail()];
    m.mail = [mail('m1')];
    expect(await ask('joined:n1', 'done')).toMatchObject({ status: 200, body: { item: { id: 'joined:n1', answers: [{ op: 'undo' }] } } });
    expect(m.mark).toHaveBeenCalledWith('m1', true);
    expect(m.rate).toHaveBeenCalledWith('n1', 'useful', undefined, 'action');
    expect(await ask('joined:n1', 'undo')).toMatchObject({ status: 200, body: { item: { part: 'due' } } });
    expect(m.mark).toHaveBeenLastCalledWith('m1', false);
    expect(m.reopen).toHaveBeenCalledWith('n1');
    m.mail = [];
    expect((await ask('joined:n1', 'done')).status).toBe(409);
  });
  it('is kept off a front page others can see when any of it is private', async () => {
    m.joined = [join({ parts: [{ ref: 'email:c', stream: 'email', title: 'Clinic', href: null, quiet: true }] })];
    expect((await loadWaiting({ now })).items[0].quiet).toBe(true);
  });
  it('does what its button says, with the way back', async () => {
    m.joined = [join()];
    m.doIt.mockImplementation(async () => {
      m.joined = [join({ press: { by: 'do', kind: 'reminder', label: 'Reminder set', done: true, undoable: true } })];
      return { ok: true, status: 'done', label: 'Reminder set for 28 December 09:00' };
    });
    expect(await ask('joined:n1', 'do')).toMatchObject({ status: 200, body: { message: 'Reminder set for 28 December 09:00', item: { answers: [{ op: 'undo' }] } } });
    expect(m.solve).not.toHaveBeenCalled();
  });
  it('comes back when its button is taken back, for the press had put it away as a yes', async () => {
    m.joined = [join({ press: { by: 'do', kind: 'reminder', label: 'Reminder set', done: true, undoable: true } })];
    m.undoIt.mockImplementationOnce(async () => { m.joined = [join()]; return { ok: true, message: 'Undone' }; });
    expect(await ask('joined:n1', 'undo')).toMatchObject({ status: 200, body: { message: 'Taken back.', item: { answers: [{ op: 'do' }, { op: 'ask' }, { op: 'good' }, { op: 'snooze' }, { op: 'no' }] } } });
    expect(m.reopen).toHaveBeenCalledWith('n1');
  });
  it('says why when it cannot, and keeps the item', async () => {
    m.joined = [join({ press: { by: 'solve', kind: 'track', label: 'Track sleep', done: false, undoable: false } })];
    m.solve.mockResolvedValue({ ok: false, reason: 'That is tracked already.' });
    expect(await ask('joined:n1', 'do')).toMatchObject({ status: 409, body: { error: 'That is tracked already.', item: { id: 'joined:n1' } } });
  });
  it('takes a yes, and a no to that one only', async () => {
    m.joined = [join()];
    expect(await ask('joined:n1', 'good')).toMatchObject({ status: 200, body: { item: null } });
    expect(m.rate).toHaveBeenCalledWith('n1', 'useful', undefined, 'explicit');
    expect(await ask('joined:n1', 'no')).toMatchObject({ body: { message: 'Gone. Just this one: others like it can still come.' } });
    expect(m.rate).toHaveBeenLastCalledWith('n1', 'not_useful', undefined, 'explicit');
    expect((await ask('joined:gone', 'good')).status).toBe(404);
    expect((await ask('joined:n1', 'run')).status).toBe(400);
  });
});

describe('finished work', () => {
  const ready = (h: object = {}) => ({ slug: 'tides', title: 'Tide times', detail: '', criteria: [], handoff: { state: 'ready', at, repo: 'SR-Main', link: null, note: null, approvedAt: null, ...h } });
  it('goes back to the queue with his reason, on the version he read', async () => {
    m.ready = ready();
    m.answer.mockResolvedValue({ ok: true });
    expect(await ask('build:tides', 'back', { version: 'older', text: 'Wrong port' })).toMatchObject({ status: 409, body: { item: { version: at } } });
    expect(m.answer).not.toHaveBeenCalled();
    expect(await ask('build:tides', 'back', { version: at, text: 'Wrong port' })).toMatchObject({ status: 200, body: { item: null } });
    expect(m.answer).toHaveBeenCalledWith('tides', { good: false, why: 'Wrong port' }, now);
  });
  it('is not merged from here, and is gone once it has moved on', async () => {
    m.ready = ready();
    expect(await ask('build:tides', 'good', { version: at })).toMatchObject({ status: 400 });
    m.ready = ready({ state: 'building' });
    expect(await ask('build:tides', 'back', { version: at, text: 'x' })).toMatchObject({ status: 409, body: { item: null } });
    m.ready = null;
    expect(await ask('build:tides', 'back')).toMatchObject({ status: 404 });
    expect(m.answer).not.toHaveBeenCalled();
  });
});

describe('an idea', () => {
  it('is written up once however often he taps, and outlives the phone', async () => {
    vi.useFakeTimers();
    try {
      m.item = idea();
      m.open = [m.item];
      let finish = (_: unknown) => {};
      m.groom.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      const first = ask('idea:digest', 'brief'), second = ask('idea:digest', 'brief');
      await vi.advanceTimersByTimeAsync(71_000);
      const still = { status: 200, body: { ok: true, message: expect.stringMatching(/still writing/), item: { id: 'idea:digest', answers: [], writing: true } } };
      expect(await first).toMatchObject(still);
      expect(await second).toMatchObject(still);
      expect(m.groom).toHaveBeenCalledOnce();
      expect((await loadWaiting({ now })).items).toMatchObject([{ id: 'idea:digest', detail: 'jkai is writing this up now', answers: [] }]);
      finish(brief());
      await vi.advanceTimersByTimeAsync(1);
      expect(m.draft).toHaveBeenCalledOnce();
      expect((await loadWaiting({ now })).items[0].answers).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });
  it('is planned and kept as a draft, which is not a yes', async () => {
    m.item = idea();
    m.groom.mockResolvedValue(brief());
    const reply = await ask('idea:digest', 'brief');
    expect(reply).toMatchObject({ status: 200, body: { item: { answers: [{ op: 'accept' }, { op: 'later' }, { op: 'no' }] } } });
    expect(m.draft).toHaveBeenCalledOnce();
    expect(m.update).not.toHaveBeenCalled();
  });
  it('is queued on the plan he read, behind whatever is already queued', async () => {
    m.item = idea({ grooming: brief() });
    m.open = [m.item, idea({ slug: 'other', grooming: brief({ acceptedAt: at }) }), idea({ slug: 'building', buildRef: 'delivery:1', grooming: brief({ acceptedAt: at }) })];
    expect(await ask('idea:digest', 'accept', { version: `2:${at}` })).toMatchObject({ status: 200, body: { message: expect.stringContaining('behind 1 other') } });
    expect(m.update).toHaveBeenCalledWith('digest', expect.objectContaining({ grooming: (m.item as BacklogItemData).grooming }));
  });
  it('is not queued on another plan, or on no plan', async () => {
    m.item = idea({ grooming: brief() });
    expect(await ask('idea:digest', 'accept', { version: '1:x' })).toMatchObject({ status: 409 });
    m.item = idea();
    expect(await ask('idea:digest', 'accept')).toMatchObject({ status: 409 });
    expect(m.update).not.toHaveBeenCalled();
  });
  it('goes down the list, or off it with a way back', async () => {
    m.item = idea({ title: 'Weekly paper digest' });
    m.open = [m.item, idea({ slug: 'twin', title: 'A digest of the weekly paper', priority: 3 }), idea({ slug: 'other', title: 'Tide tables' })];
    await ask('idea:digest', 'later');
    expect(m.priority.mock.calls).toEqual([['digest', 2], ['twin', 4]]);
    expect(await ask('idea:digest', 'no')).toMatchObject({ status: 200, body: { item: { answers: [{ op: 'undo' }] } } });
    expect(m.park).toHaveBeenLastCalledWith('digest', true, expect.any(String));
    m.item = idea({ status: 'abandoned' });
    expect(await ask('idea:digest', 'undo')).toMatchObject({ status: 200, body: { item: { id: 'idea:digest' } } });
    expect(m.park).toHaveBeenLastCalledWith('digest', false);
  });
  it('is not answered twice', async () => {
    m.item = idea({ buildRef: 'delivery:1' });
    expect(await ask('idea:digest', 'no')).toMatchObject({ status: 409 });
    expect(m.park).not.toHaveBeenCalled();
  });
});

describe('a workflow', () => {
  it('runs again only when it is on the list', async () => {
    m.start.mockResolvedValue({ runId: 'r' });
    expect(await ask('flow:wf-1', 'run')).toMatchObject({ status: 409 });
    expect(m.start).not.toHaveBeenCalled();
    m.day.mockResolvedValue({ ran: 1, failed: 1, running: 0, waiting: [], next: null, schedulesOn: 0, rows: [{ slug: 's', workflowId: 'wf-1', title: 'S', ran: 1, failed: 1, running: false, lastAt: at, lastStatus: 'failed', error: null }] });
    expect(await ask('flow:wf-1', 'run')).toMatchObject({ status: 200 });
    expect(m.start).toHaveBeenCalledWith({ workflowId: 'wf-1', trigger: 'manual', label: 'phone' });
  });
  it('has every note on it answered at once, and no other', async () => {
    const story = (id: string, workflowId: string, status = 'proposed') => ({ id, workflowId, status });
    m.doctor.mockResolvedValue({ stories: [story('a', 'wf-9'), story('b', 'wf-9'), story('c', 'wf-9', 'resolved'), story('d', 'wf-8')] });
    expect(await ask('fix:wf-9', 'leave')).toMatchObject({ status: 200 });
    expect(m.act.mock.calls).toEqual([['a', 'dismiss'], ['b', 'dismiss']]);
  });
});

it('knows nothing of an item it did not send', async () => {
  for (const id of ['gate:job:confirm:c', 'note:1', 'link:apple', 'x', 'idea:']) expect((await ask(id, 'yes')).status, id).toBe(404);
});

it('reads only what is held up for the front page', async () => {
  m.open = [idea()];
  expect(await loadWaiting({ now, held: true })).toEqual({ count: 0, items: [], moreIdeas: 0, missing: [] });
  // A workflow half-built until he answers is held up, so a front page hears about it.
  m.asking.mockResolvedValue([{ slug: 'jokes', title: 'Hourly jokes', question: 'Which room?', at }]);
  expect(await loadWaiting({ now, held: true })).toMatchObject({ count: 1, items: [{ id: 'flow-build:jokes', detail: 'Which room?' }] });
  expect(m.doctor).not.toHaveBeenCalled();
});

it('names what it could not read instead of saying there is nothing', async () => {
  m.doctor.mockRejectedValue(new Error('down'));
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await loadWaiting({ now })).toMatchObject({ count: 0, items: [], missing: ['the workflow doctor'] });
  quiet.mockRestore();
});

describe('what is asked of him', () => {
  const bill = { id: 'm1', what: 'Pay the water bill', due: '2026-12-29', days: 7, why: 'it has a date', score: 5, title: 'Your bill', from: 'Example Water', at, category: 'bill', url: 'https://mail.example/m1' };
  const form = { fileId: 'f1', name: 'School/trip form.pdf', docType: 'form', action: 'Return the form', due: '2026-12-24' };

  it('is on the one list with everything else, soonest first, and counted', async () => {
    m.mail = [bill];
    m.papers = { actions: [form], dates: [{ fileId: 'f1', name: form.name, label: 'Trip (all day)', date: '2027-01-20', days: 29 }, { fileId: 'f2', name: 'Letter.pdf', label: 'Hospital visit', date: '2027-01-25', days: 34 }] };
    m.site = [{ id: 'responses', text: '1 response is waiting to be published', href: '/admin/content/comments', tone: 'action' }];
    m.dates.mockResolvedValue({ coming: [{ id: 'cal:x', day: '2026-12-25', days: 3, what: 'Lunch', from: null, mailId: null, title: null, url: null, amount: null, category: 'calendar' }], changed: [] });
    await addToList({ text: 'Book the dentist', due: null }, now);
    const list = await loadNeeds({ now });
    expect(list.items.map((i) => [i.kind, i.title, i.detail])).toEqual([
      ['site', '1 response is waiting to be published', null],
      ['document', 'Return the form', 'By Thu 24 Dec · trip form.pdf'],
      ['email', 'Pay the water bill', 'By Tue 29 Dec · Example Water'],
      ['todo', 'Book the dentist', null],
    ]);
    expect(list.count).toBe(4);
    expect(list.coming.map((c) => [c.what, c.url, c.quiet])).toEqual([['Lunch', null, undefined], ['Trip', '/drive?file=f1', undefined], ['Hospital visit', '/drive?file=f2', true]]);
    // An email already asked about is not listed again under the dates.
    expect([...m.dates.mock.calls[0][1]]).toEqual(['m1']);
    // The front page of the phone counts the same emails.
    expect((await loadWaiting({ now, held: true })).count).toBe(4);
  });

  it('is ticked off where it lives, and can be put back', async () => {
    m.mail = [bill];
    m.papers = { actions: [form], dates: [] };
    expect(await ask('mail:m1', 'done')).toMatchObject({ status: 200, body: { item: { id: 'mail:m1', answers: [{ op: 'undo' }] } } });
    expect(m.mark).toHaveBeenLastCalledWith('m1', true);
    expect(await ask('mail:m1', 'undo')).toMatchObject({ body: { item: { answers: [{ op: 'done' }, { op: 'snooze' }, { op: 'ask' }] } } });
    expect(m.mark).toHaveBeenLastCalledWith('m1', false);
    expect((await ask('doc:f1', 'done')).status).toBe(200);
    expect(m.patch.mock.calls[0].slice(0, 3)).toEqual(['drive', 'PATCH', '/api/files/f1/analyse']);
    expect(JSON.parse(m.patch.mock.calls[0][3].body.toString())).toEqual({ done: true });
    m.patch.mockResolvedValue({ status: 500 });
    expect((await ask('doc:f1', 'done')).status).toBe(502);
    m.mark.mockResolvedValue(false);
    expect((await ask('mail:gone', 'done')).status).toBe(404);
  });

  it('can be put off, to a day he names or a sensible one, and comes back', async () => {
    m.mail = [bill];
    expect(await ask('mail:m1', 'snooze')).toMatchObject({ body: { item: { detail: 'Back on Mon 28 Dec', answers: [{ op: 'unsnooze' }] } } });
    expect(await loadWaiting({ now })).toMatchObject({ count: 0, items: [], putOff: [{ id: 'mail:m1' }] });
    expect((await loadWaiting({ now: new Date('2026-12-28T09:00:00Z') })).count).toBe(1);
    await ask('mail:m1', 'unsnooze');
    expect((await loadWaiting({ now })).count).toBe(1);
    expect((await ask('mail:m1', 'snooze', { text: '2026-12-22' })).status).toBe(400);
    expect((await ask('mail:m1', 'snooze', { text: '2026-02-31' })).status).toBe(400);
    expect((await ask('mail:other', 'snooze')).status).toBe(409);
    // jkai is holding a turn open for this one.
    expect((await ask('gate:job:confirm:c', 'snooze')).status).toBe(400);
  });

  it('keeps his own to-dos: added once, done, undone and deleted', async () => {
    const id = async () => (await loadWaiting({ now })).items[0].id;
    await addToList({ text: ' Book  the dentist ', due: null }, now);
    expect(await addToList({ text: 'book the dentist', due: '2027-01-04' }, now)).toMatchObject({ body: { message: 'It was on the list already.', item: { due: '2027-01-04' } } });
    const one = await id();
    await ask(one, 'done');
    expect((await loadWaiting({ now })).items).toEqual([]);
    await ask(one, 'undo');
    expect(await id()).toBe(one);
    expect((await ask(one, 'delete')).status).toBe(200);
    expect((await ask(one, 'undo')).status).toBe(404);
    expect((await addToList({ text: '  ', due: null }, now)).status).toBe(400);
  });
});

describe('an ambition’s question', () => {
  const piano = { ambitionId: 'a1', words: 'Play a whole piece on the piano without stopping', ask: { id: 'q1', text: 'Which piece?', state: 'him', at }, by: null };

  it('is on the list, quiet, with one answer that takes words and Not now', async () => {
    m.ambitions = [piano];
    const [item] = (await loadWaiting({ now })).items;
    expect(item).toMatchObject({ id: 'amb:a1:q1', kind: 'ambition', part: 'later', title: 'Which piece?', detail: piano.words, quiet: true });
    expect(item.answers.map((a) => [a.op, !!a.text])).toEqual([['answer', true], ['snooze', false]]);
  });

  it('is due only when the answer holds up something with a date', async () => {
    m.ambitions = [{ ...piano, by: '2027-03-01' }];
    expect((await loadWaiting({ now })).items[0]).toMatchObject({ part: 'due', due: '2027-03-01' });
  });

  it('is answered through the store, and its refusal is passed on', async () => {
    m.answerAsk.mockResolvedValueOnce({});
    expect((await ask('amb:a1:q1', 'answer', { text: 'The slow one' })).status).toBe(200);
    expect(m.answerAsk).toHaveBeenCalledWith('a1', 'q1', 'The slow one');
    const { AmbitionError } = await import('$lib/brain/ambitions');
    m.answerAsk.mockRejectedValueOnce(new AmbitionError('That one has been answered.', 409));
    expect(await ask('amb:a1:q1', 'answer', { text: 'Again' })).toMatchObject({ status: 409, body: { error: 'That one has been answered.' } });
  });
});
