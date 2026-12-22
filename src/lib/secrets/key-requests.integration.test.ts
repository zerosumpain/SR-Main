/**
 * A requested key, and a repaired connection, against a real Postgres.
 *
 * The unit tests hold the rules. These hold what only a database can show: that
 * the row Core writes is one this finds and answers, that "was it there before
 * the form opened" survives a server that does not keep its clock in UTC, and
 * that afterwards the key is in no table at all except as ciphertext.
 *
 * Pull requests run it in CI's integration job. By hand, against a throwaway database:
 *   DATABASE_URL=postgresql://…/keys_local npx vitest run src/lib/secrets/key-requests.integration.test.ts
 * It writes only rows named `itest-keys…` and deletes them again.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like, sql } from 'drizzle-orm';

const icloudCalendars = vi.hoisted(() => vi.fn());
vi.mock('$lib/integrations/apple-caldav', () => ({ icloudCalendars }));

process.env.INTEGRATION_CREDENTIALS_KEY ||= 'ab'.repeat(32);

const { db } = await import('$lib/db');
const { apiSecrets, integrationCredentials, jkaiGates, jkaiTurns, notificationWatermarks } = await import('$lib/db/schema');
const { refuseRequestedKey, saveRequestedKey } = await import('./key-requests.server');
const { getSecretMeta, resolveSecretForUrl, upsertSecret } = await import('./registry');
const { handleRequestCredential } = await import('$lib/tools/tools/request-credential');
const { handleUpdateCredential } = await import('$lib/tools/tools/update-credential');
const { createCredential, getCredential } = await import('$lib/integrations/credentials');
const { repairConnection } = await import('$lib/connectors/repair.server');
const { connectorAttention, writeMarks } = await import('$lib/connectors/watch-store');

const JOB = 'itest-keys-job';
const PLANTED = 'PLANTED-c4d9e1f0a7b8-key';
const HANDLE = 'itest-keys-weather';
const HOST = 'bind:host';
const CUSTOM = {
  provider: 'custom',
  reason: 'To read the forecast.',
  custom: { suggestedHandle: HANDLE, suggestedHost: 'api.example.com', label: 'Weather', fields: [{ key: 'api_key', label: 'API key' }] },
};
/** What the owner sends back: the key, and the address they agreed it may go to. */
const typed = (value: string) => ({ api_key: value, [HOST]: 'api.example.com' });
const ctx = { principal: { principalId: 'owner', via: 'device', attended: true, jobId: JOB, surface: 'native' } } as never;

async function cleanup() {
  await db.delete(jkaiGates).where(like(jkaiGates.jobId, 'itest-keys%'));
  await db.delete(jkaiTurns).where(like(jkaiTurns.jobId, 'itest-keys%'));
  await db.delete(apiSecrets).where(like(apiSecrets.handle, 'itest-keys%'));
  await db.delete(integrationCredentials).where(like(integrationCredentials.label, 'itest-keys%'));
  await db.delete(notificationWatermarks).where(like(notificationWatermarks.id, 'connector:integration:apple-calendar:%'));
}

/** What SR-Jkai-Core's observer writes when a turn stops (`durable/turns.server.ts`). */
async function stopTurn(request: Record<string, unknown>, over: { status?: string; principal?: string } = {}) {
  const principal = over.principal ?? 'owner';
  await db.execute(sql`INSERT INTO jkai_turns (job_id, conversation_id, principal_id, surface, slot, status, phase, workload, last_seq)
    VALUES (${JOB}, null, ${principal}, 'native', 'test', ${over.status ?? 'gated'}, 'executing', 'chat', 3) ON CONFLICT (job_id) DO UPDATE SET status = excluded.status, principal_id = excluded.principal_id`);
  await db.execute(sql`INSERT INTO jkai_gates (job_id, gate_key, kind, principal_id, conversation_id, payload)
    VALUES (${JOB}, ${`secret:${request.requestId}`}, 'secret_request', ${principal}, null, ${JSON.stringify({ type: 'secret_request', ...request })}::jsonb)`);
  return { jobId: JOB, requestId: String(request.requestId) };
}

async function ask(args: Record<string, unknown>, handler = handleRequestCredential): Promise<Record<string, unknown>> {
  const result = (await handler(args, ctx)) as { data?: { request?: Record<string, unknown> } };
  expect(result.data?.request, JSON.stringify(result)).toBeTruthy();
  return result.data!.request!;
}

