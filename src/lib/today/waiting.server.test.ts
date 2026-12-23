import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryState } from '$lib/constants/development';
import type { BacklogItemData } from '$lib/selfimprove/types';

const m = vi.hoisted(() => ({
  build: null as unknown, item: null as unknown, open: [] as unknown[],
  develop: vi.fn(), groom: vi.fn(), draft: vi.fn(), update: vi.fn(), priority: vi.fn(), park: vi.fn(), doctor: vi.fn(), act: vi.fn(), day: vi.fn(), asking: vi.fn(), start: vi.fn(),
}));
vi.mock('$lib/db', () => {
  const chain: Record<string, unknown> = {};
  for (const k of ['from', 'innerJoin', 'where', 'orderBy']) chain[k] = () => chain;
  chain.limit = async () => (m.build ? [m.build] : []);
  return { db: { select: () => chain, execute: async () => ({ rows: [] }) } };
});
vi.mock('$lib/jkai/development-actions.server', () => ({ runDevelopmentAction: m.develop }));
vi.mock('$lib/site-review/backlog-ports.server', () => ({ backlogPorts: () => ({ groom: m.groom }) }));
vi.mock('$lib/selfimprove/backlog', () => ({
  MAX_ATTEMPTS: 4, getBacklogItem: async () => m.item, listBacklog: async () => m.open, saveBriefDraft: m.draft, updateBacklogItem: m.update, setPriority: m.priority, setParked: m.park,
}));
vi.mock('$lib/workflows-client/doctor-client', () => ({ doctorOverview: m.doctor, actOnDoctorFinding: m.act }));
vi.mock('$lib/workflows-client/day.server', () => ({ loadWorkflowDay: m.day, workflowsAsking: m.asking }));
vi.mock('$lib/workflows-client/start-run', () => ({ startRun: m.start }));
vi.mock('$lib/connectors/watch-store', () => ({ connectorAttention: async () => ({ items: [], checkedAt: null }) }));
vi.mock('$lib/daydream/summary.server', () => ({ loadDaydreamSummary: async () => ({ waiting: [] }) }));

import { newDelivery } from '$lib/jkai/development';
import { answerWaiting, loadWaiting, waitingSubject } from './waiting.server';

const now = new Date('2026-12-22T21:00:00Z');
const at = '2026-12-22T09:00:00Z';
const ask = (id: string, op: string, p: { text?: string; version?: string | null } = {}) => answerWaiting({ id, op, text: '', version: null, ...p }, now);

const build = (p: Partial<DeliveryState> = {}, brief: Partial<DeliveryState['brief']> = {}, revision = 7) => {
  const s = newDelivery('A thing', 'Platform', ['It works']);
  return { buildId: 'b1', title: 'A thing', prompt: 'a thing', status: 'paused', outcome: null, updatedAt: new Date(at), revision, state: { ...s, ...p, brief: { ...s.brief, revision: 3, routes: ['/a', '/b'], ...brief } } };
};
const idea = (p: Partial<BacklogItemData> = {}): BacklogItemData => ({ slug: 'digest', title: 'Weekly digest', detail: 'One email', kind: 'feature', status: 'open', priority: 1, attempts: 0, createdAt: at, updatedAt: at, ...p });
const brief = (p: object = {}) => ({
  outcome: 'A digest', acceptanceCriteria: [], nonGoals: [], assumptions: [], openQuestions: [], effort: 'small', risk: 'low', assistantSummary: 'One email a week.', groomedAt: at, revision: 2,
  lint: { revision: 2, at, lane: { lane: 'site', reason: '', source: 'grooming' }, findings: [], routesChecked: true }, ...p,
}) as unknown as NonNullable<BacklogItemData['grooming']>;

