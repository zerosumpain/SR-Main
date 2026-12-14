import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { error } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import {
	getSharedPrompt,
	getSharedPromptDefaults,
	MAX_SHARED_PROMPT,
	saveSharedPrompt,
} from '$lib/integrations/whatsapp/shared-prompt.server';

/**
 * The base prompt for jkai's WhatsApp chats with everyone but John
 * ($lib/integrations/whatsapp/shared-prompt.server). Owner-only: the pairing
 * part of this page is client-side and calls its own owner-gated APIs.
 */
async function ownerOr403(event: RequestEvent | Parameters<PageServerLoad>[0]) {
	if (!(await isOwnerRequest(event as RequestEvent))) error(403, 'Forbidden');
}

export const load: PageServerLoad = async (event) => {
	await ownerOr403(event);
	const [custom, defaults] = await Promise.all([getSharedPrompt(), getSharedPromptDefaults()]);
	return {
		basePrompt: {
			custom,
			default: defaults.text,
			groundRules: defaults.groundRules,
			max: MAX_SHARED_PROMPT,
		},
	};
};

export const actions: Actions = {
	saveBasePrompt: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const text = String(data.get('basePrompt') ?? '');
		const defaults = await getSharedPromptDefaults();
		// Saving the default unchanged stores nothing, so later improvements to
		// Core's default still reach John.
		await saveSharedPrompt(defaults.text && text.trim() === defaults.text.trim() ? '' : text);
		return { promptSaved: true };
	},
	resetBasePrompt: async (event) => {
		await ownerOr403(event);
		await saveSharedPrompt('');
		return { promptSaved: true };
	},
};
