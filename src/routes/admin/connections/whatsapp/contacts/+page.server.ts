import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { error, fail } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import {
	CAPABILITIES,
	effectiveCapabilities,
	isEngagement,
	isFollowOn,
	isLevel,
	isReplyLength,
	isTier,
	type Level,
} from '$lib/integrations/whatsapp/contact-policy';
import {
	deleteContact,
	deleteGroup,
	listContactsAndGroups,
	saveContact,
	saveGroup,
} from '$lib/integrations/whatsapp/contacts.server';
import { normaliseNumber } from '$lib/integrations/whatsapp/sender';
import { groupThreadPrincipal } from '$lib/integrations/whatsapp/contact-policy';
import {
	addChatMemory,
	clearChatMemories,
	deleteChatMemories,
	listChatMemories,
} from '$lib/integrations/whatsapp/chat-memory.server';
import { isOwnerNumber } from '$lib/config/owner-number';

/**
 * Who jkai talks to on WhatsApp and what it may share with them
 * ($lib/integrations/whatsapp/contact-policy). Owner-only on every load and
 * action: phone numbers reach the browser here, as input values only.
 */
async function ownerOr403(event: RequestEvent | Parameters<PageServerLoad>[0]) {
	if (!(await isOwnerRequest(event as RequestEvent))) error(403, 'Forbidden');
}

/** A tier's level for capabilities: unlisted is a guest in groups; blocked has none. */
function levelFor(tier: string): Level | null {
	return tier === 'trusted' ? 'trusted' : tier === 'guest' || tier === 'unlisted' ? 'guest' : null;
}

export const load: PageServerLoad = async (event) => {
	await ownerOr403(event);
	const { contacts, groups } = await listContactsAndGroups();
	const memories = new Map(
		await Promise.all(
			groups.map(async (g) => [g.jid, await listChatMemories(groupThreadPrincipal(g.jid)).catch(() => [])] as const),
		),
	);
	return {
		capabilities: CAPABILITIES.map(({ id, label, description, minLevel }) => ({ id, label, description, minLevel })),
		contacts: contacts.map((c) => {
			const level = levelFor(c.tier);
			return {
				number: c.number,
				alias: c.alias,
				tier: isTier(c.tier) ? c.tier : 'blocked',
				pushName: c.pushName,
				neverShare: c.neverShare,
				persona: c.persona,
				instructions: c.instructions,
				replyLength: isReplyLength(c.replyLength) ? c.replyLength : 'normal',
				readOnly: c.readOnly,
				lastSeenAt: c.lastSeenAt?.toISOString() ?? null,
				lastSeenGroup: groups.find((g) => g.jid === c.lastSeenGroup)?.name || null,
				level,
				on: level ? [...effectiveCapabilities(level, c.capabilities)] : [],
			};
		}),
		groups: groups.map((g) => {
			const ceiling: Level = isLevel(g.ceiling) ? g.ceiling : 'guest';
			return {
				jid: g.jid,
				name: g.name,
				enabled: g.enabled,
				engagement: isEngagement(g.engagement) ? g.engagement : 'addressed',
				ceiling,
				triggers: (g.triggers ?? []).join(', '),
				neverShare: g.neverShare,
				persona: g.persona,
				memory: g.memory,
				instructions: g.instructions,
				replyLength: isReplyLength(g.replyLength) ? g.replyLength : 'normal',
				readOnly: g.readOnly,
				followOn: isFollowOn(g.followOn) ? g.followOn : 'anyone',
				followOnMinutes: g.followOnMinutes,
				chimeCooldownMinutes: g.chimeCooldownMinutes,
				memories: (memories.get(g.jid) ?? []).map((m) => ({ id: m.id, content: m.content, source: m.source, createdAt: m.createdAt.toISOString() })),
				lastSeenAt: g.lastSeenAt?.toISOString() ?? null,
				on: [...effectiveCapabilities(ceiling, g.capabilities)],
			};
		}),
	};
};

