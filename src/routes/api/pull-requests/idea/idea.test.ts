import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ owner: vi.fn(), acceptIdea: vi.fn(), addNote: vi.fn(), waiting: vi.fn(), solve: vi.fn(), feedback: vi.fn(), reason: vi.fn() }));
vi.mock('$lib/server/owner-action', () => ({ requireOwnerAction: m.owner }));
vi.mock('$lib/site-review/queue.server', () => ({ acceptIdea: m.acceptIdea }));
vi.mock('$lib/site-review/backlog-ports.server', () => ({ backlogPorts: 'ports' }));
vi.mock('$lib/selfimprove/backlog', () => ({ addBacklogNote: m.addNote }));
vi.mock('$lib/today/waiting.server', () => ({ answerWaiting: m.waiting }));
vi.mock('$lib/daydream/act/solution.server', () => ({ runSolution: m.solve }));
vi.mock('$lib/daydream/thought-store', () => ({ recordFeedback: m.feedback }));
vi.mock('$lib/daydream/reasons.server', () => ({ recordReason: m.reason }));

import { POST } from './+server';

const call = async (body: unknown) => {
  const r = (await POST({ request: new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }) } as never)) as Response;
  return { status: r.status, body: await r.json() };
};

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  m.owner.mockResolvedValue('owner@example.com');
  m.waiting.mockResolvedValue({ status: 200, body: { ok: true } });
});

describe('his answer to an idea', () => {
  it('is his alone', async () => {
    m.owner.mockRejectedValue({ status: 401 });
    await expect(call({ id: 'item:a', answer: 'yes' })).rejects.toMatchObject({ status: 401 });
    expect(m.acceptIdea).not.toHaveBeenCalled();
  });
  it('a yes puts it in line, or says why not', async () => {
    m.acceptIdea.mockResolvedValueOnce({ ok: true, repo: 'SR-Main', ahead: 0 }).mockResolvedValueOnce({ ok: false, reason: 'It is in the queue already.' });
    expect((await call({ id: 'item:a', answer: 'yes' })).body.message).toMatch(/In line for SR-Main/);
    expect(await call({ id: 'item:a', answer: 'yes' })).toEqual({ status: 409, body: { ok: false, error: 'It is in the queue already.' } });
  });
  it('a no keeps the reason he gave, and only once it is turned down', async () => {
    expect((await call({ id: 'item:a', answer: 'no', why: 'Too fiddly' })).status).toBe(200);
    expect(m.waiting).toHaveBeenCalledWith({ id: 'idea:a', op: 'no', text: '', version: null });
    expect(m.addNote).toHaveBeenCalledWith('a', 'Too fiddly', 'owner');
    m.waiting.mockResolvedValue({ status: 409, body: { error: 'Already answered.' } });
    expect((await call({ id: 'item:a', answer: 'no', why: 'Again' })).body.error).toBe('Already answered.');
    expect(m.addNote).toHaveBeenCalledTimes(1);
  });
  it('answers one from the daily review where the review will read it', async () => {
    m.solve.mockResolvedValue({ ok: true, message: 'In line.' });
    await call({ id: 'note:t1', answer: 'yes' });
    await call({ id: 'note:t1', answer: 'no', why: 'No use' });
    await call({ id: 'note:t1', answer: 'later' });
    expect(m.solve).toHaveBeenCalledWith('t1', 'ports');
    expect(m.feedback).toHaveBeenCalledWith('t1', 'not_useful', 'No use');
    expect(m.reason).toHaveBeenCalledWith('t1', 'not_now');
    expect(m.acceptIdea).not.toHaveBeenCalled();
  });
  it('takes a note for the builder, and nothing it does not understand', async () => {
    expect((await call({ id: 'item:a', note: 'Use the old one' })).status).toBe(200);
    expect(m.addNote).toHaveBeenCalledWith('a', 'Use the old one', 'owner');
    for (const bad of [{}, { id: 'a', answer: 'yes' }, { id: 'item:a', answer: 'maybe' }, { id: 'note:t', note: 'x' }, { id: 'item:a' }]) expect((await call(bad)).status).toBe(400);
  });
});
