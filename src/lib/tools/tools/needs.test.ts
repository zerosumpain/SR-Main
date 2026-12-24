import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assemble, emailItem, todoItem, type NeedsList } from '$lib/today/waiting';

const h = vi.hoisted(() => ({ list: null as unknown, add: vi.fn(), answer: vi.fn() }));
vi.mock('$lib/today/waiting.server', () => ({ loadNeeds: async () => h.list, addToList: h.add, answerWaiting: h.answer }));

const { needsAnswer } = await import('./needs');
const { tools } = await import('../registry-internal');
const { MEMBER_SAFE_TOOLS, principalRefusal, tierOf } = await import('../invoke-contract');
const { MEMBER_FORBIDDEN_TOOLSETS } = await import('$lib/jkai/member-chat/policy');
const { WHATSAPP_READ_TOOLS } = await import('$lib/integrations/whatsapp/tool-whitelist');

const now = new Date('2026-12-24T12:00:00Z');
const todo = (id: string, text: string, due: string | null = null) => todoItem({ id, text, due, at: '2026-12-20T09:00:00Z', doneAt: null }, now);
const mail = (p: object = {}) =>
  emailItem({ id: 'm', what: 'Pay the bill', due: '2026-12-24', days: 0, why: 'it has a date', score: 5, title: 'Bill', from: 'Example Water', at: '2026-12-20T09:00:00Z', category: 'bill', url: 'https://mail.example/m', ...p }, now);

describe("jkai's tools for it", () => {
  const tool = (name: string) => tools.find((t) => t.name === name)!;
  const run = (name: string, args: Record<string, unknown> = {}, principalId?: string) => tool(name).handler(args, { emit: () => {}, ...(principalId ? { principalId } : {}) });
  const list: NeedsList = {
    ...assemble([mail(), todo('t', 'Book the dentist')], { moreIdeas: 0, missing: ['your documents'] }),
    coming: [{ id: 'c', day: '2027-01-02', days: 9, what: 'Insurance renews', from: 'Example Cover', mailId: 'x', title: 'Renewal', url: null, amount: { minor: 12050, currency: 'GBP' }, category: 'renewal' }],
    changed: [],
  };
  beforeEach(() => {
    vi.clearAllMocks();
    h.list = list;
    h.add.mockResolvedValue({ status: 200, body: { ok: true, message: 'On the list.', item: null } });
    h.answer.mockResolvedValue({ status: 200, body: { ok: true, message: 'Ticked off.', item: null } });
  });

  it('are his alone, off WhatsApp, and only change things when he is there', async () => {
    for (const [name, effect] of [['needs_me', 'read'], ['needs_me_update', 'mutate']]) {
      expect(tierOf(tool(name)), name).toEqual({ effect, confirm: 'never', lane: 'standard' });
      expect(MEMBER_SAFE_TOOLS.includes(name)).toBe(false);
      expect((WHATSAPP_READ_TOOLS as readonly string[]).includes(name)).toBe(false);
      expect((MEMBER_FORBIDDEN_TOOLSETS as readonly string[]).includes(tool(name).toolset)).toBe(true);
      expect(await run(name, { op: 'add', text: 'x' }, 'u_member')).toMatchObject({ success: false, error: expect.stringMatching(/owner/) });
    }
    expect(principalRefusal({ principalId: 'owner', via: 'heartbeat', attended: false }, { name: 'needs_me_update', tier: tierOf(tool('needs_me_update')) })).toBeTruthy();
    expect(h.add).not.toHaveBeenCalled();
  });
  it('reads the whole list, the dates with it, and says what it could not read', async () => {
    const { data } = (await run('needs_me')) as { data: ReturnType<typeof needsAnswer> };
    expect(data).toMatchObject({ needsHim: 2, items: [{ id: 'mail:m', due: '2026-12-24' }, { id: 'todo:t' }], comingUp: [{ what: 'Insurance renews', amount: '120.50 GBP' }], couldNotRead: ['your documents'], page: '/drive?tab=attention' });
  });
  it('counts for the model, which miscounts a long list', () => {
    expect(needsAnswer(list, { limit: 40 }).inShort).toBe('2 things need him: 1 to-do of his own, 1 email. Soonest due: Pay the bill (2026-12-24).');
    expect(needsAnswer({ ...list, items: [] }, { limit: 40 }).inShort).toBe('Nothing needs him.');
  });
  it('narrows by sort and by words', () => {
    expect(needsAnswer(list, { kind: 'todos', limit: 40 })).toMatchObject({ items: [{ id: 'todo:t' }], comingUp: [] });
    expect(needsAnswer(list, { query: 'example water', limit: 40 })).toMatchObject({ items: [{ id: 'mail:m' }], comingUp: [] });
    expect(needsAnswer(list, { limit: 1 })).toMatchObject({ more: 1 });
  });
  it('never makes a full list look empty', async () => {
    // As a model that fills in every setting asked for it, on 24 December.
    const { data } = (await run('needs_me', { kind: 'questions', query: '', limit: 40 })) as { data: ReturnType<typeof needsAnswer> };
    expect(data).toMatchObject({ needsHim: 2, nothingUnder: 'questions', items: [{ id: 'mail:m' }, { id: 'todo:t' }], comingUp: [{ what: 'Insurance renews' }] });
    expect((await run('needs_me', { kind: 'everything', query: '', limit: 40 })) as object).toMatchObject({ data: { items: [{ id: 'mail:m' }, { id: 'todo:t' }] } });
    expect(needsAnswer(list, { query: 'zebra', limit: 40 })).toMatchObject({ items: [], nothingMentions: 'zebra' });
  });
  it('adds, ticks off and puts off, and runs nothing', async () => {
    await run('needs_me_update', { op: 'add', text: 'Ring Sam', due: '2027-01-04' });
    expect(h.add).toHaveBeenCalledWith({ text: 'Ring Sam', due: '2027-01-04' });
    await run('needs_me_update', { op: 'snooze', id: 'mail:m', due: '2027-01-04' });
    expect(h.answer).toHaveBeenLastCalledWith({ id: 'mail:m', op: 'snooze', text: '2027-01-04', version: null });
    for (const args of [{ op: 'accept', id: 'idea:x' }, { op: 'run', id: 'flow:x' }, { op: 'done' }, { op: 'add' }, { op: 'add', text: 'x', due: 'Friday' }]) expect((await run('needs_me_update', args)).success, JSON.stringify(args)).toBe(false);
    expect(h.answer).toHaveBeenCalledTimes(1);
  });
});
