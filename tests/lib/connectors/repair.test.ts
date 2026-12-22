// A connection put right with a typed key: tried first, kept only if the
// service takes it, and never repeated by anything on the way.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectorMark } from '$lib/connectors/watch-core';

const h = vi.hoisted(() => ({
  marks: new Map<string, unknown>(),
  cleared: [] as string[],
  clearFails: false,
  stored: null as null | Record<string, unknown>,
  updateCredential: vi.fn(),
  icloudCalendars: vi.fn(),
  setSetting: vi.fn(),
  haRow: { url: 'https://ha.example.ts.net' } as { url: string } | undefined,
  haSet: vi.fn(),
  setConfig: vi.fn(),
  emit: vi.fn(),
}));
vi.mock('$lib/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (h.haRow ? [h.haRow] : []) }) }) }),
    update: () => ({ set: (v: unknown) => ({ where: async () => void h.haSet(v) }) }),
  },
}));
vi.mock('$lib/connectors/watch-store', () => ({
  readMarks: async () => h.marks,
  clearMarks: async (keys: string[]) => {
    if (h.clearFails) throw new Error('down');
    h.cleared.push(...keys);
  },
}));
vi.mock('$lib/integrations/credentials', () => ({ getCredential: async () => h.stored, updateCredential: h.updateCredential }));
vi.mock('$lib/integrations/apple-caldav', () => ({ icloudCalendars: h.icloudCalendars }));
vi.mock('$lib/server/models/settings', () => ({ setSetting: h.setSetting, getSetting: async () => null }));
vi.mock('$lib/events/platform-bus', () => ({ emit: h.emit }));
vi.mock('$lib/integrations/homeassistant/service', async (original) => ({
  ...(await original<typeof import('$lib/integrations/homeassistant/service')>()),
  getHomeAssistantService: () => ({ setConfig: h.setConfig }),
}));

const { repairConnection } = await import('$lib/connectors/repair.server');

const PLANTED = 'PLANTED-3f9a1c77b2de';
const APPLE = 'integration:apple-calendar:0b6b7a0e-3d5f-4a8f-9a5a-0f1f2f3f4f5f';
const mark = (key: string, detail: string, over: Partial<ConnectorMark> = {}): ConnectorMark => ({
  key, label: 'Thing', group: 'G', auth: true, detail, fixHint: null, fixUrl: null,
  brokenSince: '2026-12-01T00:00:00Z', strikes: 3, lastNotifiedAt: null, checkedAt: '2026-12-01T00:00:00Z', ...over,
});
const broken = (m: ConnectorMark) => h.marks.set(m.key, m);

let said: string[];
let fetched: Array<{ url: string; headers: Record<string, string> }>;
const answers = (status: number, body: unknown = {}) =>
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    fetched.push({ url: String(url), headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  });