/** Overrides are stored only where the ticked state differs from the level's default. */
function overridesFrom(data: FormData, level: Level | null): Record<string, boolean> {
	if (!level) return {};
	const defaults = effectiveCapabilities(level, {});
	const out: Record<string, boolean> = {};
	for (const c of CAPABILITIES) {
		const ticked = data.get(`cap_${c.id}`) === 'on';
		if (ticked !== defaults.has(c.id)) out[c.id] = ticked;
	}
	return out;
}

const text = (data: FormData, key: string) => String(data.get(key) ?? '');

export const actions: Actions = {
	saveContact: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const number = normaliseNumber(text(data, 'number'));
		const tier = text(data, 'tier');
		if (!number || number.length < 7 || number.length > 15) return fail(400, { error: 'Enter a full number with its country code, e.g. 447700900123.' });
		if (isOwnerNumber(number)) return fail(400, { error: 'That is your own number — you always have full access.' });
		if (!isTier(tier)) return fail(400, { error: `Unknown tier: ${tier}` });
		// A tier change re-applies that tier's defaults; otherwise keep the ticks.
		const tierChanged = text(data, 'prevTier') !== tier;
		await saveContact({
			number,
			alias: text(data, 'alias'),
			tier,
			capabilities: tierChanged ? {} : overridesFrom(data, levelFor(tier)),
			neverShare: text(data, 'neverShare'),
			persona: text(data, 'persona'),
			instructions: text(data, 'instructions'),
			replyLength: isReplyLength(text(data, 'replyLength')) ? (text(data, 'replyLength') as 'brief' | 'normal' | 'detailed') : 'normal',
			readOnly: data.get('readOnly') === 'on',
		});
		return { saved: number };
	},
	deleteContact: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		await deleteContact(text(data, 'number'));
		return { saved: 'deleted' };
	},
	saveGroup: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		const engagement = text(data, 'engagement');
		const ceiling = text(data, 'ceiling');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		if (!isEngagement(engagement)) return fail(400, { error: `Unknown engagement: ${engagement}` });
		if (!isLevel(ceiling)) return fail(400, { error: `Unknown ceiling: ${ceiling}` });
		const ceilingChanged = text(data, 'prevCeiling') !== ceiling;
		const replyLength = text(data, 'replyLength');
		const followOn = text(data, 'followOn');
		await saveGroup({
			jid,
			enabled: data.get('enabled') === 'on',
			engagement,
			ceiling,
			capabilities: ceilingChanged ? {} : overridesFrom(data, ceiling),
			triggers: text(data, 'triggers').split(','),
			neverShare: text(data, 'neverShare'),
			persona: text(data, 'persona'),
			memory: data.get('memory') === 'on',
			instructions: text(data, 'instructions'),
			replyLength: isReplyLength(replyLength) ? replyLength : 'normal',
			readOnly: data.get('readOnly') === 'on',
			followOn: isFollowOn(followOn) ? followOn : 'anyone',
			followOnMinutes: Number(text(data, 'followOnMinutes')),
			chimeCooldownMinutes: Number(text(data, 'chimeCooldownMinutes')),
		});
		return { saved: jid };
	},
	deleteGroup: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		await deleteGroup(jid);
		// A group's memories go with it.
		if (jid.endsWith('@g.us')) await clearChatMemories(groupThreadPrincipal(jid));
		return { saved: 'deleted' };
	},
	addMemory: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		await addChatMemory(groupThreadPrincipal(jid), text(data, 'content'), 'owner');
		return { saved: jid };
	},
	deleteMemory: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		const id = text(data, 'id');
		if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, { error: 'Unknown memory' });
		await deleteChatMemories(groupThreadPrincipal(jid), [id]);
		return { saved: jid };
	},
	clearMemories: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		await clearChatMemories(groupThreadPrincipal(jid));
		return { saved: jid };
	},
};
