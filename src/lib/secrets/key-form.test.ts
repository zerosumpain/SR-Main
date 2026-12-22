// The private form as every screen draws it. The iPhone app decodes this JSON,
// so the shape is pinned here and in `KeyAskTests.swift`.

import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/secrets/crypto', () => ({ encryptPayload: (s: string) => s, decryptPayload: (s: string) => s }));

import { askForCreate, askForUpdate, planForCreate, planForUpdate, type ExistingSecret } from './credential-requests';
import { ALLOW_HOST_PREFIX, formForRequest, HOST_FIELD, keyRequest, sentenceList, typedFields } from './key-form';

const created = (args: Record<string, unknown>) => formForRequest(planForCreate(askForCreate(args), 'req-1')!.event, 'job-1');
const existing = (over: Partial<ExistingSecret> = {}): ExistingSecret => ({
  handle: 'companies-house', label: 'Companies House', source: 'vault', injectionKind: 'header',
  allowedHosts: ['api.example.com'], allowedMethods: ['GET', 'HEAD'], allowedPathPrefixes: [], ...over,
});
const changed = (change: 'value' | 'binding', delta?: unknown, over: Partial<ExistingSecret> = {}) =>
  formForRequest(planForUpdate(askForUpdate({ handle: 'companies-house', change, reason: 'it expired', delta }), 'req-1', existing(over)).event, 'job-1');

const custom = {
  provider: 'custom',
  reason: 'to read the timetable',
  custom: { label: 'Some API', suggestedHost: 'api.example.com', fields: [{ key: 'host', label: 'Mail server', secret: false }, { key: 'token', label: 'Token' }], auth: { style: 'header', name: 'x-key', field: 'token' } },
};

describe('the form for a new key', () => {
  it('is this JSON, for a catalogued service', () => {
    expect(created({ provider: 'darwin-ldbws', reason: 'to read live departures' })).toEqual({
      id: 'req-1',
      jobId: 'job-1',
      requestId: 'req-1',
      title: 'Key for National Rail Darwin — Live Departure Boards (LDBWS)',
      why: 'to read live departures',
      where: 'api1.raildata.org.uk',
      link: 'https://raildata.org.uk/',
      fields: [
        { name: 'consumer_key', label: 'Consumer key', secret: true, hint: 'Rail Data Marketplace → My Subscriptions → your LDBWS product → Specification / API tab.' },
        { name: 'consumer_secret', label: 'Consumer secret', secret: true, hint: 'Shown next to the key on the same tab. Stored encrypted; only the key is sent with a request.' },
      ],
      note: 'jkai can use it to read there, and never sees it.',
    });
  });

  it('asks the owner to check an address jkai suggested, in a box no service could have named', () => {
    const form = created(custom);
    expect(form.where).toBeUndefined();
    expect(form.note).toBe('jkai can use it to read at the address below, and never sees it.');
    // The service issues something it calls `host`, and that is a different box.
    expect(form.fields.map((f) => f.name)).toEqual(['host', 'token', HOST_FIELD]);
    expect(form.fields[2]).toMatchObject({ label: 'Only ever send it to', secret: false, value: 'api.example.com' });
    expect(form.fields.filter((f) => f.value !== undefined).map((f) => f.name)).toEqual([HOST_FIELD]);
  });

  it('says when a key is kept for the site and never sent with a request', () => {
    expect(created({ provider: 'truelayer', reason: '' })).toMatchObject({ note: 'Kept for the site to use. jkai never sees it.' });
    expect(created({ provider: 'truelayer', reason: '  ' }).why).toBeUndefined();
    expect(created({ provider: 'openrouteservice', reason: 'x' }).note).toBe('jkai can use it to read and send there, and never sees it.');
  });
});