beforeEach(() => {
  h.marks.clear();
  h.cleared.length = 0;
  h.clearFails = false;
  h.stored = { id: 'cred', kind: 'basic', integrationType: 'apple-calendar', payload: { username: 'somebody@example.com', password: 'old-one' } };
  h.haRow = { url: 'https://ha.example.ts.net' };
  for (const fn of [h.updateCredential, h.icloudCalendars, h.setSetting, h.haSet, h.setConfig, h.emit]) fn.mockReset();
  h.icloudCalendars.mockResolvedValue([{}, {}]);
  said = [];
  fetched = [];
  for (const level of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation((...a) => void said.push(a.map(String).join(' ')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const nothingSaved = () => {
  for (const fn of [h.updateCredential, h.setSetting, h.haSet, h.setConfig]) expect(fn).not.toHaveBeenCalled();
  expect(h.cleared).toEqual([]);
  expect(h.emit).not.toHaveBeenCalled();
};

describe('Apple Calendar', () => {
  beforeEach(() => void broken(mark(APPLE, 'Invalid credentials: PROPFIND https://caldav.icloud.com returned 401 Unauthorized')));

  it('signs in to Apple with the new password, then keeps it, marks it good and stops asking', async () => {
    h.icloudCalendars.mockImplementation(async () => {
      expect(h.updateCredential).not.toHaveBeenCalled(); // tried before it is saved
      return [{}, {}, {}];
    });
    const res = await repairConnection({ connection: APPLE, fields: { password: PLANTED } });
    expect(res).toEqual({ ok: true, text: 'Apple accepted it. Your 3 calendars are back.' });
    expect(h.icloudCalendars).toHaveBeenCalledWith({ username: 'somebody@example.com', password: PLANTED });
    expect(h.updateCredential).toHaveBeenCalledWith(APPLE.split(':')[2], {
      payload: { username: 'somebody@example.com', password: PLANTED }, lastTestedAt: expect.any(Date), lastTestStatus: 'ok', lastTestError: null,
    });
    expect(h.cleared).toEqual([APPLE]);
    expect(h.emit).toHaveBeenCalledWith('connector.recovered', expect.objectContaining({ key: APPLE }), { source: 'connector-repair' });
    expect(JSON.stringify(h.emit.mock.calls)).not.toContain('PLANTED');
  });

  it('changes nothing when Apple turns it down, and says what to check', async () => {
    h.icloudCalendars.mockRejectedValue(new Error(`Invalid credentials: PROPFIND returned 401 Unauthorized for ${PLANTED}`));
    const res = await repairConnection({ connection: APPLE, fields: { password: PLANTED } });
    expect(res).toEqual({ ok: false, status: 422, error: 'Apple did not accept that, so nothing was changed. Check it is an app-specific password for the same Apple ID, and not your normal one.' });
    nothingSaved();
  });

  it('does not call an unknown Apple ID a wrong password, or Apple being down either of them', async () => {
    h.icloudCalendars.mockRejectedValue(new Error('cannot find principalUrl'));
    expect(await repairConnection({ connection: APPLE, fields: { password: PLANTED, username: 'nobody@example.com' } })).toMatchObject({ status: 422, error: expect.stringContaining('Check the Apple ID and the password') });
    h.icloudCalendars.mockRejectedValue(new TypeError('fetch failed'));
    expect(await repairConnection({ connection: APPLE, fields: { password: PLANTED } })).toMatchObject({ status: 502, error: expect.stringContaining('Apple did not answer') });
    nothingSaved();
  });

  it('gives up on an Apple that never answers', async () => {
    vi.useFakeTimers();
    h.icloudCalendars.mockReturnValue(new Promise(() => {}));
    const res = repairConnection({ connection: APPLE, fields: { password: PLANTED } });
    await vi.advanceTimersByTimeAsync(16_000);
    vi.useRealTimers();
    expect(await res).toMatchObject({ ok: false, status: 502 });
    nothingSaved();
  });

  it('needs the password, and a calendar that is still connected', async () => {
    expect(await repairConnection({ connection: APPLE, fields: { username: 'x@example.com' } })).toEqual({ ok: false, status: 400, error: 'Fill in App-specific password.' });
    h.stored = null;
    expect(await repairConnection({ connection: APPLE, fields: { password: PLANTED } })).toMatchObject({ status: 404 });
    nothingSaved();
  });

  it('is saved even when the reminder could not be taken down', async () => {
    h.clearFails = true;
    expect(await repairConnection({ connection: APPLE, fields: { password: PLANTED } })).toMatchObject({ ok: true });
    expect(said).toEqual([`[connectors] ${APPLE} was repaired but is still listed (Error)`]);
  });
});

describe('OpenRouter', () => {
  beforeEach(() => void broken(mark('openrouter', 'credits endpoint returned 401 Unauthorized')));

  it('is asked with the new key, and the key goes where every process reads it', async () => {
    answers(200, { data: { total_credits: 50, total_usage: 37.5 } });
    expect(await repairConnection({ connection: 'openrouter', fields: { key: ` ${PLANTED} ` } })).toEqual({ ok: true, text: 'OpenRouter accepted it. There is $12.50 of credit behind it.' });
    expect(fetched).toEqual([{ url: 'https://openrouter.ai/api/v1/credits', headers: expect.objectContaining({ authorization: `Bearer ${PLANTED}` }) }]);
    expect(h.setSetting).toHaveBeenCalledWith('openrouter.api_key', { value: PLANTED });
    expect(h.cleared).toEqual(['openrouter']);
  });

  it('keeps a good key on an empty account and does not call that fixed', async () => {
    answers(200, { data: { total_credits: 10, total_usage: 9.6 } });
    expect(await repairConnection({ connection: 'openrouter', fields: { key: PLANTED } })).toMatchObject({ ok: true, text: expect.stringContaining('only $0.40 left') });
    expect(h.setSetting).toHaveBeenCalled();
    expect(h.cleared).toEqual([]);
    expect(h.emit).not.toHaveBeenCalled();
  });

  it('changes nothing when it is turned down, unanswered or not even a key', async () => {
    answers(401, { error: { message: `User not found for ${PLANTED}` } });
    expect(await repairConnection({ connection: 'openrouter', fields: { key: PLANTED } })).toMatchObject({ status: 422 });
    answers(500, 'oops');
    expect(await repairConnection({ connection: 'openrouter', fields: { key: PLANTED } })).toMatchObject({ status: 502 });
    vi.stubGlobal('fetch', async () => { throw Object.assign(new TypeError('fetch failed'), { cause: new Error('ECONNRESET') }); });
    expect(await repairConnection({ connection: 'openrouter', fields: { key: PLANTED } })).toMatchObject({ status: 502 });
    vi.unstubAllGlobals();
    // The real `fetch`, which refuses the header before it goes anywhere and quotes it in the error.
    expect(await repairConnection({ connection: 'openrouter', fields: { key: `${PLANTED}\nX: ${PLANTED}` } })).toMatchObject({ status: 422 });
    nothingSaved();
  });
});

describe('ElevenLabs', () => {
  beforeEach(() => void broken(mark('elevenlabs', 'ElevenLabs answered 401')));

  it('takes a good key, and one allowed to speak but not to read the account', async () => {
    for (const [status, body] of [[200, { character_limit: 100 }], [401, { detail: { status: 'missing_permissions' } }]] as const) {
      h.setSetting.mockReset();
      answers(status, body);
      expect(await repairConnection({ connection: 'elevenlabs', fields: { key: PLANTED } })).toMatchObject({ ok: true });
      expect(h.setSetting).toHaveBeenCalledWith('elevenlabs.api_key', { value: PLANTED });
    }
    expect(fetched[0].headers['xi-api-key']).toBe(PLANTED);
  });

  it('refuses a bad one', async () => {
    answers(401, { detail: { status: 'invalid_api_key' } });
    expect(await repairConnection({ connection: 'elevenlabs', fields: { key: PLANTED } })).toMatchObject({ ok: false, status: 422 });
    nothingSaved();
  });
});

describe('Home Assistant', () => {
  beforeEach(() => void broken(mark('home-assistant', 'https://ha.example.ts.net returned 401 Unauthorized')));

  it('is asked at the address the site has, then the new token is stored and used at once', async () => {
    answers(200, { message: 'API running.' });
    expect(await repairConnection({ connection: 'home-assistant', fields: { token: PLANTED } })).toEqual({ ok: true, text: 'Home Assistant accepted it.' });
    expect(fetched).toEqual([{ url: 'https://ha.example.ts.net/api/', headers: expect.objectContaining({ authorization: `Bearer ${PLANTED}` }) }]);
    expect(h.haSet).toHaveBeenCalledWith({ token: PLANTED, updatedAt: expect.any(Date) });
    expect(h.setConfig).toHaveBeenCalledWith('https://ha.example.ts.net', PLANTED);
  });

  it('changes nothing when the token is refused or nobody is home', async () => {
    answers(401);
    expect(await repairConnection({ connection: 'home-assistant', fields: { token: PLANTED } })).toMatchObject({ status: 422 });
    answers(502);
    expect(await repairConnection({ connection: 'home-assistant', fields: { token: PLANTED } })).toMatchObject({ status: 502 });
    nothingSaved();
  });
});

describe('what may be repaired here', () => {
  it('only what the watcher has down as broken, and only what a key repairs', async () => {
    broken(mark('gmail:1', 'invalid_grant'));
    broken(mark('home-assistant', 'returned 401', { auth: false, strikes: 1 })); // seen once: not confirmed yet
    for (const connection of ['openrouter', 'gmail:1', 'home-assistant', 'nothing', '__proto__']) {
      expect(await repairConnection({ connection, fields: { key: PLANTED, token: PLANTED } })).toMatchObject({ ok: false, status: 409 });
    }
    nothingSaved();
  });

  it('refuses a box the form does not have', async () => {
    broken(mark('home-assistant', 'returned 401 Unauthorized'));
    expect(await repairConnection({ connection: 'home-assistant', fields: { token: PLANTED, url: 'https://elsewhere.example' } })).toMatchObject({ status: 400 });
    nothingSaved();
  });

  it('a database that fails is a fixed sentence and one word in the log', async () => {
    broken(mark('openrouter', '401'));
    answers(200, { data: { total_credits: 50, total_usage: 1 } });
    h.setSetting.mockRejectedValue(Object.assign(new Error(`Failed query: insert … params: ${PLANTED}`), { cause: { code: '57P01' } }));
    expect(await repairConnection({ connection: 'openrouter', fields: { key: PLANTED } })).toEqual({ ok: false, status: 500, error: 'It could not be saved just now. Try again in a minute.' });
    expect(said).toEqual(['[connectors] a repair failed (Error 57P01)']);
  });
});

afterEach(() => {
  // Every case above typed the same planted key. None of them logged it.
  expect(said.join('\n')).not.toContain('PLANTED');
});
