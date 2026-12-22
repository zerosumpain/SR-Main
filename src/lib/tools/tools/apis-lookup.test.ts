import { beforeEach, describe, expect, it, vi } from 'vitest';

// The line itself: what `api_call` and `api_send` put on the wire, and for whom.
// Everything outside this process is a stand-in; the rule between the two tools
// is the real one.
const { wire, secret, catalogue } = vi.hoisted(() => ({
	wire: vi.fn(async (..._args: unknown[]) => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } })),
	secret: vi.fn(async () => ({ handle: 'maps', headers: { Authorization: 'Bearer real-key' }, query: {}, plaintexts: ['real-key'] })),
	catalogue: {
		'open-meteo': { name: 'Open-Meteo', baseUrl: 'https://api.open-meteo.com/v1' },
		maps: { name: 'Maps', baseUrl: 'https://maps.example.com', auth: { kind: 'secret', handle: 'maps' } },
	} as Record<string, unknown>,
}));
vi.mock('undici', async (original) => ({ ...(await original<object>()), fetch: wire }));
vi.mock('$lib/server/ssrf-guard', () => ({
	assertPublicUrl: vi.fn(async (u: string) => new URL(u)),
	resolvePinnedUrl: vi.fn(async (u: string) => ({ url: new URL(u), address: '203.0.113.7', family: 4 })),
}));
vi.mock('$lib/secrets/registry', () => ({
	resolveSecretForUrl: secret,
	redactSecrets: (v: unknown) => v,
	secretsForUrl: async () => [],
	assertSecretAllowedForUrl: async () => undefined,
}));
vi.mock('$lib/datastore', () => ({
	DatastoreError: class extends Error {},
	getRecordByKey: vi.fn(async (_c: string, key: string) => ({ key, data: catalogue[key] })),
	queryRecords: vi.fn(async () => ({ records: [] })),
	updateRecord: vi.fn(async () => ({})),
	upsertRecord: vi.fn(),
}));

import { executeTool } from '$lib/tools/registry';
import { unattendedPrincipal } from '$lib/tools/in-process-principal';
import type { ToolExecContext } from '../registry-internal';

const john = { emit: () => {}, principal: { principalId: 'owner', via: 'device', attended: true, jobId: 'job-1' } } as ToolExecContext;
const nobody = { emit: () => {}, principal: unattendedPrincipal('daydream') } as ToolExecContext;
const forecast = { api: 'open-meteo', url: 'https://api.open-meteo.com/v1/forecast?latitude=52' };
const route = { api: 'maps', url: 'https://maps.example.com/route?to=leeds' };

beforeEach(() => {
	wire.mockClear();
	secret.mockClear();
});

describe('api_call looks things up, and only that', () => {
	it('runs with nobody there when no key is involved', async () => {
		expect(await executeTool('api_call', forecast, nobody)).toMatchObject({ success: true });
		expect(wire).toHaveBeenCalledOnce();
		expect(secret).not.toHaveBeenCalled();
	});

	it('uses his key while he is there, and never reads it when he is not', async () => {
		expect(await executeTool('api_call', route, john)).toMatchObject({ success: true });
		expect(secret).toHaveBeenCalledOnce();
		wire.mockClear();
		secret.mockClear();
		expect(await executeTool('api_call', route, nobody)).toMatchObject({ success: false, data: { declined: true } });
		expect(secret).not.toHaveBeenCalled();
		expect(wire).not.toHaveBeenCalled();
	});

	it('never writes, whoever asks and however it is dressed', async () => {
		for (const ctx of [john, nobody]) {
			for (const dressed of [
				{ method: 'POST', body: { a: 1 } },
				{ method: 'DELETE' },
				{ body: { a: 1 } },
				{ headers: { 'X-HTTP-Method-Override': 'DELETE' } },
				{ url: `${forecast.url}&_method=PUT` },
			]) {
				expect(await executeTool('api_call', { ...forecast, ...dressed }, ctx), JSON.stringify(dressed)).toMatchObject({ success: false, data: { declined: true } });
			}
		}
		expect(wire).not.toHaveBeenCalled();
	});
});

describe('api_send is the one that writes', () => {
	const send = { ...forecast, method: 'POST', body: { a: 1 } };
	it('goes when he has approved it, and never with nobody there', async () => {
		expect(await executeTool('api_send', send, john)).toMatchObject({ success: true });
		expect(wire).toHaveBeenCalledOnce();
		expect((wire.mock.calls[0] as unknown[])[1]).toMatchObject({ method: 'POST' });
		wire.mockClear();
		expect(await executeTool('api_send', send, nobody)).toMatchObject({ success: false });
		expect(wire).not.toHaveBeenCalled();
	});
});
