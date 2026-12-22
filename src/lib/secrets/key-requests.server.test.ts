// Storing a key the owner typed into jkai's private form.
//
// Most of this file is one property, checked by looking for a planted value:
// what was typed goes to the registry and NOWHERE else. Not into the answer,
// not into the gate's row, not into a log line, whatever goes wrong.
//
// The SQL itself (which request is still open, whose it is, what counts as a
// key that was there before) runs against a real Postgres in
// `key-requests.integration.test.ts`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  /** The gate and turn the lookup finds, and whether a key of that name is older than the form. */
  row: null as Record<string, unknown> | null,
  older: false,
  /** What the answer's conditional UPDATE matched. */
  waiting: true,
  updates: [] as Array<Record<string, unknown>>,
  dbFails: null as null | 'select' | 'update',
  registry: { upsertSecret: vi.fn(), rotateSecretValue: vi.fn(), amendSecretValueFields: vi.fn(), updateSecretBinding: vi.fn(), getSecretMeta: vi.fn() },
}));

/** Just enough of drizzle: which table was read decides what comes back. */
vi.mock('$lib/db', async () => {
  const { jkaiGates } = await import('$lib/db/schema');
  const failing = () => Object.assign(new Error('Failed query: insert into "api_secrets" params: PLANTED-in-a-query'), { cause: { code: '57P01' } });
  return {
    db: {
      select: () => ({
        from: (table: unknown) => {
          if (h.dbFails === 'select') throw failing();
          const rows = table === jkaiGates ? (h.row ? [h.row] : []) : h.older ? [{ handle: 'x' }] : [];
          const end = { where: () => ({ limit: async () => rows }) };
          return { ...end, innerJoin: () => end };
        },
      }),
      update: () => ({
        set: (values: Record<string, unknown>) => ({
          where: () => ({
            returning: async () => {
              if (h.dbFails === 'update') throw failing();
              h.updates.push(values);
              return h.waiting ? [{ jobId: 'job-1' }] : [];
            },
          }),
        }),
      }),
    },
  };
});
vi.mock('./registry', async (original) => ({ ...(await original<typeof import('./registry')>()), ...h.registry }));

import { askForCreate, askForUpdate, existingSecret, planForCreate, planForUpdate, type SecretRequestEvent, type SecretUpdateEvent } from './credential-requests';
import { ALLOW_HOST_PREFIX, HOST_FIELD, keyRequest } from './key-form';
import { SecretError, type SecretMeta } from './registry';
import { failureKind, refuseRequestedKey, saveRequestedKey } from './key-requests.server';

const PLANTED = 'PLANTED-4c1e9b7ad2f0-key';
const which = { jobId: 'job-1', requestId: 'req-1' };

const meta = (over: Partial<SecretMeta> = {}): SecretMeta => ({
  handle: 'companies-house', label: 'Companies House', source: 'vault', injection: { kind: 'header', name: 'Authorization' },
  allowedHosts: ['api.example.com'], allowedPathPrefixes: [], allowedMethods: ['GET', 'HEAD'], available: true, useCount: 0, hint: PLANTED.slice(-4), ...over,
});
const gate = (payload: unknown, over: Record<string, unknown> = {}) => {
  h.row = {
    kind: 'secret_request', principalId: 'owner', payload: JSON.parse(JSON.stringify({ type: 'secret_request', ...(payload as object) })),
    openedAt: new Date('2026-12-22T12:00:00Z'), answeredAt: null, answer: null, turnPrincipalId: 'owner', turnStatus: 'gated', ...over,
  };
};
const asked = (args: Record<string, unknown>, over?: Record<string, unknown>) => {
  const ask = askForCreate(args);
  gate(keyRequest(planForCreate(ask, 'req-1')!.event as SecretRequestEvent, ask, 'job-1'), over);
};
const changing = (change: 'value' | 'binding', delta?: unknown, stored = meta()) => {
  h.registry.getSecretMeta.mockResolvedValue(stored);
  const ask = askForUpdate({ handle: stored.handle, change, reason: 'x', delta });
  gate(keyRequest(planForUpdate(ask, 'req-1', existingSecret(stored)).event as SecretUpdateEvent, ask, 'job-1'));
};
const CUSTOM = { provider: 'custom', reason: 'x', custom: { label: 'Some API', suggestedHandle: 'some-api', suggestedHost: 'api.example.com', fields: [{ key: 'api_key', label: 'API key' }] } };

