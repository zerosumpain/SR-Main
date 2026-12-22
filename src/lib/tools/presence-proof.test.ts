import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	coercePresenceProof,
	confirmSubject,
	isPresenceKey,
	PRESENCE_MAX_AGE_MS,
	PRESENCE_MAX_SKEW_MS,
	presenceStatement,
	verifyPresence,
} from './presence-proof';

// A software key standing in for the Secure Enclave, in the encodings CryptoKit
// gives: x963 for the public half, raw r||s for the signature.
function phone() {
	const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = publicKey.export({ format: 'jwk' });
	const key = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url');
	return { key, privateKey };
}
function prove(privateKey: KeyObject, action: string, subject: string, at: number) {
	const statement = presenceStatement(action, subject, at)!;
	return { at, sig: sign('sha256', Buffer.from(statement), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url') };
}

const NOW = 1_766_440_000_000;
const JOB = '6f1c0b3e-1111-4222-8333-944455556666';
const CARD = '0c9d7a52-aaaa-4bbb-8ccc-dddddddddddd';
const subject = confirmSubject(JOB, CARD);

describe('a yes with Face ID', () => {
	const mine = phone();

	it('is taken when the registered key signed exactly this card, just now', () => {
		expect(verifyPresence({ key: mine.key, action: 'confirm', subject, proof: prove(mine.privateKey, 'confirm', subject, NOW), now: NOW })).toEqual({ ok: true });
	});

	it('is refused for another card, another job, another action, or with "always" added afterwards', () => {
		const proof = prove(mine.privateKey, 'confirm', subject, NOW);
		for (const [action, other] of [
			['confirm', confirmSubject(JOB, 'ffffffff-aaaa-4bbb-8ccc-dddddddddddd')],
			['confirm', confirmSubject('00000000-1111-4222-8333-944455556666', CARD)],
			['confirm', confirmSubject(JOB, CARD, true)],
			['doctor.apply', subject],
		] as const) {
			expect(verifyPresence({ key: mine.key, action, subject: other, proof, now: NOW })).toEqual({ ok: false, reason: 'invalid' });
		}
	});

	it('is refused when another phone signed it', () => {
		const other = phone();
		expect(verifyPresence({ key: mine.key, action: 'confirm', subject, proof: prove(other.privateKey, 'confirm', subject, NOW), now: NOW })).toEqual({ ok: false, reason: 'invalid' });
	});

	it('is refused once it is old, or dated ahead of us, and the date cannot be edited', () => {
		const at = (t: number) => verifyPresence({ key: mine.key, action: 'confirm', subject, proof: prove(mine.privateKey, 'confirm', subject, t), now: NOW });
		expect(at(NOW - PRESENCE_MAX_AGE_MS)).toEqual({ ok: true });
		expect(at(NOW - PRESENCE_MAX_AGE_MS - 1)).toEqual({ ok: false, reason: 'stale' });
		expect(at(NOW + PRESENCE_MAX_SKEW_MS)).toEqual({ ok: true });
		expect(at(NOW + PRESENCE_MAX_SKEW_MS + 1)).toEqual({ ok: false, reason: 'stale' });
		const old = prove(mine.privateKey, 'confirm', subject, NOW - PRESENCE_MAX_AGE_MS - 1);
		expect(verifyPresence({ key: mine.key, action: 'confirm', subject, proof: { ...old, at: NOW }, now: NOW })).toEqual({ ok: false, reason: 'invalid' });
	});

	it('is refused, never thrown, with no key, no proof or rubbish for either', () => {
		const proof = prove(mine.privateKey, 'confirm', subject, NOW);
		expect(verifyPresence({ key: null, action: 'confirm', subject, proof, now: NOW })).toEqual({ ok: false, reason: 'no-key' });
		expect(verifyPresence({ key: 'A'.repeat(87), action: 'confirm', subject, proof, now: NOW })).toEqual({ ok: false, reason: 'invalid' });
		expect(verifyPresence({ key: mine.key, action: 'confirm', subject, proof: null, now: NOW })).toEqual({ ok: false, reason: 'no-proof' });
		expect(verifyPresence({ key: mine.key, action: 'confirm', subject, proof: { at: NOW, sig: 'A'.repeat(86) }, now: NOW })).toEqual({ ok: false, reason: 'invalid' });
	});

	it('cannot have one part pose as another', () => {
		expect(presenceStatement('confirm', `x\n${subject}`, NOW)).toBeNull();
		expect(presenceStatement('confirm\nx', subject, NOW)).toBeNull();
		expect(presenceStatement('confirm', '', NOW)).toBeNull();
		expect(presenceStatement('confirm', subject, 1.5)).toBeNull();
	});
});

describe('what crosses the wire', () => {
	it('reads a proof strictly', () => {
		const sig = 'A'.repeat(86);
		expect(coercePresenceProof({ at: NOW, sig, extra: 1 })).toEqual({ at: NOW, sig });
		for (const bad of [null, 'x', [], {}, { at: `${NOW}`, sig }, { at: NOW, sig: `${sig}=` }, { at: -1, sig }, { at: NOW, sig: 'short' }]) {
			expect(coercePresenceProof(bad)).toBeNull();
		}
	});

	it('knows a P-256 point from anything else', () => {
		const { key } = phone();
		expect(isPresenceKey(key)).toBe(true);
		const offCurve = Buffer.from(key, 'base64url');
		offCurve[64] ^= 1;
		expect(isPresenceKey(offCurve.toString('base64url'))).toBe(false);
		for (const bad of [undefined, '', key.slice(1), `${key}A`, 'A'.repeat(87)]) expect(isPresenceKey(bad)).toBe(false);
	});

	// Held in the app's tests too (`PresenceTests`), so the two sides cannot drift.
	it('signs these exact bytes', () => {
		expect(presenceStatement('confirm', confirmSubject('job-1', 'card-1'), 1_766_440_000_000)).toBe(
			'sr-presence-v1\nconfirm\njob-1/card-1/approved\n1766440000000',
		);
		expect(confirmSubject('job-1', 'card-1', true)).toBe('job-1/card-1/approved+always');
	});
});
