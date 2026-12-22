import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { notifyOwner } from '$lib/server/notify';
import { presenceKeyOf, registerPresenceKey } from '$lib/server/presence';
import { isPresenceKey } from '$lib/security/presence-proof';

/**
 * /api/native/presence — the key that lets this iPhone say yes with Face ID.
 *
 * GET says whether this pairing has one. POST `{ key }` registers it: the
 * public half of a Secure Enclave key, base64url, sent once by the app after
 * it pairs or first opens a build that knows how. It is written once and never
 * replaced (`$lib/server/presence`), and the owner is told, because this is the
 * one call that turns a phone that can read into a phone that can approve.
 *
 * Owner's phones only (`withDevice`): nobody else is ever asked to approve.
 */
export const GET: RequestHandler = withDevice(async (_event, identity) => ({
	registered: (await presenceKeyOf(identity.id)) !== null,
}));

export const POST: RequestHandler = withDevice(async (event, identity) => {
	const body = (await event.request.json().catch(() => null)) as { key?: unknown } | null;
	if (!isPresenceKey(body?.key)) return json({ error: 'That is not a key this site can use.' }, { status: 400 });

	const outcome = await registerPresenceKey(identity.id, body.key);
	if (outcome === 'taken') {
		return json(
			{ error: 'This iPhone is already approving with another key. Pair it again from the website to make a new one.', reason: 'taken' },
			{ status: 409 },
		);
	}
	if (outcome === 'registered') {
		void notifyOwner({
			category: 'system',
			title: 'Face ID approvals are on',
			body: `${identity.label ?? 'An iPhone'} can now approve what jkai asks. If that was not you, remove the phone on the website.`,
			url: '/admin/access/devices',
			severity: 'alert',
			data: { presence: 'registered', deviceId: identity.id },
		}).catch((e) => console.warn('[presence] could not tell the owner:', (e as Error).message));
	}
	return { registered: true };
});