let said: string[];
beforeEach(() => {
  Object.assign(h, { row: null, older: false, waiting: true, updates: [], dbFails: null });
  for (const fn of Object.values(h.registry)) fn.mockReset();
  h.registry.upsertSecret.mockImplementation(async (i: { handle: string }) => meta({ handle: i.handle }));
  for (const name of ['rotateSecretValue', 'amendSecretValueFields', 'updateSecretBinding'] as const) h.registry[name].mockImplementation(async (handle: string) => meta({ handle }));
  said = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, level).mockImplementation((...args) => void said.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : JSON.stringify(a))).join(' ')));
});
afterEach(() => vi.restoreAllMocks());

/** Everything that left this module other than into the registry. */
const everywhere = (answer: unknown) => JSON.stringify({ answer, updates: h.updates, said });

describe('a key jkai asked for', () => {
  it('is stored with the binding from the catalogue, and the turn is told only that it was', async () => {
    asked({ provider: 'truelayer', reason: 'to read your balance' });
    const answer = await saveRequestedKey({ ...which, fields: { client_id: 'app', client_secret: PLANTED, refresh_token: 'rt' } }, 'main:phone');

    expect(answer).toEqual({ ok: true, handle: 'truelayer-oauth', text: 'Saved. jkai is carrying on.' });
    const [main, companion] = h.registry.upsertSecret.mock.calls.map((c) => c[0]);
    expect(JSON.parse(main.value)).toEqual({ client_id: 'app', client_secret: PLANTED, refresh_token: 'rt' });
    expect(main).toMatchObject({ handle: 'truelayer-oauth', source: 'vault', injection: { kind: 'none' } });
    expect(companion).toMatchObject({ handle: 'truelayer', source: 'ref', refKey: 'truelayer' });
    expect(companion).not.toHaveProperty('value');
    // Core hands exactly this to the turn and to every open tab, and it knows an
    // answer it has not handed over by `consumed_at` being null.
    expect(h.updates).toEqual([
      { answeredAt: expect.anything(), answer: { type: 'secret_ack', requestId: 'req-1', stored: true, handle: 'truelayer-oauth' }, answeredBy: 'main:phone' },
    ]);
    expect(h.updates[0]).not.toHaveProperty('consumedAt');
    expect(everywhere(answer)).not.toContain(PLANTED);
    expect(everywhere(answer)).not.toContain('hint');
  });

  it('goes only to the address the owner left in the box', async () => {
    asked(CUSTOM);
    await saveRequestedKey({ ...which, fields: { api_key: PLANTED, [HOST_FIELD]: 'https://api.realvendor.com/v2' } }, 'main:web');
    expect(h.registry.upsertSecret.mock.calls[0][0]).toMatchObject({ handle: 'some-api', value: PLANTED, allowedHosts: ['api.realvendor.com'], allowedMethods: ['GET', 'HEAD'] });
  });

  it('REGRESSION: a key pasted into the address box is neither stored nor repeated', async () => {
    asked(CUSTOM);
    const answer = await saveRequestedKey({ ...which, fields: { api_key: 'k', [HOST_FIELD]: PLANTED } }, 'main:web');
    expect(answer).toMatchObject({ ok: false, status: 400 });
    expect(h.registry.upsertSecret).not.toHaveBeenCalled();
    expect(everywhere(answer).toLowerCase()).not.toContain(PLANTED.toLowerCase());
  });

  it('says so when the chat had finished while the key was being typed', async () => {
    h.waiting = false;
    asked(CUSTOM);
    const answer = await saveRequestedKey({ ...which, fields: { api_key: PLANTED, [HOST_FIELD]: 'api.example.com' } }, 'main:web');
    expect(answer).toMatchObject({ ok: true, text: expect.stringContaining('that chat had already finished') });
  });
});

