// `update_credential` — changing a credential that already exists.
//
// Two properties carry this file. The first is the same canary as its create
// sibling: a credential-shaped string anywhere the model controls must appear
// nowhere in what the model gets back. The second is new and is the whole reason
// an update tool is allowed to take a handle at all — it can name a row, but it
// cannot widen that row's reach on its own say-so.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ToolExecContext } from '$lib/tools/registry-internal';
import type { KeyRequest } from '$lib/secrets/key-form';

let secrets: Record<string, Record<string, unknown>> = {};

vi.mock('$lib/secrets/registry', async (original) => ({
  // The diff the owner reads is the real one.
  classifyBindingChange: (await original<typeof import('$lib/secrets/registry')>()).classifyBindingChange,
  getSecretMeta: vi.fn(async (handle: string) => secrets[handle] ?? null),
}));
vi.mock('$lib/db', () => ({ db: {} }));

const { handleUpdateCredential } = await import('$lib/tools/tools/update-credential');

/** Shaped like the TrueLayer secret that actually leaked on 2026-08-01. */
const CANARY = 'tlcs_live_abcd1234efgh5678ijkl9012mnop3456';

const ctx: ToolExecContext = {
  emit: () => {},
  jobId: 'job-1',
  principal: { principalId: 'owner', via: 'device', attended: true, jobId: 'job-1' },
};
/** The form a call would open, or undefined when none was made. */
const requested = (res: { data?: unknown }) => (res.data as { request?: KeyRequest } | undefined)?.request;

const vaultRow = (over: Record<string, unknown> = {}) => ({
  handle: 'companies-house',
  label: 'Companies House',
  source: 'vault',
  injection: { kind: 'header', name: 'Authorization' },
  allowedHosts: ['api.company-information.service.gov.uk'],
  allowedMethods: ['GET', 'HEAD'],
  allowedPathPrefixes: [],
  ...over,
});

beforeEach(() => {
  secrets = { 'companies-house': vaultRow() };
});

