import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ answer: vi.fn(), refusal: vi.fn(), load: vi.fn() }));
vi.mock('$lib/server/native-handler', () => ({
  withDevice: (handler: (event: unknown, identity: { id: string }) => unknown) => async (event: unknown) => {
    const out = await handler(event, { id: 'phone-1' });
    return out instanceof Response ? out : new Response(JSON.stringify(out));
  },
}));
vi.mock('$lib/server/presence', () => ({ presenceRefusal: m.refusal }));
vi.mock('$lib/today/waiting.server', () => ({
  loadWaiting: m.load,
  answerWaiting: m.answer,
  waitingSubject: (a: { id: string; op: string }) => `${a.id}/${a.op}`,
}));

import { GET } from './+server';
import { POST } from './answer/+server';

const send = (body: unknown) =>
  (POST as unknown as (e: unknown) => Promise<Response>)({ request: new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }) });

beforeEach(() => {
  vi.clearAllMocks();
  m.answer.mockResolvedValue({ status: 200, body: { ok: true, message: 'Done.', item: null } });
  m.refusal.mockResolvedValue(null);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('answering from the phone', () => {
  it.each([['build:b1', 'build'], ['build:b1', 'answer'], ['build:b1', 'carry'], ['build:b1', 'release'], ['idea:digest', 'accept']])('does nothing to %s on “%s” without Face ID', async (id, op) => {
    m.refusal.mockResolvedValue({ status: 403, reason: 'no-proof', error: 'That needs Face ID.' });
    const res = await send({ id, op, version: '7', text: 'Blue' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'That needs Face ID.', reason: 'no-proof' });
    expect(m.answer).not.toHaveBeenCalled();
  });

  it('checks the proof against this phone and this answer', async () => {
    const presence = { at: 1, sig: 'x' };
    expect((await send({ id: 'build:b1', op: 'build', version: '7', presence })).status).toBe(200);
    expect(m.refusal).toHaveBeenCalledWith({ id: 'phone-1' }, 'waiting', 'build:b1/build', presence);
    expect(m.answer).toHaveBeenCalledWith({ id: 'build:b1', op: 'build', text: '', version: '7' });
  });

  it('asks for no Face ID to say no, or to answer what spends nothing', async () => {
    for (const [id, op] of [['build:b1', 'drop'], ['idea:digest', 'brief'], ['idea:digest', 'no'], ['fix:wf', 'leave'], ['flow:wf', 'run']]) expect((await send({ id, op })).status).toBe(200);
    expect(m.refusal).not.toHaveBeenCalled();
  });

  it('refuses what is not an answer, and an essay', async () => {
    for (const bad of [null, {}, { id: 'build:b1' }, { id: 'nothing', op: 'yes' }, { id: 'build:b1\nx', op: 'drop' }, { id: 'build:b1', op: 'DROP TABLE' }, { id: 'idea:x', op: 'no', text: 'a'.repeat(5001) }]) {
      expect((await send(bad)).status).toBe(400);
    }
    expect(m.answer).not.toHaveBeenCalled();
  });
});

it('sends the best few ideas unless asked for more', async () => {
  const get = (query: string) => (GET as unknown as (e: unknown) => Promise<Response>)({ url: new URL(`http://x/${query}`) });
  m.load.mockResolvedValue({ count: 0, items: [], moreIdeas: 0, missing: [] });
  await get('');
  await get('?ideas=12');
  await get('?ideas=lots');
  await get('?held=1');
  expect(m.load.mock.calls).toEqual([[{}], [{ ideas: 12 }], [{}], [{ held: true }]]);
});
