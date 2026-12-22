import { createPublicKey, verify } from 'node:crypto';

/**
 * Proof that a person was holding the phone when it said yes.
 *
 * A paired iPhone presents a bearer token, and a token proves the phone is
 * paired — not that its owner is there. So until 2026-12 anything that leaves
 * the site, cannot be undone or spends money was approved on the website only.
 * This is what replaced that rule: the phone holds a P-256 key in its Secure
 * Enclave that signs only after Face ID (or the passcode), its public half is
 * on the phone's credential row (`native_credentials.presence_key`), and each
 * yes arrives with a signature over exactly what was said yes to.
 *
 * Byte-identical in SR-Main (`$lib/tools`) and SR-Jkai-Core
 * (`$lib/workflows/site-tools`), like the seal beside it: Core checks the
 * signature when the answer arrives, and Main checks it AGAIN before it starts
 * a build, so neither takes the other's word for it.
 *
 * PURE apart from the crypto: no database, no environment, and the clock is an
 * argument.
 *
 * The encodings are the ones CryptoKit gives without conversion: the key is
 * `publicKey.x963Representation` (65 bytes, 0x04 then X and Y) and the
 * signature is `rawRepresentation` (64 bytes, r then s), both base64url.
 */
export const PRESENCE_VERSION = 'sr-presence-v1';

/**
 * How old a signature may be, and how far ahead of us its clock may run. Long
 * enough for a slow connection and a phone a little out; what a signature
 * covers can be answered once, so the window is not what stops a replay.
 */
export const PRESENCE_MAX_AGE_MS = 5 * 60_000;
export const PRESENCE_MAX_SKEW_MS = 2 * 60_000;

/** What the phone sends beside the answer. */
export interface PresenceProof {
	/** When it was signed, milliseconds since the epoch, by the phone's clock. */
	at: number;
	sig: string;
}

const KEY_PATTERN = /^[A-Za-z0-9_-]{87}$/;
const SIG_PATTERN = /^[A-Za-z0-9_-]{86}$/;
/** No newline can reach the statement, so no part of it can pose as another. */
const WORD_PATTERN = /^[A-Za-z0-9_.:/+-]{1,300}$/;

/**
 * The exact bytes the phone signs, one fact a line: the version, what is being
 * said yes to (`confirm`, `doctor.apply`…), which one, and when. Null when a
 * part could not be written unambiguously, and then nothing verifies.
 */
export function presenceStatement(action: string, subject: string, at: number): string | null {
	if (!WORD_PATTERN.test(action) || !WORD_PATTERN.test(subject) || !Number.isSafeInteger(at) || at <= 0) return null;
	return `${PRESENCE_VERSION}\n${action}\n${subject}\n${at}`;
}

/** Read a proof off the wire strictly: anything malformed is no proof. */
export function coercePresenceProof(raw: unknown): PresenceProof | null {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
	const { at, sig } = raw as { at?: unknown; sig?: unknown };
	if (typeof at !== 'number' || !Number.isSafeInteger(at) || at <= 0) return null;
	if (typeof sig !== 'string' || !SIG_PATTERN.test(sig)) return null;
	return { at, sig };
}

function publicKeyOf(key: string) {
	const bytes = Buffer.from(key, 'base64url');
	if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('not an uncompressed P-256 point');
	return createPublicKey({
		key: {
			kty: 'EC',
			crv: 'P-256',
			x: bytes.subarray(1, 33).toString('base64url'),
			y: bytes.subarray(33).toString('base64url'),
		},
		format: 'jwk',
	});
}

/** Is this a public key we could ever verify with? Checked before it is stored. */
export function isPresenceKey(value: unknown): value is string {
	if (typeof value !== 'string' || !KEY_PATTERN.test(value)) return false;
	try {
		publicKeyOf(value);
		return true;
	} catch {
		return false;
	}
}

export type PresenceFault = 'no-key' | 'no-proof' | 'stale' | 'invalid';
export type PresenceVerdict = { ok: true } | { ok: false; reason: PresenceFault };

/** What the phone shows when a yes is refused. One set of words for both applications. */
export const PRESENCE_REFUSALS: Record<PresenceFault, string> = {
	'no-key': 'This iPhone cannot approve things yet. Open the app again, or answer on the website.',
	'no-proof': 'That needs Face ID. Update the app, or answer on the website.',
	stale: 'That yes took too long to arrive. Try again.',
	invalid: 'Face ID did not match the key this iPhone registered. Try again, or answer on the website.',
};

/**
 * Did the phone whose registered key this is say yes to `subject`, just now?
 * Never throws; every doubt is a refusal.
 */
export function verifyPresence(input: {
	key: string | null | undefined;
	action: string;
	subject: string;
	proof: PresenceProof | null | undefined;
	now?: number;
}): PresenceVerdict {
	const { key, action, subject, proof } = input;
	if (!key || !KEY_PATTERN.test(key)) return { ok: false, reason: 'no-key' };
	if (!proof || !SIG_PATTERN.test(proof.sig)) return { ok: false, reason: 'no-proof' };
	const now = input.now ?? Date.now();
	if (proof.at < now - PRESENCE_MAX_AGE_MS || proof.at > now + PRESENCE_MAX_SKEW_MS) return { ok: false, reason: 'stale' };
	const statement = presenceStatement(action, subject, proof.at);
	if (!statement) return { ok: false, reason: 'invalid' };
	try {
		const good = verify(
			'sha256',
			Buffer.from(statement, 'utf8'),
			{ key: publicKeyOf(key), dsaEncoding: 'ieee-p1363' },
			Buffer.from(proof.sig, 'base64url'),
		);
		return good ? { ok: true } : { ok: false, reason: 'invalid' };
	} catch {
		return { ok: false, reason: 'invalid' };
	}
}

/** The gate a chat turn stopped at, as the phone signs it: the job, the card, and whether "always" was ticked. */
export const CONFIRM_ACTION = 'confirm';
export function confirmSubject(jobId: string, confirmId: string, remember = false): string {
	return `${jobId}/${confirmId}/approved${remember ? '+always' : ''}`;
}
