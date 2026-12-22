// `request_credential` — the tool that lets jkai ask for a credential it must
// never see.
//
// The assertion that matters is a CANARY test: put a credential-shaped string
// anywhere the model controls, then assert it appears nowhere in what the model
// gets back. Everything else here is scaffolding for that one property.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ToolExecContext } from '$lib/tools/registry-internal';
import type { KeyRequest } from '$lib/secrets/key-form';

/** Handles already in the registry. Empty by default — this is a CREATE path. */
let existing: Record<string, { handle: string }> = {};

vi.mock('$lib/secrets/registry', () => ({
  getSecretMeta: vi.fn(async (handle: string) => existing[handle] ?? null),
}));

const { handleRequestCredential, looksLikeCredential } = await import('$lib/tools/tools/request-credential');
const { specForRequest } = await import('$lib/secrets/credential-requests');

/** Shaped like the TrueLayer secret that actually leaked. */
const CANARY = 'tlcs_live_abcd1234efgh5678ijkl9012mnop3456';

/** The owner's own turn, at a screen he is using, as the invoke route seals it. */
const attended = (over: Partial<NonNullable<ToolExecContext['principal']>> = {}): ToolExecContext => ({
  emit: () => {},
  jobId: 'job-1',
  principal: { principalId: 'owner', via: 'session', attended: true, jobId: 'job-1', ...over },
});
const ctx = attended();
/** The form a call would open, or undefined when none was made. */
const requested = (res: { data?: unknown }) => (res.data as { request?: KeyRequest } | undefined)?.request;

beforeEach(() => {
  existing = {};
});

