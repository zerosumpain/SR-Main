import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageRecord } from '$lib/family/messages';

const OWNERS = ['owner@example.test'];

const h = vi.hoisted(() => ({
  role: 'owner' as 'owner' | 'member',
  viewer: null as null | { kind: 'member'; principalId: string; email: string; grants: Set<string> },
  rows: [] as MessageRecord[],
  sent: [] as Array<{ email: string; body: string }>,
  replied: [] as Array<{ to: string; email: string; body: string }>,
  limited: false,
  deleted: [] as string[],
  settings: new Map<string, unknown>(),
}));

vi.mock('$lib/server/native-handler', () => ({
  withNativeAccess:
    (_area: string, fn: (event: unknown, identity: unknown, role: string) => unknown) => async (event: unknown) => {
      const r = await fn(event, { ownerEmail: 'owner@example.test' }, h.role);
      return r instanceof Response ? r : Response.json(r);
    },
}));

vi.mock('$lib/server/access', () => ({
  isOwnerEmail: (e: string) => OWNERS.includes(e.trim().toLowerCase()),
  getOwnerEmails: () => OWNERS,
}));
vi.mock('$lib/family/roster.server', () => ({
  familyId: (e: string) => `f_${e.split('@')[0]}`,
  familyRoster: async () => [
    { id: 'f_kid', email: 'kid@example.test', name: 'Kid' },
    { id: 'f_owner', email: 'owner@example.test', name: 'John' },
  ],
}));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (k: string) => h.settings.get(k) ?? null,
  setSetting: async (k: string, v: unknown) => void h.settings.set(k, v),
  deleteSetting: async (k: string) => void h.settings.delete(k),
}));

function row(over: Partial<MessageRecord> = {}): MessageRecord {
  return {
    id: 'm1', fromEmail: 'kid@example.test', fromName: 'Kid', body: 'Dinner?', replyTo: null,
    recipientCount: 2, pushedCount: 2, createdAt: new Date('2026-10-05T17:00:00Z'), ...over,
  };
}

vi.mock('$lib/family/messages.server', () => ({
  recentMessages: async () => h.rows,
  senderSubjects: async () => (email: string) =>
    ({ 'kid@example.test': 'kid', 'owner@example.test': 'john' })[email] ?? null,
  getMessage: async (id: string) => h.rows.find((r) => r.id === id) ?? null,
  sendMessage: async (email: string, _parent: boolean, body: string) => {
    if (h.limited) return { kind: 'limited', retryAfterSeconds: 60 };
    h.sent.push({ email, body });
    return { kind: 'sent', message: row({ id: 'm-new', fromEmail: email, body }), pushed: 3, recipients: 2 };
  },
  deleteMessage: async (id: string, email: string) => {
    const m = h.rows.find((r) => r.id === id);
    if (!m) return 'gone';
    if (m.fromEmail !== email) return 'not-yours';
    h.deleted.push(id);
    return 'deleted';
  },
  replyToMessage: async (message: MessageRecord, email: string, _parent: boolean, body: string) => {
    h.replied.push({ to: message.id, email, body });
    return { reply: row({ id: 'r-new', fromEmail: email, body, replyTo: message.id }), pushed: 1 };
  },
}));

const list = await import('./+server');
const replies = await import('./[id]/replies/+server');
const one = await import('./[id]/+server');
const blocks = await import('./blocks/+server');

type Handler = (e: unknown) => Promise<Response>;
function call(handler: unknown, opts: { method?: string; body?: unknown; id?: string } = {}) {
  const request = new Request('https://strangeramblings.com/api/native/family/messages', {
    method: opts.method ?? 'GET',
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    headers: { 'content-type': 'application/json' },
  });
  const locals = { viewer: h.viewer ? Promise.resolve(h.viewer) : undefined };
  return (handler as Handler)({ request, locals, url: new URL(request.url), params: { id: opts.id ?? '' } });
}

function asMember(email: string, grants: string[]) {
  h.role = 'member';
  h.viewer = { kind: 'member', principalId: 'p', email, grants: new Set(grants) };
}

beforeEach(() => {
  h.role = 'owner';
  h.viewer = null;
  h.rows = [row(), row({ id: 'r1', fromEmail: 'owner@example.test', fromName: 'John', body: '👍', replyTo: 'm1' })];
  h.sent = [];
  h.replied = [];
  h.limited = false;
  h.deleted = [];
  h.settings.clear();
});

describe('family messages — who gets in', () => {
  it('refuses a member with no family grant, on every route', async () => {
    asMember('guest@example.test', ['games:self', 'chat:self']);
    expect((await call(list.GET)).status).toBe(403);
    expect((await call(list.POST, { method: 'POST', body: { body: 'hi' } })).status).toBe(403);
    expect((await call(replies.POST, { method: 'POST', body: { body: '👍' }, id: 'm1' })).status).toBe(403);
    expect(h.sent).toEqual([]);
    expect(h.replied).toEqual([]);
  });
});

describe('GET /api/native/family/messages', () => {
  it('lists messages with replies and the quick replies, without emails', async () => {
    asMember('kid@example.test', ['family:circle']);
    const body = await (await call(list.GET)).json();
    expect(body.me).toEqual({ id: 'f_kid' });
    expect(body.reactions).toContain('👍');
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0]).toMatchObject({ id: 'm1', fromId: 'f_kid', fromSubject: 'kid', mine: true });
    expect(body.messages[0].replies[0]).toMatchObject({ id: 'r1', fromName: 'John', fromSubject: 'john', mine: false, reaction: true });
    expect(JSON.stringify(body)).not.toContain('@');
  });
});

