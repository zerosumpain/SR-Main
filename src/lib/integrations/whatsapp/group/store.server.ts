/**
 * The group engine's storage. Every function takes ONE chat key (`u_wag-<id>`)
 * and reads or writes only that chat's rows: transcript, notes, diary,
 * agreements and the unprompted-message log. Nothing outside the engine and
 * the contacts panel reads these tables.
 */
import { db } from '$lib/db';
import {
	whatsappChatMemory,
	whatsappGroupAgreement,
	whatsappGroupEpisode,
	whatsappGroupMessage,
	whatsappGroupNudge,
	type WhatsAppGroupAgreement,
	type WhatsAppGroupEpisode,
	type WhatsAppGroupMessage,
} from '$lib/db/schema';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { PromptMemory } from './prompt';

const GROUP_CHAT = /^u_wag-[A-Za-z0-9_-]{1,60}$/;

/** A malformed key must never become a wildcard or another chat's key. */
export function assertGroupChat(chat: string): void {
	if (!GROUP_CHAT.test(chat)) throw new Error(`not a group chat key: ${chat}`);
}

export interface NewMessage {
	role: 'member' | 'jkai';
	speaker?: string;
	number?: string | null;
	content: string;
	kind?: 'text' | 'media' | 'reaction' | 'poll' | 'nudge';
	waId?: string | null;
	waParticipant?: string | null;
	createdAt?: Date;
}

export async function appendMessage(chat: string, m: NewMessage): Promise<WhatsAppGroupMessage> {
	assertGroupChat(chat);
	const [row] = await db
		.insert(whatsappGroupMessage)
		.values({
			chat,
			role: m.role,
			speaker: (m.speaker ?? '').slice(0, 120),
			number: m.number ?? null,
			content: m.content.slice(0, 8000),
			kind: m.kind ?? 'text',
			waId: m.waId ?? null,
			waParticipant: m.waParticipant ?? null,
			...(m.createdAt ? { createdAt: m.createdAt } : {}),
		})
		.returning();
	return row;
}

/** The latest `n` messages, oldest first. */
export async function recentMessages(chat: string, n: number): Promise<WhatsAppGroupMessage[]> {
	assertGroupChat(chat);
	const rows = await db
		.select()
		.from(whatsappGroupMessage)
		.where(eq(whatsappGroupMessage.chat, chat))
		.orderBy(desc(whatsappGroupMessage.createdAt))
		.limit(n);
	return rows.reverse();
}

export async function messagesBetween(chat: string, after: Date | null, until: Date): Promise<WhatsAppGroupMessage[]> {
	assertGroupChat(chat);
	return db
		.select()
		.from(whatsappGroupMessage)
		.where(
			and(
				eq(whatsappGroupMessage.chat, chat),
				after ? gt(whatsappGroupMessage.createdAt, after) : undefined,
				lt(whatsappGroupMessage.createdAt, until),
			),
		)
		.orderBy(asc(whatsappGroupMessage.createdAt))
		.limit(400);
}

export async function lastMessageAt(chat: string, role?: 'member' | 'jkai'): Promise<Date | null> {
	assertGroupChat(chat);
	const [row] = await db
		.select({ at: whatsappGroupMessage.createdAt })
		.from(whatsappGroupMessage)
		.where(and(eq(whatsappGroupMessage.chat, chat), role ? eq(whatsappGroupMessage.role, role) : undefined, ne(whatsappGroupMessage.kind, 'reaction')))
		.orderBy(desc(whatsappGroupMessage.createdAt))
		.limit(1);
	return row?.at ?? null;
}

// ── notes ────────────────────────────────────────────────────────────────

export async function listNotes(chat: string) {
	assertGroupChat(chat);
	return db.select().from(whatsappChatMemory).where(eq(whatsappChatMemory.chat, chat)).orderBy(asc(whatsappChatMemory.createdAt));
}

export async function addNote(chat: string, n: { kind: string; subject?: string; content: string; source?: 'auto' | 'owner'; pinned?: boolean }): Promise<void> {
	assertGroupChat(chat);
	await db.insert(whatsappChatMemory).values({ chat, kind: n.kind, subject: n.subject ?? '', content: n.content.slice(0, 300), source: n.source ?? 'auto', pinned: n.pinned ?? false });
}