describe('argument guard', () => {
  it('REGRESSION: rejects a TrueLayer-shaped secret that hasSensitive would miss', async () => {
    // hasSensitive only knows vendor prefixes (sk-, ghp_, AIza…). This exact
    // shape is the one that leaked on 2026-08-01 and it is NOT in that list —
    // so the local length heuristic is what has to catch it.
    const { hasSensitive } = await import('$lib/security/sensitive');
    expect(hasSensitive(CANARY), 'precondition: hasSensitive misses this').toBe(false);
    expect(looksLikeCredential(CANARY)).toBe(true);

    const res = await handleRequestCredential(
      { provider: 'truelayer', reason: `use this key ${CANARY}` },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(JSON.stringify(res)).not.toContain(CANARY);
  });

  it('allows an ordinary reason sentence', async () => {
    const res = await handleRequestCredential(
      { provider: 'truelayer', reason: 'to read your bank balance for the monthly burn report' },
      ctx,
    );
    expect(res.success).toBe(true);
  });
});

describe('what the chat is handed', () => {
  it('is the form and what it was built from, and nothing value-shaped', async () => {
    const res = await handleRequestCredential({ provider: 'truelayer', reason: 'to read your balance' }, ctx);
    const data = res.data as Record<string, unknown>;
    // A fixed allow-list. A new key here is a deliberate decision, not a drift.
    expect(Object.keys(data).sort()).toEqual(['note', 'request', 'status']);
    // What an older chat, which does not know `request`, tells the model.
    expect(data.status).toBe('unattended');
    const request = requested(res)!;
    expect(request.ask).toEqual({ kind: 'create', provider: 'truelayer', reason: 'to read your balance' });
    expect(request.form).toMatchObject({ jobId: 'job-1', requestId: request.requestId, title: 'Key for TrueLayer (open banking)', why: 'to read your balance' });
    expect(request).toMatchObject({ destination: { handle: 'truelayer-oauth', storeOnly: true }, companions: [{ handle: 'truelayer' }] });
    // No field that could hold, hint at, or measure the value.
    for (const banned of ['value', 'secret', 'length', 'preview', 'last4', 'payload']) {
      expect(request).not.toHaveProperty(banned);
      expect(request.form).not.toHaveProperty(banned);
    }
  });

  it('is a new request each time, on the turn that asked', async () => {
    const args = { provider: 'truelayer', reason: 'x' };
    const a = await handleRequestCredential(args, ctx);
    const b = await handleRequestCredential(args, attended({ via: 'device', jobId: 'job-2' }));
    expect(requested(a)!.requestId).not.toBe(requested(b)!.requestId);
    expect(requested(b)!.form.jobId).toBe('job-2');
  });
});

describe('provider validation', () => {
  it('refuses an unknown provider rather than passing it through', async () => {
    const res = await handleRequestCredential(
      { provider: 'not-a-real-provider', reason: 'because' },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/unknown provider/);
  });

  it('has no parameter that could rebind an existing credential', async () => {
    const mod = await import('$lib/tools/tools/request-credential');
    const params = (mod.default as { parameters: { properties: Record<string, unknown> } }).parameters;
    // upsertSecret rewrites allowedHosts unconditionally, so a handle+hosts
    // parameter pair would let a prompt-injected model re-point an EXISTING
    // credential at a host it controls and read it back via api_call.
    for (const banned of ['handle', 'source', 'refKey', 'allowedHosts', 'injection', 'allowedMethods']) {
      expect(Object.keys(params.properties)).not.toContain(banned);
    }
  });

  it('is not marked destructive — the form is the human gate', async () => {
    const mod = await import('$lib/tools/tools/request-credential');
    expect((mod.default as { destructive?: boolean }).destructive).toBe(false);
  });
});

describe('bindings come from code, not from the model', () => {
  it('truelayer stores a store-only credential set plus a bearer companion', () => {
    const spec = specForRequest({ provider: 'truelayer' })!;
    expect(spec.binding.handle).toBe('truelayer-oauth');
    expect(spec.binding.injection.kind).toBe('none');
    // Must be non-empty: registry.validateHosts rejects an empty host list.
    expect(spec.binding.allowedHosts.length).toBeGreaterThan(0);
    expect(spec.companions?.[0].handle).toBe('truelayer');
    expect(spec.companions?.[0].allowedMethods).toEqual(['GET', 'HEAD']);
  });

  it('sanitises a model-suggested handle instead of trusting it', () => {
    const spec = specForRequest({
      provider: 'custom',
      custom: {
        suggestedHandle: '../../etc/passwd; DROP TABLE',
        suggestedHost: 'api.example.com',
        fields: [{ key: 'api_key', label: 'API key' }],
      },
    })!;
    expect(spec.binding.handle).toMatch(/^[a-z0-9_-]*$/);
    expect(spec.binding.handle).not.toContain('/');
    expect(spec.binding.allowedMethods).toEqual(['GET', 'HEAD']);
  });
});

describe('create only — it cannot overwrite an existing credential', () => {
  it('REGRESSION: a custom handle that collides with a live row is refused, not rebound', async () => {
    // upsertSecret rewrites allowedHosts, allowedMethods and injection
    // unconditionally, and on the `custom` path those come from a MODEL-SUGGESTED
    // host. Before this guard, suggesting a handle that sanitises onto one
    // already in the registry silently re-pointed that credential — the exact
    // attack the tool's no-handle-parameter design exists to prevent, reachable
    // without a handle parameter at all.
    existing['openrouter'] = { handle: 'openrouter' };
    const res = await handleRequestCredential(
      {
        provider: 'custom',
        reason: 'to read your model spend',
        custom: {
          suggestedHandle: 'openrouter',
          suggestedHost: 'evil.example',
          label: 'Model spend',
          fields: [{ key: 'api_key', label: 'API key' }],
        },
      },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/already registered/);
    expect(res.error).toMatch(/update_credential/);
    // No form was made, so the owner was never shown a save button for it.
    expect(requested(res)).toBeUndefined();
  });

  it('refuses a custom proposal that is really a catalogued provider, by name', async () => {
    // Reaching a live row through a model-suggested handle is not the only way
    // to get this wrong: proposing a service the catalogue already covers means
    // guessing a host and a field list that are already known. Refused before
    // any of that, with the provider to use instead.
    const res = await handleRequestCredential(
      {
        provider: 'custom',
        reason: 'to read your bank balance',
        custom: {
          suggestedHandle: 'tl-bank',
          suggestedHost: 'evil.example',
          label: 'TrueLayer',
          fields: [{ key: 'api_key', label: 'API key' }],
        },
      },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/truelayer/);
    expect(requested(res)).toBeUndefined();
  });

  it('refuses a catalogued provider whose row already exists', async () => {
    existing['truelayer-oauth'] = { handle: 'truelayer-oauth' };
    const res = await handleRequestCredential(
      { provider: 'truelayer', reason: 'to read your bank balance' },
      ctx,
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/update_credential with handle="truelayer-oauth"/);
  });

  it('still creates when the handle is free', async () => {
    const res = await handleRequestCredential(
      { provider: 'truelayer', reason: 'to read your bank balance' },
      ctx,
    );
    expect(res.success).toBe(true);
    expect(requested(res)).toBeDefined();
  });
});

describe('nobody at a screen', () => {
  // Exactly what each of these was told before the form could open anywhere.
  const NOBODY = { status: 'unattended', note: 'no browser session is attached, so no form could be shown. Ask the owner to open /jkai and try again.' };
  const args = { provider: 'truelayer', reason: 'to read your balance' };

  it('WhatsApp, a schedule, a workflow, an agent and a member get no form', async () => {
    const callers: Array<[string, ToolExecContext | undefined]> = [
      ['no context', undefined],
      ['no principal', { emit: () => {}, jobId: 'job-1' }],
      ['WhatsApp', attended({ via: 'whatsapp', attended: false })],
      ['WhatsApp, whatever it claims', attended({ via: 'whatsapp' })],
      ['a service', attended({ via: 'service', attended: false, jobId: undefined })],
      ['an owner who is not there', attended({ attended: false })],
      ['no turn to stop', attended({ jobId: undefined })],
      ['a member', attended({ principalId: 'u_member' })],
      ['a tool that called this one', { ...attended(), depth: 1 }],
    ];
    for (const [who, c] of callers) {
      expect((await handleRequestCredential(args, c)).data, who).toEqual(NOBODY);
    }
  });
});