describe('POST /api/native/family/messages', () => {
  it('sends as the caller', async () => {
    asMember('kid@example.test', ['family:circle']);
    const res = await call(list.POST, { method: 'POST', body: { body: ' Home at 6 ' } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ message: { id: 'm-new', body: 'Home at 6', mine: true }, pushed: 3, recipients: 2 });
    expect(h.sent).toEqual([{ email: 'kid@example.test', body: 'Home at 6' }]);
  });

  it('is 400 for an empty message and 429 when limited', async () => {
    expect((await call(list.POST, { method: 'POST', body: { body: '  ' } })).status).toBe(400);
    h.limited = true;
    const res = await call(list.POST, { method: 'POST', body: { body: 'again' } });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
  });
});

describe('POST /api/native/family/messages/:id/replies', () => {
  it('replies with an emoji or text', async () => {
    asMember('kid@example.test', ['family:admin']);
    const res = await call(replies.POST, { method: 'POST', body: { body: '👍' }, id: 'm1' });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ reply: { id: 'r-new', body: '👍', reaction: true, fromSubject: 'kid' }, pushed: 1 });
    expect(h.replied).toEqual([{ to: 'm1', email: 'kid@example.test', body: '👍' }]);
  });

  it('is 404 for an unknown message or a reply, and 400 for nothing', async () => {
    expect((await call(replies.POST, { method: 'POST', body: { body: 'x' }, id: 'nope' })).status).toBe(404);
    expect((await call(replies.POST, { method: 'POST', body: { body: 'x' }, id: 'r1' })).status).toBe(404);
    expect((await call(replies.POST, { method: 'POST', body: {}, id: 'm1' })).status).toBe(400);
    expect(h.replied).toEqual([]);
  });
});

describe('DELETE /api/native/family/messages/:id', () => {
  it('lets the sender take back their message, or their reply', async () => {
    asMember('kid@example.test', ['family:circle']);
    const res = await call(one.DELETE, { method: 'DELETE', id: 'm1' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
    h.role = 'owner';
    h.viewer = null;
    expect((await call(one.DELETE, { method: 'DELETE', id: 'r1' })).status).toBe(200);
    expect(h.deleted).toEqual(['m1', 'r1']);
  });

  it('refuses anyone else’s, and says when it has gone', async () => {
    asMember('mum@example.test', ['family:admin']);
    const res = await call(one.DELETE, { method: 'DELETE', id: 'm1' });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('sent it');
    expect((await call(one.DELETE, { method: 'DELETE', id: 'nope' })).status).toBe(404);
    asMember('guest@example.test', ['games:self']);
    expect((await call(one.DELETE, { method: 'DELETE', id: 'm1' })).status).toBe(403);
    expect(h.deleted).toEqual([]);
  });
});

describe('family messages — a temporary block', () => {
  const put = (body: unknown) => call(blocks.PUT, { method: 'PUT', body });
  const feed = async () => (await call(list.GET)).json();

  it('takes their messages off the list, says until when, and gives them back', async () => {
    const answer = await put({ personId: 'f_kid', hours: 8 });
    expect(answer.status).toBe(200);
    const { blocked } = await answer.json();
    expect(blocked).toEqual([{ id: 'f_kid', name: 'Kid', until: expect.any(String) }]);
    expect(Date.parse(blocked[0].until) - Date.now()).toBeGreaterThan(7.9 * 3_600_000);
    expect(await feed()).toMatchObject({ messages: [], blocked });

    expect(await (await put({ personId: 'f_kid', hours: 0 })).json()).toEqual({ blocked: [] });
    expect(h.settings.size).toBe(0);
    expect((await feed()).messages.map((m: { id: string }) => m.id)).toEqual(['m1']);
  });

  it('always shows a Bat phone message', async () => {
    h.rows = [row({ body: '🦇 Bat phone — at school' }), row({ id: 'm2' })];
    await put({ personId: 'f_kid', hours: 1 });
    expect((await feed()).messages.map((m: { id: string }) => m.id)).toEqual(['m1']);
  });

  it('is only for the person who asked', async () => {
    await put({ personId: 'f_kid', hours: 1 });
    asMember('kid@example.test', ['family:circle']);
    expect(await feed()).toMatchObject({ blocked: [], messages: [{ id: 'm1' }] });
  });

  it('lets a child block a parent, by any of their addresses', async () => {
    asMember('kid@example.test', ['family:circle']);
    expect((await put({ personId: 'f_owner', hours: 24 })).status).toBe(200);
    expect((await feed()).messages[0].replies).toEqual([]);
  });

  it('refuses a stranger, a made-up length, themselves and nobody', async () => {
    expect((await put({ personId: 'f_owner', hours: 1 })).status).toBe(404);
    expect((await put({ personId: 'f_nobody', hours: 1 })).status).toBe(404);
    expect((await put({ personId: 'f_kid', hours: 9999 })).status).toBe(400);
    expect((await put(null)).status).toBe(400);
    asMember('guest@example.test', ['games:self']);
    expect((await put({ personId: 'f_kid', hours: 1 })).status).toBe(403);
  });
});
