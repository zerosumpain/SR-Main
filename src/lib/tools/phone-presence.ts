import { CONFIRM_ACTION, confirmSubject, PRESENCE_MAX_AGE_MS, PRESENCE_MAX_SKEW_MS, verifyPresence } from '$lib/security/presence-proof';
import { presenceKeyOf } from '$lib/server/presence';
import type { ToolPrincipal } from './invoke-contract';
import { createNonceLedger } from './principal-seal';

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
		subject: confirmSubject(jobId, presence.card),
		proof: presence,
		now,
	});
	return verdict.ok && spent.claim(presence.sig, presence.at + PRESENCE_MAX_AGE_MS + PRESENCE_MAX_SKEW_MS, now);
}