export async function updateNote(chat: string, id: string, patch: { content?: string; pinned?: boolean; kind?: string; subject?: string }): Promise<void> {
	assertGroupChat(chat);
	await db.update(whatsappChatMemory).set({ ...patch, updatedAt: new Date() }).where(and(eq(whatsappChatMemory.chat, chat), eq(whatsappChatMemory.id, id)));
}

export async function deleteNotes(chat: string, ids: string[]): Promise<void> {
	assertGroupChat(chat);
	if (!ids.length) return;
	await db.delete(whatsappChatMemory).where(and(eq(whatsappChatMemory.chat, chat), inArray(whatsappChatMemory.id, ids)));
}

// ── diary ────────────────────────────────────────────────────────────────

export async function lastEpisodeEnd(chat: string): Promise<Date | null> {
	assertGroupChat(chat);
	const [row] = await db
		.select({ at: whatsappGroupEpisode.endedAt })
		.from(whatsappGroupEpisode)
		.where(eq(whatsappGroupEpisode.chat, chat))
		.orderBy(desc(whatsappGroupEpisode.endedAt))
		.limit(1);
	return row?.at ?? null;
}

export async function addEpisode(
	chat: string,
	e: { startedAt: Date; endedAt: Date; summary: string; topics: string[]; mood: string; highlights: string[]; messageCount: number },
): Promise<void> {
	assertGroupChat(chat);
	await db.insert(whatsappGroupEpisode).values({ chat, ...e });
}

export async function listEpisodes(chat: string, limit = 50): Promise<WhatsAppGroupEpisode[]> {
	assertGroupChat(chat);
	return db.select().from(whatsappGroupEpisode).where(eq(whatsappGroupEpisode.chat, chat)).orderBy(desc(whatsappGroupEpisode.endedAt)).limit(limit);
}

export async function deleteEpisode(chat: string, id: string): Promise<void> {
	assertGroupChat(chat);
	await db.delete(whatsappGroupEpisode).where(and(eq(whatsappGroupEpisode.chat, chat), eq(whatsappGroupEpisode.id, id)));
}

/** Words worth matching an older diary entry on (4+ letters, not filler). */
export function keywords(text: string): string[] {
	const stop = new Set(['that', 'this', 'with', 'what', 'when', 'have', 'from', 'your', 'about', 'there', 'would', 'could', 'should', 'jkai', 'just', 'like', 'they', 'them', 'were', 'will', 'been', 'into', 'than', 'then', 'some', 'more', 'know', 'think']);
	return [...new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !stop.has(w)))].slice(0, 8);
}

/** Older diary entries mentioning words from the message (beyond the latest few). */
async function relevantEpisodes(chat: string, text: string, skipIds: string[]): Promise<WhatsAppGroupEpisode[]> {
	const words = keywords(text);
	if (!words.length) return [];
	const conds = words.map((w) => sql`(${whatsappGroupEpisode.summary} ILIKE ${'%' + w + '%'} OR ${whatsappGroupEpisode.topics}::text ILIKE ${'%' + w + '%'})`);
	const rows = await db
		.select()
		.from(whatsappGroupEpisode)
		.where(and(eq(whatsappGroupEpisode.chat, chat), or(...conds)))
		.orderBy(desc(whatsappGroupEpisode.endedAt))
		.limit(6);
	return rows.filter((r) => !skipIds.includes(r.id)).slice(0, 2);
}

// ── agreements ───────────────────────────────────────────────────────────

export async function listAgreements(chat: string, opts: { live?: boolean } = {}): Promise<WhatsAppGroupAgreement[]> {
	assertGroupChat(chat);
	return db
		.select()
		.from(whatsappGroupAgreement)
		.where(and(eq(whatsappGroupAgreement.chat, chat), opts.live ? inArray(whatsappGroupAgreement.status, ['open', 'settled']) : undefined))
		.orderBy(asc(whatsappGroupAgreement.createdAt));
}

export async function addAgreement(
	chat: string,
	a: { what: string; who: string[]; dueAt: Date | null; place: string; open: string; source?: 'auto' | 'owner' },
): Promise<void> {
	assertGroupChat(chat);
	await db.insert(whatsappGroupAgreement).values({ chat, ...a, status: a.open ? 'open' : 'settled', source: a.source ?? 'auto' });
}

export async function updateAgreement(
	chat: string,
	id: string,
	patch: Partial<Pick<WhatsAppGroupAgreement, 'what' | 'who' | 'dueAt' | 'place' | 'open' | 'status' | 'lastNudgedAt' | 'nudges'>>,
): Promise<void> {
	assertGroupChat(chat);
	await db
		.update(whatsappGroupAgreement)
		.set({ ...patch, updatedAt: new Date() })
		.where(and(eq(whatsappGroupAgreement.chat, chat), eq(whatsappGroupAgreement.id, id)));
}