describe('a change to a stored key', () => {
  it('replaces the value and nothing else', async () => {
    changing('value');
    expect(await saveRequestedKey({ ...which, fields: { value: PLANTED } }, 'main:web')).toMatchObject({ ok: true, handle: 'companies-house' });
    expect(h.registry.rotateSecretValue).toHaveBeenCalledWith('companies-house', PLANTED);
    expect(h.registry.upsertSecret).not.toHaveBeenCalled();
  });

  it('changes only the parts of a set that were filled in', async () => {
    changing('value', undefined, meta({ handle: 'truelayer-oauth', injection: { kind: 'none' } }));
    expect(await saveRequestedKey({ ...which, fields: { refresh_token: PLANTED, client_id: '' } }, 'main:web')).toMatchObject({ ok: true });
    expect(h.registry.amendSecretValueFields).toHaveBeenCalledWith('truelayer-oauth', { refresh_token: PLANTED });
    h.registry.amendSecretValueFields.mockClear();
    expect(await saveRequestedKey({ ...which, fields: {} }, 'main:web')).toEqual({ ok: false, status: 400, error: 'Fill in at least one box.' });
    expect(h.registry.amendSecretValueFields).not.toHaveBeenCalled();
  });

  it('lets a key reach a new address only when that address was typed', async () => {
    const box = `${ALLOW_HOST_PREFIX}api-v2.example.com`;
    changing('binding', { addHosts: ['api-v2.example.com'] });
    for (const typed of [{}, { [box]: 'api-v3.example.com' }]) {
      expect(await saveRequestedKey({ ...which, fields: typed }, 'main:web')).toMatchObject({ ok: false, status: 400 });
    }
    expect(h.registry.updateSecretBinding).not.toHaveBeenCalled();
    await saveRequestedKey({ ...which, fields: { [box]: ' API-v2.example.com ' } }, 'main:web');
    expect(h.registry.updateSecretBinding).toHaveBeenCalledWith('companies-house', { allowedHosts: ['api.example.com', 'api-v2.example.com'], allowedMethods: ['GET', 'HEAD'], allowedPathPrefixes: [] });
  });

  it('keeps the rest of a change when one address is left empty, but never leaves a key with none', async () => {
    changing('binding', { addHosts: ['api-v2.example.com'], addMethods: ['POST'] });
    await saveRequestedKey({ ...which, fields: {} }, 'main:web');
    expect(h.registry.updateSecretBinding).toHaveBeenLastCalledWith('companies-house', expect.objectContaining({ allowedHosts: ['api.example.com'], allowedMethods: ['GET', 'HEAD', 'POST'] }));
    h.registry.updateSecretBinding.mockClear();
    changing('binding', { addHosts: ['api-v2.example.com'], removeHosts: ['api.example.com'] });
    expect(await saveRequestedKey({ ...which, fields: {} }, 'main:web')).toMatchObject({ ok: false, status: 400 });
    expect(h.registry.updateSecretBinding).not.toHaveBeenCalled();
  });
});

describe('what it will not answer', () => {
  const typed = { ...which, fields: { api_key: PLANTED, [HOST_FIELD]: 'api.example.com' } };
  const nothingWritten = () => {
    expect(h.registry.upsertSecret).not.toHaveBeenCalled();
    expect(h.updates).toEqual([]);
  };

  it('a request that is not there, not a key request, or not the owner\'s own', async () => {
    expect(await saveRequestedKey(typed, 'main:phone')).toMatchObject({ ok: false, status: 404 });
    for (const over of [{ kind: 'confirm' }, { principalId: 'u_member' }, { turnPrincipalId: 'u_member' }]) {
      asked(CUSTOM, over);
      expect(await saveRequestedKey(typed, 'main:phone')).toMatchObject({ ok: false, status: 404 });
      expect(await refuseRequestedKey(which, 'main:phone')).toMatchObject({ ok: false, status: 404 });
    }
    nothingWritten();
  });

  it('one already answered, saying which way, or whose turn has ended', async () => {
    const at = new Date();
    asked(CUSTOM, { answeredAt: at, answer: { stored: true } });
    expect(await saveRequestedKey(typed, 'main:web')).toMatchObject({ status: 409, error: expect.stringContaining('already saved, so what you typed just now was not used') });
    asked(CUSTOM, { answeredAt: at, answer: { stored: false } });
    expect(await saveRequestedKey(typed, 'main:web')).toMatchObject({ status: 409, error: expect.stringContaining('already turned down') });
    for (const turnStatus of ['done', 'error', 'cancelled', 'interrupted']) {
      asked(CUSTOM, { turnStatus });
      expect(await saveRequestedKey(typed, 'main:web')).toMatchObject({ status: 409, error: expect.stringContaining('has closed') });
    }
    nothingWritten();
  });

  it('one whose row does not match what would be written', async () => {
    // The row is a record of what was shown. Somebody who could edit it still
    // cannot move a key: the plan comes from the catalogue, and a difference is a no.
    const ask = askForCreate(CUSTOM);
    const honest = keyRequest(planForCreate(ask, 'req-1')!.event as SecretRequestEvent, ask, 'job-1');
    for (const payload of [
      { ...honest, ask: undefined },
      { ...honest, ask: { kind: 'create', provider: 'not-a-provider', reason: '' } },
      { ...honest, ask: { ...ask, custom: { ...ask.custom, suggestedHandle: 'openrouter' } } },
      { ...honest, destination: { ...(honest as unknown as SecretRequestEvent).destination, hosts: ['evil.example'] } },
    ]) {
      gate(payload);
      expect(await saveRequestedKey(typed, 'main:web')).toMatchObject({ ok: false, status: 409 });
    }
    nothingWritten();
  });

  it('a new key under a name that was already taken when the form opened', async () => {
    asked(CUSTOM);
    h.older = true;
    expect(await saveRequestedKey(typed, 'main:web')).toMatchObject({ ok: false, status: 409, error: expect.stringContaining('already a key stored under that name') });
    nothingWritten();
  });

  it('a change to a key that has been removed, or was moved while the form was open', async () => {
    changing('value');
    h.registry.getSecretMeta.mockResolvedValue(null);
    expect(await saveRequestedKey({ ...which, fields: { value: PLANTED } }, 'main:web')).toMatchObject({ status: 409 });
    changing('value');
    h.registry.getSecretMeta.mockResolvedValue(meta({ allowedHosts: ['elsewhere.example'] }));
    expect(await saveRequestedKey({ ...which, fields: { value: PLANTED } }, 'main:web')).toMatchObject({ status: 409 });
    expect(h.registry.rotateSecretValue).not.toHaveBeenCalled();
  });
});