beforeEach(() => {
  vi.clearAllMocks();
  m.build = null; m.item = null; m.open = [];
  m.develop.mockImplementation(async () => new Response('{"ok":true}'));
  m.draft.mockImplementation(async (_slug: string, grooming: object) => ({ ...(m.item as object), grooming }));
  m.park.mockImplementation(async () => idea());
  m.act.mockResolvedValue({ status: 200, body: { ok: true } });
  m.doctor.mockResolvedValue({ stories: [] });
  m.day.mockResolvedValue({ ran: 0, failed: 0, running: 0, waiting: [], rows: [], next: null, schedulesOn: 0 });
  m.asking.mockResolvedValue([]);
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

describe('a build', () => {
  const actions = () => m.develop.mock.calls.map(([, b]) => (b as { action: string }).action);

  it('is built as it stands: the brief it read, every fault it was shown, then set going', async () => {
    m.build = build({ stage: 'brief' }, { outcome: 'It does a thing', lint: { revision: 3, at, lane: { lane: 'other-repo', repo: 'x/y', reason: 'r', source: 'grooming' }, findings: [], routesChecked: true } });
    expect(await ask('build:b1', 'build', { version: '7' })).toMatchObject({ status: 200, body: { ok: true, item: null } });
    expect(actions()).toEqual(['brief', 'autopilot']);
    const sent = m.develop.mock.calls[0][1];
    expect(sent).toMatchObject({ revision: 7, briefRevision: 3, outcome: 'It does a thing', routes: '/a\n/b', criteria: 'It works', override: { lane: true, lint: true } });
    expect(sent.override.acknowledged).toHaveLength(1);
  });
  it('is refused when it has changed since he read it, and nothing is sent', async () => {
    m.build = build({ stage: 'brief' });
    const reply = await ask('build:b1', 'build', { version: '6' });
    expect(reply).toMatchObject({ status: 409, body: { error: expect.stringMatching(/changed since you read it/), item: { version: '7' } } });
    expect(m.develop).not.toHaveBeenCalled();
  });
  it('takes an answer to a question, then carries on', async () => {
    m.build = build({ stage: 'needs_input', decisions: [{ id: 'd1', question: 'Blue or green?', answer: null }] }, { acceptedAt: at });
    m.develop.mockImplementationOnce(async () => {
      m.build = build({ stage: 'building', decisions: [{ id: 'd1', question: 'Blue or green?', answer: 'Blue' }] }, { acceptedAt: at }, 8);
      return new Response('{"ok":true}');
    });
    expect(await ask('build:b1', 'answer', { version: '7', text: 'Blue' })).toMatchObject({ status: 200 });
    expect(m.develop.mock.calls.map(([, b]) => b)).toEqual([
      { action: 'answer', decisionId: 'd1', answer: 'Blue', revision: 7 },
      { action: 'autopilot', enabled: true, revision: 8 },
    ]);
  });
  it('has the brief rewritten when the question was in the brief, and needs words to do it', async () => {
    m.build = build({ stage: 'brief' }, { questions: 'Which inbox?' });
    expect(await ask('build:b1', 'answer', { version: '7' })).toMatchObject({ status: 400 });
    expect(await ask('build:b1', 'answer', { version: '7', text: 'The first' })).toMatchObject({ status: 200 });
    expect(actions()).toEqual(['groom', 'autopilot']);
    expect(m.develop.mock.calls[0][1]).toMatchObject({ message: 'The first', questions: 'Which inbox?' });
  });
  it('passes on the workspace’s own refusal and does not set it going', async () => {
    m.build = build({ stage: 'brief' });
    m.develop.mockImplementationOnce(async () => new Response('{"error":"The brief has 1 problem to fix."}', { status: 400 }));
    expect(await ask('build:b1', 'build', { version: '7' })).toMatchObject({ status: 409, body: { error: 'The brief has 1 problem to fix.' } });
    expect(actions()).toEqual(['brief']);
  });
  it('takes only the answers it is offering, and none once it is under way', async () => {
    m.build = build({ stage: 'brief' });
    expect(await ask('build:b1', 'release', { version: '7' })).toMatchObject({ status: 400 });
    m.build = build({ stage: 'building' }, { acceptedAt: at }, 9);
    (m.build as { status: string }).status = 'running';
    expect(await ask('build:b1', 'carry', { version: '9' })).toMatchObject({ status: 409, body: { item: null } });
    m.build = null;
    expect(await ask('build:b1', 'carry')).toMatchObject({ status: 404 });
    expect(m.develop).not.toHaveBeenCalled();
  });
  it('is dropped even when the worker has forgotten it, and says so when it is not', async () => {
    m.build = build({ stage: 'brief' });
    m.develop.mockImplementation(async (_id: string, b: { action: string }) => {
      if (b.action === 'stop') return new Response('{"error":"no such build"}', { status: 400 });
      m.build = build({ stage: 'brief', autopilot: { enabled: false, rounds: 0, maxRounds: 6, startedAt: at, stopReason: 'Stopped by you.' } }, {}, 8);
      return new Response('{"ok":true}');
    });
    expect(await ask('build:b1', 'drop', { version: '7' })).toMatchObject({ status: 200, body: { item: null } });
    m.build = build({ stage: 'brief' });
    m.develop.mockImplementation(async () => new Response('{"error":"no"}', { status: 400 }));
    expect(await ask('build:b1', 'drop', { version: '7' })).toMatchObject({ status: 409 });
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
    expect(await ask('idea:digest', 'accept', { version: `2:${at}` })).toMatchObject({ status: 200, body: { message: 'Queued behind 1 other. One is built a night.' } });
    expect(m.update).toHaveBeenCalledWith('digest', expect.objectContaining({ grooming: (m.item as BacklogItemData).grooming }));
  });
  it('is not queued on another plan, on no plan, or on one the builder would refuse', async () => {
    m.item = idea({ grooming: brief() });
    expect(await ask('idea:digest', 'accept', { version: '1:x' })).toMatchObject({ status: 409 });
    m.item = idea();
    expect(await ask('idea:digest', 'accept')).toMatchObject({ status: 409 });
    m.item = idea({ grooming: brief({ lint: { revision: 2, at, lane: { lane: 'other-repo', repo: 'x/y', reason: 'It is the chat.', source: 'grooming' }, findings: [], routesChecked: true } }) });
    expect(await ask('idea:digest', 'accept', { version: `2:${at}` })).toMatchObject({ status: 409, body: { error: expect.stringContaining('x/y') } });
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
