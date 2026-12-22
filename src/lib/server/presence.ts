import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '$lib/db';
import { nativeCredentials } from '$lib/db/schema';
import type { ToolPrincipal } from '$lib/tools/invoke-contract';
import { createNonceLedger } from '$lib/tools/principal-seal';
import {
	coercePresenceProof,
	CONFIRM_ACTION,
	confirmSubject,
	PRESENCE_MAX_AGE_MS,
	PRESENCE_MAX_SKEW_MS,
	PRESENCE_REFUSALS,
	verifyPresence,
	type PresenceFault,
	type PresenceProof,
} from '$lib/tools/presence-proof';

/**
 * Face ID on the phone, as the site sees it.
 *
 * A paired iPhone registers the public half of a Secure Enclave key once, on
 * its own credential row, and from then on every yes that matters arrives with
 * a signature made behind Face ID (`$lib/tools/presence-proof`). This file is
 * the row's side of that: storing the key, reading it, and the one question a
 * route asks before it acts on a phone's yes.
 *
 * ## Trust on first use, and what bounds it
 *
 * Whoever holds the phone's token could register the first key, so the app does
 * it the first time it opens, the owner is told every time one is registered,
 * and a key is NEVER replaced: a second one is refused until the phone is
 * paired again, which needs his signed-in browser. A token stolen after that
 * can read what the phone reads and say no to things. It cannot say yes.
 */

/** The key on a phone that is still paired, or null. */
export async function presenceKeyOf(deviceId: string | null | undefined): Promise<string | null> {
	if (!deviceId || !/^[0-9a-f-]{36}$/i.test(deviceId)) return null;
	const [row] = await db
		.select({ key: nativeCredentials.presenceKey })
		.from(nativeCredentials)
		.where(
			and(
				eq(nativeCredentials.id, deviceId),
				eq(nativeCredentials.kind, 'device'),
				isNull(nativeCredentials.revokedAt),
				gt(nativeCredentials.expiresAt, new Date()),
			),
		)
		.limit(1);
	return row?.key ?? null;
}

export type RegisterOutcome = 'registered' | 'same' | 'taken';

/**
 * Keep this phone's key, if it has none. The UPDATE's own `IS NULL` is the
 * claim, so of two calls at once one registers and the other reads back what
 * won. The same key again is 'same': the app asks on every launch until it has
 * heard yes, and an answer lost on the way must not look like a refusal.
 */
export async function registerPresenceKey(deviceId: string, key: string): Promise<RegisterOutcome> {
	const claimed = await db
		.update(nativeCredentials)
		.set({ presenceKey: key, presenceKeyAt: new Date() })
		.where(and(eq(nativeCredentials.id, deviceId), isNull(nativeCredentials.presenceKey)))
		.returning({ id: nativeCredentials.id });
	if (claimed.length) return 'registered';
	return (await presenceKeyOf(deviceId)) === key ? 'same' : 'taken';
}

export interface PresenceRefusal {
	status: 403;
	reason: PresenceFault;
	error: string;
}

/**
 * Null when this phone's owner has just said yes to `subject` with Face ID;
 * otherwise the refusal to send. Every route that acts on a phone's yes calls
 * this before it does anything. Saying no never needs it.
 */
export async function presenceRefusal(
	device: { id: string },
	action: string,
	subject: string,
	rawProof: unknown,
	now = Date.now(),
): Promise<PresenceRefusal | null> {
	const proof: PresenceProof | null = coercePresenceProof(rawProof);
	const verdict = verifyPresence({ key: await presenceKeyOf(device.id), action, subject, proof, now });
	return verdict.ok ? null : { status: 403, reason: verdict.reason, error: PRESENCE_REFUSALS[verdict.reason] };
}

/**
 * Signatures that have already started a build, kept until they are too old to
 * verify. One yes, one build: jkai's own process carries the signature here, so
 * this is what stops a second call being made on the strength of the first.
 */
const spent = createNonceLedger();

/**
 * Was the card behind this tool call approved on the phone it names, with Face
 * ID? Asked by the invoke route before it opens the commission lane to a turn
 * that came from a phone. The chat process has already checked the same
 * signature; this is the site not taking its word for something that spends
 * money. Only a sealed principal may be passed here.
 */
export async function provedOnThePhone(principal: ToolPrincipal, now = Date.now()): Promise<boolean> {
	const { via, attended, deviceId, jobId, presence } = principal;
	if (via !== 'device' || !attended || !deviceId || !jobId || !presence) return false;
	const verdict = verifyPresence({
		key: await presenceKeyOf(deviceId),
		action: CONFIRM_ACTION,
		subject: confirmSubject(jobId, presence.card, presence.always === true),
		proof: presence,
		now,
	});
	return verdict.ok && spent.claim(presence.sig, presence.at + PRESENCE_MAX_AGE_MS + PRESENCE_MAX_SKEW_MS, now);
}
