import { generateKeyPairSync, sign } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// One paired phone's row, and the only two statements this module makes of it.
const h = vi.hoisted(() => ({ row: null as { presenceKey: string | null } | null, writes: 0 }));

vi.mock('$lib/db', () => ({
	db: {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => (h.row ? [{ key: h.row.presenceKey }] : []) }) }) }),
		update: () => ({
			set: (fields: { presenceKey: string }) => ({
				where: () => ({
					returning: async () => {
						// `WHERE presence_key IS NULL`: the database's claim, not ours.
						if (!h.row || h.row.presenceKey !== null) return [];
						h.row.presenceKey = fields.presenceKey;
						h.writes++;
						return [{ id: DEVICE }];
					},
				}),
			}),
		}),
	},
}));

const DEVICE = '11111111-2222-4333-8444-555555555555';
const { presenceKeyOf, presenceRefusal, registerPresenceKey } = await import('./presence');
const { presenceStatement } = await import('$lib/security/presence-proof');

const pair = () => {
	const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = publicKey.export({ format: 'jwk' });
	return { privateKey, key: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url') };
};

beforeEach(() => {
	h.row = { presenceKey: null };
	h.writes = 0;
});

describe('registering a phone’s key', () => {
	it('keeps the first one, says yes to the same one again, and refuses a second', async () => {
		const mine = pair().key;
		const thief = pair().key;
		expect(await registerPresenceKey(DEVICE, mine)).toBe('registered');
		expect(await registerPresenceKey(DEVICE, mine)).toBe('same');
		expect(await registerPresenceKey(DEVICE, thief)).toBe('taken');
		expect(await presenceKeyOf(DEVICE)).toBe(mine);
		expect(h.writes).toBe(1);
	});

	it('never asks the database about something that is not a device id', async () => {
		h.row = { presenceKey: 'x' };
		expect(await presenceKeyOf('owner')).toBeNull();
		expect(await presenceKeyOf(undefined)).toBeNull();
	});
});

describe('presenceRefusal', () => {
	it('lets a signed yes through and nothing else', async () => {
		const mine = pair();
		await registerPresenceKey(DEVICE, mine.key);
		const at = Date.now();
		const sig = sign('sha256', Buffer.from(presenceStatement('doctor.apply', 'finding-1', at)!), { key: mine.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
		expect(await presenceRefusal({ id: DEVICE }, 'doctor.apply', 'finding-1', { at, sig })).toBeNull();
		expect(await presenceRefusal({ id: DEVICE }, 'doctor.apply', 'finding-2', { at, sig })).toMatchObject({ status: 403, reason: 'invalid' });
		expect(await presenceRefusal({ id: DEVICE }, 'doctor.apply', 'finding-1', undefined)).toMatchObject({ status: 403, reason: 'no-proof' });
	});

	it('refuses a phone that never registered, or was removed', async () => {
		expect(await presenceRefusal({ id: DEVICE }, 'confirm', 'x', { at: Date.now(), sig: 'A'.repeat(86) })).toMatchObject({ reason: 'no-key' });
		h.row = null;
		expect(await presenceRefusal({ id: DEVICE }, 'confirm', 'x', { at: Date.now(), sig: 'A'.repeat(86) })).toMatchObject({ reason: 'no-key' });
	});
});
