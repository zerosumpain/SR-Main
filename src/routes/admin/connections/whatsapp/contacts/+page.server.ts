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
	setGroupMutedUntil,
} from '$lib/integrations/whatsapp/contacts.server';
import { normaliseNumber } from '$lib/integrations/whatsapp/sender';
import { groupThreadPrincipal } from '$lib/integrations/whatsapp/contact-policy';
import { clearChatMemories, deleteChatMemories } from '$lib/integrations/whatsapp/chat-memory.server';
import { isOwnerNumber } from '$lib/config/owner-number';
import { cleanEngineSettings, ENGINE_FEATURES } from '$lib/integrations/whatsapp/group/settings';
import { ENGINE_DEFAULT_PROMPT, GROUND_RULES } from '$lib/integrations/whatsapp/group/prompt';
import { NOTE_KINDS, AGREEMENT_STATUSES, londonLocalToDate } from '$lib/integrations/whatsapp/group/upkeep';
import * as groupStore from '$lib/integrations/whatsapp/group/store.server';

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
	// Each group's own memory, read by its own key only.
	const memory = new Map(
		await Promise.all(
			groups.map(async (g) => {
				const chat = groupThreadPrincipal(g.jid);
				const [notes, agreements, episodes, messages] = await Promise.all([
					groupStore.listNotes(chat).catch(() => []),
					groupStore.listAgreements(chat).catch(() => []),
					groupStore.listEpisodes(chat, 12).catch(() => []),
					groupStore.messageCount(chat).catch(() => 0),
				]);
				return [g.jid, { notes, agreements, episodes, messages }] as const;
			}),
		),
	);
	return {
		capabilities: CAPABILITIES.map(({ id, label, description, minLevel }) => ({ id, label, description, minLevel })),
		engineFeatures: ENGINE_FEATURES,
		engineDefaultPrompt: ENGINE_DEFAULT_PROMPT,
		groundRules: GROUND_RULES,
		noteKinds: NOTE_KINDS,
		agreementStatuses: AGREEMENT_STATUSES,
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
				engine: (() => {
					const e = cleanEngineSettings({
						basePrompt: g.basePrompt,
						humour: g.humour,
						spice: g.spice as 'cheeky',
						roast: g.roast,
						emoji: g.emoji as 'some',
						language: g.language,
						featuresOff: g.featuresOff,
						unpromptedPerWeek: g.unpromptedPerWeek,
						nudges: g.nudges,
						quietStart: g.quietStart,
						quietEnd: g.quietEnd,
						unpromptedPaused: g.unpromptedPaused,
					});
					return { ...e, mutedUntil: g.mutedUntil?.toISOString() ?? null };
				})(),
				memories: (memory.get(g.jid)?.notes ?? []).map((m) => ({ id: m.id, content: m.content, source: m.source, kind: m.kind, subject: m.subject, pinned: m.pinned, createdAt: m.createdAt.toISOString() })),
				agreements: (memory.get(g.jid)?.agreements ?? []).map((a) => ({
					id: a.id,
					what: a.what,
					who: a.who,
					dueAt: a.dueAt?.toISOString() ?? null,
					place: a.place,
					open: a.open,
					status: a.status,
					nudges: a.nudges,
				})),
				episodes: (memory.get(g.jid)?.episodes ?? []).map((e) => ({
					id: e.id,
					startedAt: e.startedAt.toISOString(),
					endedAt: e.endedAt.toISOString(),
					summary: e.summary,
					topics: e.topics,
					mood: e.mood,
					highlights: e.highlights,
					messageCount: e.messageCount,
				})),
				messageCount: memory.get(g.jid)?.messages ?? 0,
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
	/** End a group's "jkai quiet" early. */
	unmuteGroup: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		await setGroupMutedUntil(jid, null);
		return { saved: jid };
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
			engine: cleanEngineSettings({
				basePrompt: text(data, 'basePrompt'),
				humour: Number(text(data, 'humour')),
				spice: text(data, 'spice') as 'cheeky',
				roast: text(data, 'roast'),
				emoji: text(data, 'emoji') as 'some',
				language: text(data, 'language'),
				featuresOff: ENGINE_FEATURES.filter((f) => data.get(`feat_${f.id}`) !== 'on').map((f) => f.id),
				unpromptedPerWeek: Number(text(data, 'unpromptedPerWeek')),
				nudges: data.get('nudges') === 'on',
				quietStart: Number(text(data, 'quietStart')),
				quietEnd: Number(text(data, 'quietEnd')),
				unpromptedPaused: data.get('unpromptedPaused') === 'on',
			}),
		});
		return { saved: jid };
	},
	deleteGroup: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		await deleteGroup(jid);
		// Everything the engine kept for it goes with it: transcript, notes, diary, agreements.
		if (jid.endsWith('@g.us')) await groupStore.clearChat(groupThreadPrincipal(jid));
		return { saved: 'deleted' };
	},
	addMemory: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		const content = text(data, 'content').replace(/\s+/g, ' ').trim();
		if (!content) return fail(400, { error: 'Write the memory first.' });
		const kind = (NOTE_KINDS as readonly string[]).includes(text(data, 'kind')) ? text(data, 'kind') : 'fact';
		await groupStore.addNote(groupThreadPrincipal(jid), {
			kind,
			subject: kind === 'person' ? text(data, 'subject').trim().slice(0, 60) : '',
			content,
			source: 'owner',
		});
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
	pinMemory: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const { jid, id } = groupItem(data);
		if (!jid || !id) return fail(400, { error: 'Unknown memory' });
		await groupStore.updateNote(groupThreadPrincipal(jid), id, { pinned: data.get('pinned') === 'true' });
		return { saved: jid };
	},
	addAgreement: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const jid = text(data, 'jid');
		if (!jid.endsWith('@g.us')) return fail(400, { error: 'Unknown group' });
		const what = text(data, 'what').replace(/\s+/g, ' ').trim().slice(0, 200);
		if (!what) return fail(400, { error: 'Say what was agreed.' });
		await groupStore.addAgreement(groupThreadPrincipal(jid), {
			what,
			who: text(data, 'who').split(',').map((w) => w.trim()).filter(Boolean).slice(0, 8),
			dueAt: londonLocalToDate(text(data, 'due')),
			place: text(data, 'place').trim().slice(0, 120),
			open: text(data, 'open').trim().slice(0, 200),
			source: 'owner',
		});
		return { saved: jid };
	},
	setAgreementStatus: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const { jid, id } = groupItem(data);
		const status = text(data, 'status');
		if (!jid || !id || !(AGREEMENT_STATUSES as readonly string[]).includes(status)) return fail(400, { error: 'Unknown agreement' });
		await groupStore.updateAgreement(groupThreadPrincipal(jid), id, { status });
		return { saved: jid };
	},
	deleteAgreement: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const { jid, id } = groupItem(data);
		if (!jid || !id) return fail(400, { error: 'Unknown agreement' });
		await groupStore.deleteAgreement(groupThreadPrincipal(jid), id);
		return { saved: jid };
	},
	deleteEpisode: async (event) => {
		await ownerOr403(event);
		const data = await event.request.formData();
		const { jid, id } = groupItem(data);
		if (!jid || !id) return fail(400, { error: 'Unknown diary entry' });
		await groupStore.deleteEpisode(groupThreadPrincipal(jid), id);
		return { saved: jid };
	},
};

/** A group and one of its rows, from a form — null parts when malformed. */
function groupItem(data: FormData): { jid: string | null; id: string | null } {
	const jid = text(data, 'jid');
	const id = text(data, 'id');
	return { jid: jid.endsWith('@g.us') ? jid : null, id: /^[0-9a-f-]{36}$/i.test(id) ? id : null };
}
