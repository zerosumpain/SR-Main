import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real gate (`withNativeAccess('games', …)`) in front of the route, and the
// real rules behind it: one day for everybody, kept without a name or an email.

const OWNER = 'owner@example.test';
const ANN = 'ann@example.test';

const h = vi.hoisted(() => ({
  identity: null as null | { id: string; ownerEmail: string; label: string | null; expiresAt: Date },
  members: new Map<string, { principalId: string; grants: Set<string> }>(),
  stored: null as unknown,
  pushes: [] as string[][],
}));

vi.mock('$env/dynamic/private', () => ({ env: { AUTH_ALLOWED_EMAILS: OWNER } }));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/server/native-auth', () => ({ identifyDevice: async () => h.identity, touchDevice: async () => {} }));
vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e: string | null | undefined) => (e ?? '').trim().toLowerCase() === OWNER }));
vi.mock('$lib/server/grants', () => ({ loadMember: async (e: string) => h.members.get(e) ?? null }));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (key: string) => (key === 'games.daily' ? h.stored : null),
  setSetting: async (_key: string, value: unknown) => {
    h.stored = JSON.parse(JSON.stringify(value));
  },
}));
vi.mock('$lib/jkai/chat/job-store', () => ({ getJob: () => null }));
vi.mock('$lib/server/push-devices', () => ({
  pushToEmails: async (emails: string[]) => {
    h.pushes.push(emails);
    return { reached: new Set(emails), sent: emails.length, failed: 0, muted: 0 };
  },
}));
vi.mock('$lib/games/players.server', () => {
  const person = (email: string) => ({ id: `p_${email.split('@')[0]}`, email, name: email.split('@')[0] });
  return { playerFor: async (e: string) => person(e), playerId: (e: string) => person(e).id, gamePlayers: async () => [person(OWNER), person(ANN)] };
});

const { GET, POST } = await import('./+server');

function call(method: 'GET' | 'POST', body?: unknown) {
  const url = new URL('https://site.test/api/native/games/daily');
  const request = new Request(url, {
    method,
    headers: { authorization: `Bearer ${'x'.repeat(43)}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const handler = (method === 'GET' ? GET : POST) as unknown as (e: unknown) => Promise<Response>;
  return handler({ request, url, locals: { auth: async () => null } });
}

const as = (email: string) => {
  h.identity = { id: `dev-${email}`, ownerEmail: email, label: 'iPhone', expiresAt: new Date('2099-01-01T00:00:00Z') };
};
type Book = { days: { date: string; word: string; plays: Record<string, { guesses: string[] }> }[] };

beforeEach(() => {
  h.identity = null;
  h.members.clear();
  h.members.set(ANN, { principalId: 'u_ann', grants: new Set(['games:self']) });
  h.stored = null;
  h.pushes = [];
});

describe('/api/native/games/daily', () => {
  it('401s an unpaired phone and 403s somebody without games', async () => {
    expect((await call('GET')).status).toBe(401);
    h.members.set(ANN, { principalId: 'u_ann', grants: new Set() });
    as(ANN);
    expect((await call('GET')).status).toBe(403);
  });

  it('deals one day for everybody and files each play under its own player', async () => {
    as(ANN);
    const first = await (await call('GET')).json();
    const { word } = (h.stored as Book).days[0];
    expect(JSON.stringify(first)).not.toContain(word);
    as(OWNER);
    expect((await (await call('GET')).json()).question.text).toBe(first.question.text);
    const done = await (await call('POST', { date: first.date, action: 'guess', word })).json();
    expect(done.word).toMatchObject({ done: true, solved: true, answer: word });
    expect(Object.keys((h.stored as Book).days[0].plays)).toEqual(['p_owner']);
    expect(JSON.stringify(h.stored)).not.toContain('@');
    expect(h.pushes).toEqual([]); // nobody plays this yet: nobody is bothered
  });

  it('refuses a bad guess, a bad action and an old day, and keeps nothing of them', async () => {
    as(ANN);
    const { date } = await (await call('GET')).json();
    const before = JSON.stringify(h.stored);
    const bad = await call('POST', { date, action: 'guess', word: 'zzzzz' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'Not in the word list.' });
    expect((await call('POST', { date, action: 'peek' })).status).toBe(400);
    expect((await call('POST', { date: '2020-01-01', action: 'guess', word: 'house' })).status).toBe(409);
    expect(JSON.stringify(h.stored)).toBe(before);
  });
});