describe('argument guard', () => {
  it('REGRESSION: refuses a call carrying a credential-shaped string', async () => {
    const res = await handleUpdateCredential(
      { handle: 'companies-house', change: 'value', reason: `the new key is ${CANARY}` },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(JSON.stringify(res)).not.toContain(CANARY);
    // No form was made, so nothing reached the stream.
    expect(requested(res)).toBeUndefined();
  });

  it('REGRESSION: a long but perfectly ordinary handle is NOT mistaken for a secret', async () => {
    // `looksLikeCredential` fires on any unbroken 25-character run of
    // [A-Za-z0-9_-]. `normaliseHandle` permits 64 such characters, so scanning
    // the handle rejected legitimate ones outright and made those credentials
    // permanently un-updatable. Caught by probing the DEPLOYED tool with
    // `definitely-not-registered` — exactly 25 characters.
    const long = 'companies-house-production';
    expect(long.length, 'precondition: long enough to trip the heuristic').toBeGreaterThanOrEqual(25);
    secrets[long] = vaultRow({ handle: long });

    const res = await handleUpdateCredential({ handle: long, change: 'value', reason: 'the key expired' }, ctx);
    expect(res.success).toBe(true);
    expect(requested(res)).toBeDefined();
  });

  it('still refuses a credential-shaped string in any OTHER argument', async () => {
    const long = 'companies-house-production';
    secrets[long] = vaultRow({ handle: long });
    const res = await handleUpdateCredential(
      { handle: long, change: 'value', reason: `use ${CANARY}` },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(JSON.stringify(res)).not.toContain(CANARY);
  });

  it('refuses a handle that is not handle-shaped, so a key smuggled there matches nothing', async () => {
    const res = await handleUpdateCredential(
      { handle: 'sk-Live/Key+Value=', change: 'value', reason: 'probe' },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/not a registry handle/);
    expect(requested(res)).toBeUndefined();
  });

  it('refuses a credential smuggled through a proposed hostname', async () => {
    const res = await handleUpdateCredential(
      { handle: 'companies-house', change: 'binding', reason: 'vendor moved', binding: { addHosts: [CANARY] } },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(JSON.stringify(res)).not.toContain(CANARY);
  });
});

describe('it can only change what already exists', () => {
  it('refuses an unknown handle instead of creating one', async () => {
    const res = await handleUpdateCredential(
      { handle: 'not-registered', change: 'value', reason: 'rotating' },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/no secret registered/);
    expect(res.error).toMatch(/request_credential/);
    expect(requested(res)).toBeUndefined();
  });

  it('has no parameter that can change injection, source or refKey', async () => {
    const mod = await import('$lib/tools/tools/update-credential');
    const params = (mod.default as { parameters: { properties: Record<string, unknown> } }).parameters;
    // Flipping a store-only credential SET to {kind:'bearer'} would paste an
    // entire client_id + client_secret + refresh_token blob into an
    // Authorization header. There is deliberately no way to ask for that here.
    for (const banned of ['injection', 'source', 'refKey', 'value', 'secret', 'label']) {
      expect(Object.keys(params.properties)).not.toContain(banned);
    }
  });

  it('is not marked destructive — the form is the human gate', async () => {
    const mod = await import('$lib/tools/tools/update-credential');
    expect((mod.default as { destructive?: boolean }).destructive).toBe(false);
  });
});

describe('ref rows', () => {
  it('refuses to rotate a value that lives in keys.json or an env var', async () => {
    secrets['tavily'] = vaultRow({ handle: 'tavily', source: 'ref', refKey: 'tavily', label: 'Tavily' });
    const res = await handleUpdateCredential({ handle: 'tavily', change: 'value', reason: 'rotating' }, ctx);
    const data = res.data as Record<string, unknown>;
    expect(data.status).toBe('refused');
    expect(String(data.note)).toMatch(/not stored in the registry/);
    // No form was opened: writing one through would materialise a plaintext
    // keys.json, which is gitignored AND outside the backup set.
    expect(requested(res)).toBeUndefined();
  });

  it('still allows a ref row s binding to be changed', async () => {
    secrets['tavily'] = vaultRow({ handle: 'tavily', source: 'ref', refKey: 'tavily' });
    const res = await handleUpdateCredential(
      { handle: 'tavily', change: 'binding', reason: 'narrowing', binding: { removeMethods: ['HEAD'] } },
      ctx,
    );
    expect(requested(res)).toMatchObject({ mode: 'rebind', proposed: { methods: ['GET'] } });
  });
});

describe('the binding delta is a proposal, not a write', () => {
  it('hands over the difference to be read, and never writes it itself', async () => {
    const res = await handleUpdateCredential(
      {
        handle: 'companies-house',
        change: 'binding',
        reason: 'the vendor moved domains',
        binding: { addHosts: ['api-v2.example.com'], label: 'ignored' },
      },
      ctx,
    );
    // The tool's whole contribution is asking. The row is read again and the
    // write authored when the form comes back; nothing here writes anything.
    expect(requested(res)).toMatchObject({
      ask: { kind: 'update', handle: 'companies-house', change: 'binding', delta: { addHosts: ['api-v2.example.com'] } },
      kind: 'update',
      mode: 'rebind',
      requiresTypedHosts: ['api-v2.example.com'],
      form: { jobId: 'job-1', fields: [{ name: 'allow:api-v2.example.com' }] },
    });
    expect(requested(res)!.ask).not.toHaveProperty('delta.label');
  });

  it('says what is wrong with a proposal to the model, before the owner types anything', async () => {
    for (const [binding, complaint] of [
      [{ addHosts: ['https://api.example.com/v2'] }, /bare hostnames/],
      [{ addHosts: ['*'] }, /bare hostnames/],
      [{ removeHosts: ['api.company-information.service.gov.uk'] }, /nowhere it may be sent/],
    ] as const) {
      const res = await handleUpdateCredential({ handle: 'companies-house', change: 'binding', reason: 'x', binding }, ctx);
      expect(res).toMatchObject({ success: false, error: expect.stringMatching(complaint) });
    }
  });

  it('rejects an empty binding change rather than opening a pointless form', async () => {
    const res = await handleUpdateCredential(
      { handle: 'companies-house', change: 'binding', reason: 'tidying', binding: {} },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(requested(res)).toBeUndefined();
  });

  it('rejects an unknown change kind', async () => {
    const res = await handleUpdateCredential(
      { handle: 'companies-house', change: 'delete', reason: 'removing' },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/"value" or "binding"/);
  });
});

describe('what comes back', () => {
  it('has no value-shaped field, not even the last four characters the register keeps', async () => {
    secrets['companies-house'] = vaultRow({ hint: '3456' });
    const res = await handleUpdateCredential({ handle: 'companies-house', change: 'value', reason: 'the key expired' }, ctx);
    const request = requested(res)!;
    expect(request.form).toMatchObject({ title: 'New key for Companies House', why: 'the key expired' });
    expect(JSON.stringify(res)).not.toContain('3456');
    for (const banned of ['value', 'secret', 'length', 'preview', 'last4', 'payload', 'hint']) expect(request).not.toHaveProperty(banned);
  });

  it('with nobody at a screen, is what it always was', async () => {
    for (const c of [undefined, { ...ctx, principal: { principalId: 'owner', via: 'whatsapp', attended: false, jobId: 'job-1' } } as ToolExecContext]) {
      const res = await handleUpdateCredential({ handle: 'companies-house', change: 'value', reason: 'the key expired' }, c);
      expect(res.data).toEqual({ status: 'unattended', note: expect.stringContaining('no form could be shown') });
    }
  });
});