export async function deleteAgreement(chat: string, id: string): Promise<void> {
	assertGroupChat(chat);
	await db.delete(whatsappGroupAgreement).where(and(eq(whatsappGroupAgreement.chat, chat), eq(whatsappGroupAgreement.id, id)));
}

// ── unprompted log ───────────────────────────────────────────────────────

export async function recordNudge(chat: string, n: { kind: string; refId?: string | null; content: string }): Promise<void> {
	assertGroupChat(chat);
	await db.insert(whatsappGroupNudge).values({ chat, kind: n.kind, refId: n.refId ?? null, content: n.content.slice(0, 4000) });
}

export async function recentNudges(chat: string, now: Date) {
	assertGroupChat(chat);
	return db
		.select()
		.from(whatsappGroupNudge)
		.where(and(eq(whatsappGroupNudge.chat, chat), gte(whatsappGroupNudge.sentAt, new Date(now.getTime() - 30 * 86_400_000))))
		.orderBy(desc(whatsappGroupNudge.sentAt));
}

/** A member spoke: every unanswered unprompted message before now has been answered. */
export async function markNudgesAnswered(chat: string, at: Date): Promise<void> {
	assertGroupChat(chat);
	await db
		.update(whatsappGroupNudge)
		.set({ answeredAt: at })
		.where(and(eq(whatsappGroupNudge.chat, chat), isNull(whatsappGroupNudge.answeredAt), lt(whatsappGroupNudge.sentAt, at)));
}

export async function episodesSince(chat: string, since: Date): Promise<number> {
	assertGroupChat(chat);
	const [row] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(whatsappGroupEpisode)
		.where(and(eq(whatsappGroupEpisode.chat, chat), gte(whatsappGroupEpisode.endedAt, since)));
	return row?.n ?? 0;
}

// ── the memory a turn sees ───────────────────────────────────────────────

/** Everything the group's prompt carries from memory, for a reply to `text`. */
export async function loadPromptMemory(chat: string, text: string): Promise<PromptMemory> {
	assertGroupChat(chat);
	const [notes, agreements, latest] = await Promise.all([listNotes(chat), listAgreements(chat, { live: true }), listEpisodes(chat, 3)]);
	const older = await relevantEpisodes(chat, text, latest.map((e) => e.id)).catch(() => []);
	const unpinned = notes.filter((n) => !n.pinned);
	return {
		pinned: notes.filter((n) => n.pinned).map((n) => (n.subject ? `${n.subject}: ${n.content}` : n.content)),
		people: unpinned.filter((n) => n.kind === 'person').map((n) => ({ subject: n.subject || 'someone', content: n.content })),
		jokes: unpinned.filter((n) => n.kind === 'joke').slice(-5).map((n) => n.content),
		quotes: unpinned.filter((n) => n.kind === 'quote').slice(-5).map((n) => n.content),
		facts: unpinned.filter((n) => n.kind === 'fact').map((n) => n.content),
		agreements: agreements.map((a) => ({ what: a.what, who: a.who, dueAt: a.dueAt, place: a.place, open: a.open, status: a.status })),
		episodes: [...older.reverse(), ...latest.reverse()].map((e) => ({ endedAt: e.endedAt, summary: e.summary, topics: e.topics })),
	};
}

/** Everything the engine keeps for one group, gone (the group was forgotten on the panel). */
export async function clearChat(chat: string): Promise<void> {
	assertGroupChat(chat);
	await db.delete(whatsappGroupMessage).where(eq(whatsappGroupMessage.chat, chat));
	await db.delete(whatsappGroupEpisode).where(eq(whatsappGroupEpisode.chat, chat));
	await db.delete(whatsappGroupAgreement).where(eq(whatsappGroupAgreement.chat, chat));
	await db.delete(whatsappGroupNudge).where(eq(whatsappGroupNudge.chat, chat));
	await db.delete(whatsappChatMemory).where(eq(whatsappChatMemory.chat, chat));
}

export async function messageCount(chat: string): Promise<number> {
	assertGroupChat(chat);
	const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(whatsappGroupMessage).where(eq(whatsappGroupMessage.chat, chat));
	return row?.n ?? 0;
}
