/**
 * The WhatsApp contacts and groups John has configured
 * (/admin/connections/whatsapp/contacts), read by the session-owning process
 * on every inbound message, and the "seen" bookkeeping that puts a new group
 * or an unknown group member on that page for him to name and tier.
 *
 * Reads are cached briefly: the panel saves in the web process and the
 * WhatsApp worker is another process, so a change reaches the worker within
 * CACHE_MS without any reload plumbing.
 */
import { db } from '$lib/db';
import { whatsappContact, whatsappGroup } from '$lib/db/schema';
import { eq, sql } from 'drizzle-orm';
import {
	cleanOverrides,
	cleanTriggers,
	DEFAULT_CHIME_COOLDOWN_MINUTES,
	DEFAULT_FOLLOW_ON_MINUTES,
	isEngagement,
	isFollowOn,
	isLevel,
	isReplyLength,
	isTier,
	type FollowOn,
	type ReplyLength,
	type ContactPolicy,
	type GroupPolicy,
	type GroupEngineSettings,
} from './contact-policy';
import { normaliseNumber } from './sender';
import { cleanEngineSettings } from './group/settings';
import { cleanTuning } from './group/tuning';

const CACHE_MS = 10_000;
/** Seen-at stamps are written at most this often per row. */
const SEEN_WRITE_MS = 10 * 60_000;

let cache: { at: number; contacts: Map<string, ContactPolicy>; groups: Map<string, GroupPolicy> } | null = null;
const lastSeenWrite = new Map<string, number>();

export function invalidateWhatsAppContacts(): void {
	cache = null;
}

async function load(): Promise<NonNullable<typeof cache>> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache;
	const [contactRows, groupRows] = await Promise.all([db.select().from(whatsappContact), db.select().from(whatsappGroup)]);
	const contacts = new Map<string, ContactPolicy>();
	for (const r of contactRows) {
		contacts.set(r.number, {
			number: r.number,
			alias: r.alias,
			tier: isTier(r.tier) ? r.tier : 'blocked',
			capabilities: cleanOverrides(r.capabilities),
			neverShare: r.neverShare,
			persona: r.persona,
			instructions: r.instructions,
			replyLength: isReplyLength(r.replyLength) ? r.replyLength : 'normal',
			readOnly: r.readOnly,
		});
	}
	const groups = new Map<string, GroupPolicy>();
	for (const r of groupRows) {
		groups.set(r.jid, {
			jid: r.jid,
			name: r.name,
			enabled: r.enabled,
			engagement: isEngagement(r.engagement) ? r.engagement : 'addressed',
			// Unreadable → the lower level, never the higher.
			ceiling: isLevel(r.ceiling) ? r.ceiling : 'guest',
			capabilities: cleanOverrides(r.capabilities),
			triggers: cleanTriggers(r.triggers),
			neverShare: r.neverShare,
			persona: r.persona,
			memory: r.memory,
			instructions: r.instructions,
			replyLength: isReplyLength(r.replyLength) ? r.replyLength : 'normal',
			readOnly: r.readOnly,
			followOn: isFollowOn(r.followOn) ? r.followOn : 'anyone',
			followOnMinutes: r.followOnMinutes,
			chimeCooldownMinutes: r.chimeCooldownMinutes,
			engine: {
				basePrompt: r.basePrompt,
				humour: r.humour,
				spice: r.spice as GroupEngineSettings['spice'],
				roast: r.roast,
				emoji: r.emoji as GroupEngineSettings['emoji'],
				language: r.language,
				featuresOff: Array.isArray(r.featuresOff) ? r.featuresOff : [],
				unpromptedPerWeek: r.unpromptedPerWeek,
				nudges: r.nudges,
				quietStart: r.quietStart,
				quietEnd: r.quietEnd,
				mutedUntil: r.mutedUntil,
				unpromptedPaused: r.unpromptedPaused,
			},
			tuning: r.tuning,
			diaryUpTo: r.diaryUpTo,
		});
	}
	cache = { at: Date.now(), contacts, groups };
	return cache;
}

export async function getContact(number: string): Promise<ContactPolicy | null> {
	return (await load()).contacts.get(normaliseNumber(number)) ?? null;
}

export async function getGroup(jid: string): Promise<GroupPolicy | null> {
	return (await load()).groups.get(jid) ?? null;
}

function due(key: string): boolean {
	const now = Date.now();
	if (now - (lastSeenWrite.get(key) ?? 0) < SEEN_WRITE_MS) return false;
	lastSeenWrite.set(key, now);
	return true;
}

/** A group jkai is in: listed (disabled) the first time, its name kept current. */
export async function noteGroupSeen(jid: string, name: string | null | undefined): Promise<void> {
	if (!due(`g:${jid}`)) return;
	const clean = (name ?? '').trim().slice(0, 120);
	try {
		await db
			.insert(whatsappGroup)
			.values({ jid, name: clean, lastSeenAt: new Date() })
			.onConflictDoUpdate({
				target: whatsappGroup.jid,
				set: { lastSeenAt: new Date(), ...(clean ? { name: clean } : {}) },
			});
		invalidateWhatsAppContacts();
	} catch (err) {
		console.warn('[whatsapp] could not record group:', err instanceof Error ? err.message : err);
	}
}