describe('the form for a key that is already stored', () => {
  it('has one box for a single value, and one for each part of a set', () => {
    expect(changed('value')).toMatchObject({
      title: 'New key for Companies House', why: 'it expired', where: 'api.example.com',
      fields: [{ name: 'value', label: 'New value', secret: true }],
      note: 'This takes the place of the one stored now.',
    });
    const set = formForRequest(planForUpdate(askForUpdate({ handle: 'truelayer-oauth', change: 'value', reason: 'x' }), 'r', existing({ handle: 'truelayer-oauth' })).event);
    expect(set.note).toBe('Leave a box empty to keep what is stored.');
    expect(set.fields.map((f) => [f.name, f.optional])).toEqual([['client_id', true], ['client_secret', true], ['refresh_token', true]]);
    // Said once for the form, not under every box.
    expect(JSON.stringify(set.fields)).not.toMatch(/leave blank/i);
    expect(set).not.toHaveProperty('jobId');
  });

  it('has a box to type for each new address, and none for anything else', () => {
    const form = changed('binding', { addHosts: ['api-v2.example.com'], addMethods: ['POST'] });
    expect(form.title).toBe('Change what the Companies House key can reach');
    expect(form.fields).toEqual([
      { name: `${ALLOW_HOST_PREFIX}api-v2.example.com`, label: 'Type api-v2.example.com to allow it', secret: false, optional: true, hint: 'Leave it empty to keep the key away from there.' },
    ]);
    expect(form.note).toBe('Lets this key go to api-v2.example.com. Lets it send and change things there, not only read (POST).');
    expect(changed('binding', { removeMethods: ['HEAD'] })).toMatchObject({ fields: [], note: 'Stops HEAD requests.' });
    expect(changed('binding', { removePathPrefixes: ['/v1'] }, { allowedPathPrefixes: ['/v1'] }).note).toBe('It would no longer be held to part of that address.');
  });
});

describe('what a tool hands the chat', () => {
  it('is the frame, what it was built from and the form, with nothing that could hold a value', () => {
    const ask = askForCreate({ provider: 'paypal', reason: 'x' });
    const request = keyRequest(planForCreate(ask, 'req-1')!.event, ask, 'job-1');
    expect(request.ask).toEqual({ kind: 'create', provider: 'paypal', reason: 'x' });
    expect(request.form.id).toBe(request.requestId);
    expect(JSON.stringify(request)).not.toMatch(/"(value|payload|last4|preview)"/);
  });
});

describe('what was typed, against the boxes', () => {
  const PLANTED = 'planted-9f3c-do-not-repeat';
  const form = created({ provider: 'truelayer', reason: 'x' });

  it('takes exactly the boxes the form has, trimmed', () => {
    expect(typedFields(form, { client_id: ' a ', client_secret: 'b', refresh_token: 'c' })).toEqual({ ok: true, fields: { client_id: 'a', client_secret: 'b', refresh_token: 'c' } });
  });

  it('names the boxes still empty, by their labels', () => {
    expect(typedFields(form, { client_id: 'a', refresh_token: '   ' })).toEqual({ ok: false, error: 'Fill in Client secret and Refresh token.' });
    expect(typedFields(form, undefined)).toEqual({ ok: false, error: 'Fill in Client ID, Client secret and Refresh token.' });
  });

  it('never repeats what was typed, however wrong it is', () => {
    for (const raw of [PLANTED, [PLANTED], { [PLANTED]: 'x' }, { client_id: { deep: PLANTED } }, { client_id: PLANTED }, { client_id: PLANTED.repeat(1000), client_secret: 'b', refresh_token: 'c' }]) {
      const out = typedFields(form, raw);
      expect(out.ok).toBe(false);
      expect(JSON.stringify(out)).not.toContain(PLANTED);
    }
  });

  it('writes a list the way a person would', () => {
    expect([sentenceList([]), sentenceList(['a']), sentenceList(['a', 'b']), sentenceList(['a', 'b', 'c'])]).toEqual(['', 'a', 'a and b', 'a, b and c']);
  });
});