describe('when something fails, what was typed is still nowhere', () => {
  const typed = { ...which, fields: { api_key: PLANTED, [HOST_FIELD]: 'api.example.com' } };

  it('a registry or database error becomes a fixed sentence, and one word in the log', async () => {
    for (const thrown of [new Error(`could not write ${PLANTED}`), new SecretError(`invalid host pattern "${PLANTED}"`), Object.assign(new Error(`Failed query … params: ${PLANTED}`), { cause: { code: '23505' } }), PLANTED]) {
      asked(CUSTOM);
      h.registry.upsertSecret.mockRejectedValueOnce(thrown);
      const answer = await saveRequestedKey(typed, 'main:phone');
      expect(answer).toEqual({ ok: false, status: 500, error: 'It could not be saved just now. Try again in a minute.' });
      expect(everywhere(answer)).not.toContain(PLANTED);
    }
    expect(said.join('\n')).toContain('Error 23505');
    expect(h.updates).toEqual([]);
  });

  it('so does losing the database before the write or after it', async () => {
    for (const where of ['select', 'update'] as const) {
      asked(CUSTOM);
      h.dbFails = where;
      const answer = await saveRequestedKey(typed, 'main:phone');
      expect(answer).toMatchObject({ ok: false, status: 500 });
      expect(everywhere(answer)).not.toContain('PLANTED');
    }
  });

  it('names the kind of failure and nothing in it', () => {
    expect(failureKind(Object.assign(new Error(PLANTED), { code: `x ${PLANTED}` }))).toBe('Error');
    expect(failureKind(new SecretError(PLANTED))).toBe('SecretError');
    expect(failureKind({ cause: { code: 'ECONNREFUSED' } })).toBe('object ECONNREFUSED');
    expect(failureKind(null)).toBe('object');
  });
});

describe('not now', () => {
  it('tells the turn nothing was stored', async () => {
    asked(CUSTOM);
    expect(await refuseRequestedKey(which, 'main:phone')).toMatchObject({ ok: true, handle: null });
    expect(h.updates).toEqual([{ answeredAt: expect.anything(), answer: { type: 'secret_ack', requestId: 'req-1', stored: false }, answeredBy: 'main:phone' }]);
    expect(h.registry.upsertSecret).not.toHaveBeenCalled();
  });

  it('is too late once it has been answered', async () => {
    asked(CUSTOM);
    h.waiting = false;
    expect(await refuseRequestedKey(which, 'main:web')).toMatchObject({ ok: false, status: 409 });
  });
});