/** Someone who wrote in a group: listed as 'unlisted' the first time, never re-tiered. */
export async function noteParticipantSeen(number: string, pushName: string | null | undefined, groupJid: string): Promise<void> {
	const n = normaliseNumber(number);
	if (!n || !due(`c:${n}`)) return;
	const push = (pushName ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 60) || null;
	try {
		await db
			.insert(whatsappContact)
			.values({ number: n, tier: 'unlisted', pushName: push, lastSeenAt: new Date(), lastSeenGroup: groupJid })
			.onConflictDoUpdate({
				target: whatsappContact.number,
				set: { lastSeenAt: new Date(), lastSeenGroup: groupJid, ...(push ? { pushName: push } : {}) },
			});
		invalidateWhatsAppContacts();
	} catch (err) {
		console.warn('[whatsapp] could not record group member:', err instanceof Error ? err.message : err);
	}
}

// ── Panel writes ────────────────────────────────────────────────────────────

export async function listContactsAndGroups() {
	const [contacts, groups] = await Promise.all([
		db.select().from(whatsappContact).orderBy(sql`${whatsappContact.alias} = ''`, whatsappContact.alias, whatsappContact.number),
		db.select().from(whatsappGroup).orderBy(sql`${whatsappGroup.lastSeenAt} desc nulls last`),
	]);
	return { contacts, groups };
}

export async function saveContact(input: ContactPolicy & { isNew?: boolean }): Promise<void> {
	const number = normaliseNumber(input.number);
	if (!number) throw new Error('A phone number is required');
	const values = {
		alias: input.alias.trim().slice(0, 60),
		tier: input.tier,
		capabilities: cleanOverrides(input.capabilities),
		neverShare: input.neverShare.trim().slice(0, 2000),
		persona: (input.persona ?? '').trim().slice(0, 2000),
		instructions: (input.instructions ?? '').trim().slice(0, 4000),
		replyLength: (input.replyLength ?? 'normal') as ReplyLength,
		readOnly: input.readOnly === true,
		updatedAt: new Date(),
	};
	await db.insert(whatsappContact).values({ number, ...values }).onConflictDoUpdate({ target: whatsappContact.number, set: values });
	invalidateWhatsAppContacts();
}

export async function deleteContact(number: string): Promise<void> {
	await db.delete(whatsappContact).where(eq(whatsappContact.number, normaliseNumber(number)));
	invalidateWhatsAppContacts();
}

export async function saveGroup(input: Omit<GroupPolicy, 'name'> & { name?: string }): Promise<void> {
	await db
		.update(whatsappGroup)
		.set({
			...(input.name !== undefined ? { name: input.name.trim().slice(0, 120) } : {}),
			enabled: input.enabled,
			engagement: input.engagement,
			ceiling: input.ceiling,
			capabilities: cleanOverrides(input.capabilities),
			triggers: cleanTriggers(input.triggers),
			neverShare: input.neverShare.trim().slice(0, 2000),
			persona: (input.persona ?? '').trim().slice(0, 2000),
			memory: input.memory ?? true,
			instructions: (input.instructions ?? '').trim().slice(0, 4000),
			replyLength: (input.replyLength ?? 'normal') as ReplyLength,
			readOnly: input.readOnly === true,
			followOn: (input.followOn ?? 'anyone') as FollowOn,
			followOnMinutes: clampMinutes(input.followOnMinutes, DEFAULT_FOLLOW_ON_MINUTES, 30),
			chimeCooldownMinutes: clampMinutes(input.chimeCooldownMinutes, DEFAULT_CHIME_COOLDOWN_MINUTES, 240),
			...(input.engine ? engineColumns(cleanEngineSettings(input.engine)) : {}),
			...(input.tuning !== undefined ? { tuning: cleanTuning(input.tuning) as unknown as Record<string, unknown> } : {}),
			updatedAt: new Date(),
		})
		.where(eq(whatsappGroup.jid, input.jid));
	invalidateWhatsAppContacts();
}

function clampMinutes(v: number | undefined, fallback: number, max: number): number {
	return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : fallback;
}

export async function deleteGroup(jid: string): Promise<void> {
	await db.delete(whatsappGroup).where(eq(whatsappGroup.jid, jid));
	invalidateWhatsAppContacts();
}

/** The group row's engine columns from clean settings (muting is set by the engine, not the panel). */
function engineColumns(e: GroupEngineSettings) {
	return {
		basePrompt: e.basePrompt,
		humour: e.humour,
		spice: e.spice,
		roast: e.roast,
		emoji: e.emoji,
		language: e.language,
		featuresOff: e.featuresOff,
		unpromptedPerWeek: e.unpromptedPerWeek,
		nudges: e.nudges,
		quietStart: e.quietStart,
		quietEnd: e.quietEnd,
		unpromptedPaused: e.unpromptedPaused,
	};
}

/** Mute or unmute a group ("jkai quiet"). */
export async function setGroupMutedUntil(jid: string, until: Date | null): Promise<void> {
	await db.update(whatsappGroup).set({ mutedUntil: until, updatedAt: new Date() }).where(eq(whatsappGroup.jid, jid));
	invalidateWhatsAppContacts();
}

/**
 * "jkai stop nudging" / "jkai nudge again", said in the group. Only a pause
 * flag: the group can quieten jkai, never turn on more than John set.
 */
export async function setGroupUnprompted(jid: string, on: boolean): Promise<void> {
	await db.update(whatsappGroup).set({ unpromptedPaused: !on, updatedAt: new Date() }).where(eq(whatsappGroup.jid, jid));
	invalidateWhatsAppContacts();
}

/** The group engine wrote (or tried to write) its diary up to here. */
export async function setGroupDiaryUpTo(jid: string, at: Date): Promise<void> {
	await db.update(whatsappGroup).set({ diaryUpTo: at }).where(eq(whatsappGroup.jid, jid));
	invalidateWhatsAppContacts();
}

/** Every group's policy (cached like getGroup), for the group engine's scheduler. */
export async function listGroupPolicies(): Promise<GroupPolicy[]> {
	return [...(await load()).groups.values()];
}
