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
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import type { RecallAgreement, RecallEpisode, RecallNote } from './recall';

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
	kind?: 'text' | 'media' | 'reaction' | 'poll' | 'nudge' | 'blocked';
	waId?: string | null;
	waParticipant?: string | null;
	/** How a jkai row was made (need, memory used, guard verdict). */
	meta?: Record<string, unknown> | null;
	createdAt?: Date;
}

/** A reply the guard refused is kept for the panel only: no read the engine makes ever sees it. */
const sent = () => ne(whatsappGroupMessage.kind, 'blocked');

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
			meta: m.meta ?? null,
			...(m.createdAt ? { createdAt: m.createdAt } : {}),
		})
		.returning();
	return row;
}

/** Put a picture's description into the message that brought it. */
export async function setMessageContent(chat: string, id: string, content: string): Promise<void> {
	assertGroupChat(chat);
	await db.update(whatsappGroupMessage).set({ content: content.slice(0, 8000) }).where(and(eq(whatsappGroupMessage.chat, chat), eq(whatsappGroupMessage.id, id)));
}

/** The latest `n` messages, oldest first. */
export async function recentMessages(chat: string, n: number): Promise<WhatsAppGroupMessage[]> {
	assertGroupChat(chat);
	const rows = await db
		.select()
		.from(whatsappGroupMessage)
		.where(and(eq(whatsappGroupMessage.chat, chat), sent()))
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
				sent(),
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
		.where(and(eq(whatsappGroupMessage.chat, chat), role ? eq(whatsappGroupMessage.role, role) : undefined, ne(whatsappGroupMessage.kind, 'reaction'), sent()))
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
	a: { what: string; who: string[]; dueAt: Date | null; place: string; open: string; kind?: 'plan' | 'bet'; source?: 'auto' | 'owner' },
): Promise<void> {
	assertGroupChat(chat);
	const kind = a.kind ?? 'plan';
	// A bet stays open until it is settled, whatever its stake says.
	await db.insert(whatsappGroupAgreement).values({ chat, ...a, kind, status: kind === 'bet' || a.open ? 'open' : 'settled', source: a.source ?? 'auto' });
}

export async function updateAgreement(
	chat: string,
	id: string,
	patch: Partial<Pick<WhatsAppGroupAgreement, 'what' | 'who' | 'dueAt' | 'place' | 'open' | 'status' | 'outcome' | 'lastNudgedAt' | 'nudges'>>,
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

/** Episodes that ended between two instants, for "on this day". */
export async function episodesEndedBetween(chat: string, from: Date, to: Date): Promise<WhatsAppGroupEpisode[]> {
	assertGroupChat(chat);
	return db
		.select()
		.from(whatsappGroupEpisode)
		.where(and(eq(whatsappGroupEpisode.chat, chat), gte(whatsappGroupEpisode.endedAt, from), lt(whatsappGroupEpisode.endedAt, to)))
		.orderBy(asc(whatsappGroupEpisode.endedAt))
		.limit(50);
}

/** Members' messages since an instant (reactions aside). */
export async function memberCountSince(chat: string, since: Date): Promise<number> {
	assertGroupChat(chat);
	const [row] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(whatsappGroupMessage)
		.where(and(eq(whatsappGroupMessage.chat, chat), eq(whatsappGroupMessage.role, 'member'), ne(whatsappGroupMessage.kind, 'reaction'), gte(whatsappGroupMessage.createdAt, since)))
		.limit(1);
	return row?.n ?? 0;
}

/** Members' messages since an instant, oldest first: who, when and a short slice of what (superlatives). */
export async function memberRowsSince(chat: string, since: Date, limit = 4000) {
	assertGroupChat(chat);
	return db
		.select({
			role: whatsappGroupMessage.role,
			speaker: whatsappGroupMessage.speaker,
			content: sql<string>`left(${whatsappGroupMessage.content}, 1200)`,
			createdAt: whatsappGroupMessage.createdAt,
			kind: whatsappGroupMessage.kind,
		})
		.from(whatsappGroupMessage)
		.where(and(eq(whatsappGroupMessage.chat, chat), eq(whatsappGroupMessage.role, 'member'), ne(whatsappGroupMessage.kind, 'reaction'), gte(whatsappGroupMessage.createdAt, since)))
		.orderBy(asc(whatsappGroupMessage.createdAt))
		.limit(limit);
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

/** How many diary entries recall chooses from. */
const RECALL_EPISODES = 60;

/**
 * Everything recall may choose from for one group: its notes, live
 * agreements and latest diary entries. Which of it a reply sees is decided
 * by ./recall (pure), from what is being talked about now.
 */
export async function loadMemorySources(chat: string): Promise<{ notes: RecallNote[]; agreements: RecallAgreement[]; episodes: RecallEpisode[] }> {
	assertGroupChat(chat);
	const [notes, agreements, episodes] = await Promise.all([listNotes(chat), listAgreements(chat, { live: true }), listEpisodes(chat, RECALL_EPISODES)]);
	return {
		notes: notes.map((n) => ({ id: n.id, kind: n.kind, subject: n.subject, content: n.content, pinned: n.pinned, createdAt: n.createdAt })),
		agreements: agreements.map((a) => ({ what: a.what, who: a.who, dueAt: a.dueAt, place: a.place, open: a.open, status: a.status, kind: a.kind, createdAt: a.createdAt })),
		episodes: episodes.map((e) => ({ id: e.id, endedAt: e.endedAt, summary: e.summary, topics: e.topics, highlights: e.highlights })),
	};
}

// ── the panel's logs ─────────────────────────────────────────────────────

/** jkai's latest rows in this group, sent or refused, newest first — what it said and how. */
export async function recentJkaiRows(chat: string, n: number): Promise<WhatsAppGroupMessage[]> {
	assertGroupChat(chat);
	return db
		.select()
		.from(whatsappGroupMessage)
		.where(and(eq(whatsappGroupMessage.chat, chat), eq(whatsappGroupMessage.role, 'jkai'), ne(whatsappGroupMessage.kind, 'reaction')))
		.orderBy(desc(whatsappGroupMessage.createdAt))
		.limit(n);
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
	const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(whatsappGroupMessage).where(and(eq(whatsappGroupMessage.chat, chat), sent()));
	return row?.n ?? 0;
}