/** The key as a call to the service would get it. */
const stored = async () => (await resolveSecretForUrl(HANDLE, 'https://api.example.com/v1/x', 'GET')).plaintexts;
const gate = async (requestId: string) => (await db.select().from(jkaiGates).where(eq(jkaiGates.gateKey, `secret:${requestId}`)))[0];

/** Every row of every table, as text. */
async function tablesHolding(needle: string): Promise<string[]> {
  const tables = (await db.execute(sql`select quote_ident(table_name) as t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`)).rows as Array<{ t: string }>;
  const found: string[] = [];
  for (const { t } of tables) {
    const [row] = (await db.execute(sql`select count(*)::int as n from ${sql.raw(t)} x where x::text like ${`%${needle}%`}`)).rows as Array<{ n: number }>;
    if (row.n > 0) found.push(t);
  }
  return found;
}

describe.skipIf(!process.env.DATABASE_URL)('a key jkai asked for, stored in a real database', () => {
  const said: string[] = [];
  beforeAll(cleanup);
  afterAll(cleanup);
  beforeEach(async () => {
    await cleanup();
    said.length = 0;
    vi.spyOn(console, 'error').mockImplementation((...a) => void said.push(a.map(String).join(' ')));
  });

  it('is encrypted under its handle, answers the gate, and is nowhere else in any table', async () => {
    const turn = await stopTurn(await ask(CUSTOM));
    expect(await saveRequestedKey({ ...turn, fields: typed(PLANTED) }, 'main:phone')).toEqual({ ok: true, handle: HANDLE, text: 'Saved. jkai is carrying on.' });

    expect(await stored()).toEqual([PLANTED]);
    const row = await gate(turn.requestId);
    expect(row).toMatchObject({ answer: { type: 'secret_ack', requestId: turn.requestId, stored: true, handle: HANDLE }, answeredBy: 'main:phone', consumedAt: null });
    expect(Object.keys(row.answer as object).sort()).toEqual(['handle', 'requestId', 'stored', 'type']);
    expect(await tablesHolding(PLANTED)).toEqual([]);
    expect(await tablesHolding('PLANTED')).toEqual([]);
    expect(said).toEqual([]);

    // The same form again, from another screen.
    expect(await saveRequestedKey({ ...turn, fields: typed('something-else') }, 'main:web')).toMatchObject({ ok: false, status: 409 });
    expect(await stored()).toEqual([PLANTED]);
  });

  it('knows a key that was there before the form from one the form itself just wrote', async () => {
    const zone = ((await db.execute(sql`show timezone`)).rows[0] as { TimeZone: string }).TimeZone;
    const turn = await stopTurn(await ask(CUSTOM));
    // Its own earlier try, whose answer was lost: allowed to try again.
    await upsertSecret({ handle: HANDLE, label: 'Weather', source: 'vault', value: 'first-try', injection: { kind: 'bearer' }, allowedHosts: ['api.example.com'], allowedPathPrefixes: [], allowedMethods: ['GET'] });
    expect(await saveRequestedKey({ ...turn, fields: typed(PLANTED) }, 'main:web'), zone).toMatchObject({ ok: true });

    await db.execute(sql`update jkai_gates set answered_at = null, answer = null, opened_at = now() + interval '1 minute' where job_id = ${JOB}`);
    expect(await saveRequestedKey({ ...turn, fields: typed('another') }, 'main:web'), zone).toMatchObject({ ok: false, status: 409, error: expect.stringContaining('already a key stored') });
    expect(await stored()).toEqual([PLANTED]);
  });

  it('is not taken for a turn that ended, or for somebody else’s', async () => {
    const ended = await stopTurn(await ask(CUSTOM), { status: 'interrupted' });
    expect(await saveRequestedKey({ ...ended, fields: typed(PLANTED) }, 'main:phone')).toMatchObject({ ok: false, status: 409 });
    const theirs = await stopTurn(await ask(CUSTOM), { principal: 'member-1' });
    expect(await saveRequestedKey({ ...theirs, fields: typed(PLANTED) }, 'main:phone')).toMatchObject({ ok: false, status: 404 });
    expect(await getSecretMeta(HANDLE)).toBeNull();
  });

  it('can be turned down, once', async () => {
    const turn = await stopTurn(await ask(CUSTOM));
    expect(await refuseRequestedKey(turn, 'main:phone')).toMatchObject({ ok: true });
    expect((await gate(turn.requestId)).answer).toEqual({ type: 'secret_ack', requestId: turn.requestId, stored: false });
    expect(await saveRequestedKey({ ...turn, fields: typed(PLANTED) }, 'main:web')).toMatchObject({ ok: false, status: 409 });
    expect(await getSecretMeta(HANDLE)).toBeNull();
  });

  it('replaces a value and leaves where it may go alone, and the other way about', async () => {
    await upsertSecret({ handle: HANDLE, label: 'Weather', source: 'vault', value: 'the-old-one', injection: { kind: 'bearer' }, allowedHosts: ['api.example.com'], allowedPathPrefixes: ['/v1'], allowedMethods: ['GET'] });
    const rotate = await stopTurn(await ask({ handle: HANDLE, change: 'value', reason: 'It expired.' }, handleUpdateCredential));
    expect(await saveRequestedKey({ ...rotate, fields: { value: PLANTED } }, 'main:phone')).toMatchObject({ ok: true });
    expect(await stored()).toEqual([PLANTED]);
    expect(await getSecretMeta(HANDLE)).toMatchObject({ allowedHosts: ['api.example.com'], allowedPathPrefixes: ['/v1'] });

    const widen = await stopTurn(await ask({ handle: HANDLE, change: 'binding', reason: 'It moved.', binding: { addHosts: ['api2.example.com'] } }, handleUpdateCredential));
    expect(await saveRequestedKey({ ...widen, fields: { 'allow:api2.example.com': 'api2.example.com' } }, 'main:phone')).toMatchObject({ ok: true });
    expect((await getSecretMeta(HANDLE))!.allowedHosts.sort()).toEqual(['api.example.com', 'api2.example.com']);
    expect(await stored()).toEqual([PLANTED]);
    expect(await tablesHolding('PLANTED')).toEqual([]);
  });

  it('two answers at the same moment leave one key and one answer', async () => {
    const turn = await stopTurn(await ask(CUSTOM));
    const both = await Promise.all([saveRequestedKey({ ...turn, fields: typed(PLANTED) }, 'main:web'), saveRequestedKey({ ...turn, fields: typed(PLANTED) }, 'main:phone')]);
    expect(both.some((r) => r.ok && r.text === 'Saved. jkai is carrying on.')).toBe(true);
    expect((await db.select().from(apiSecrets).where(inArray(apiSecrets.handle, [HANDLE]))).length).toBe(1);
    expect((await gate(turn.requestId)).answer).toMatchObject({ stored: true });
  });
});

describe.skipIf(!process.env.DATABASE_URL)('a dropped Apple Calendar, repaired in a real database', () => {
  it('keeps the old password until Apple takes the new one, then stops being listed', async () => {
    await cleanup();
    const id = await createCredential({ integrationType: 'apple-calendar', label: 'itest-keys calendar', kind: 'basic', payload: { username: 'somebody@example.com', password: 'the-old-one' } });
    const key = `integration:apple-calendar:${id}`;
    await writeMarks([{ key, label: 'Apple Calendar', group: 'Calendar & files', auth: true, detail: 'Invalid credentials: PROPFIND returned 401 Unauthorized', fixHint: null, fixUrl: null, brokenSince: '2026-12-15T05:00:00.000Z', strikes: 4, lastNotifiedAt: null, checkedAt: '2026-12-19T11:00:00.000Z' }]);
    const listed = async () => (await connectorAttention()).items.map((i) => i.id);
    expect(await listed()).toContain(key);

    icloudCalendars.mockRejectedValueOnce(new Error('Invalid credentials: PROPFIND returned 401 Unauthorized'));
    expect(await repairConnection({ connection: key, fields: { password: 'mistyped' } })).toMatchObject({ ok: false, status: 422 });
    expect((await getCredential<'basic'>(id))?.payload.password).toBe('the-old-one');
    expect(await listed()).toContain(key);

    icloudCalendars.mockResolvedValueOnce([{}, {}]);
    expect(await repairConnection({ connection: key, fields: { password: PLANTED } })).toMatchObject({ ok: true });
    expect(await getCredential<'basic'>(id)).toMatchObject({ payload: { username: 'somebody@example.com', password: PLANTED }, lastTestStatus: 'ok', lastTestError: null });
    expect(await listed()).not.toContain(key);
    // The recovery is written down for workflows, without what was typed.
    await vi.waitFor(async () => expect(((await db.execute(sql`select count(*)::int as n from platform_events where type = 'connector.recovered' and payload->>'key' = ${key}`)).rows[0] as { n: number }).n).toBe(1));
    expect(await tablesHolding('PLANTED')).toEqual([]);
    await db.execute(sql`delete from platform_events where payload->>'key' = ${key}`);
    await cleanup();
  });
});
