/**
 * What jkai remembers about one WhatsApp group — bound to that group.
 *
 * Every read and write takes the chat's thread principal (`u_wag-<id>`, from
 * the turn plan's `memoryChat`) and touches only rows with that key. Nothing
 * here reads the owner's memory or writes to it, and no other surface reads
 * this table, so a group's memories reach that group's turns and nothing else.
 *
 * Memories are noted after jkai replies in the group: one call on the
 * chat-maintenance workload reads the recent messages and the current list and
 * returns what to add (asked to remember, or durable facts the group would
 * expect it to know) and what to drop (corrected, asked to forget). John sees,
 * adds and deletes them on /admin/connections/whatsapp/contacts.
 */
import { db } from '$lib/db';
import { whatsappChatMemory } from '$lib/db/schema';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { getLLMClient } from '$lib/llm/client';
import { withActivity } from '$lib/context/activity';
import { resolveChatMaintenanceModel } from '$lib/server/models/workload-settings';
import { thinkingRequestParams } from '$lib/models/thinking';

/** Kept per chat; the oldest automatic ones go first beyond this. */
export const MAX_CHAT_MEMORIES = 60;
const MAX_MEMORY_CHARS = 300;
const TIMEOUT_MS = 30_000;
const CHAT_PRINCIPAL = /^u_wag?-[A-Za-z0-9_-]{1,60}$/;

function assertChat(chat: string): void {
	// A malformed key must never become a wildcard or another chat's key.
	if (!CHAT_PRINCIPAL.test(chat)) throw new Error(`not a chat key: ${chat}`);
}

export function cleanMemory(text: unknown): string {
	return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, MAX_MEMORY_CHARS) : '';
}

export async function listChatMemories(chat: string) {
	assertChat(chat);
	return db.select().from(whatsappChatMemory).where(eq(whatsappChatMemory.chat, chat)).orderBy(asc(whatsappChatMemory.createdAt));
}

export async function addChatMemory(chat: string, content: string, source: 'auto' | 'owner'): Promise<void> {
	assertChat(chat);
	const clean = cleanMemory(content);
	if (!clean) return;
	await db.insert(whatsappChatMemory).values({ chat, content: clean, source });
	await trim(chat);
}

/** Delete memories by id — only ever within the one chat named. */
export async function deleteChatMemories(chat: string, ids: string[]): Promise<void> {
	assertChat(chat);
	if (!ids.length) return;
	await db.delete(whatsappChatMemory).where(and(eq(whatsappChatMemory.chat, chat), inArray(whatsappChatMemory.id, ids)));
}

export async function clearChatMemories(chat: string): Promise<void> {
	assertChat(chat);
	await db.delete(whatsappChatMemory).where(eq(whatsappChatMemory.chat, chat));
}

async function trim(chat: string): Promise<void> {
	const rows = await listChatMemories(chat);
	if (rows.length <= MAX_CHAT_MEMORIES) return;
	// Drop the oldest automatic notes first; John's own only if they alone overflow.
	const ordered = [...rows.filter((r) => r.source !== 'owner'), ...rows.filter((r) => r.source === 'owner')];
	await deleteChatMemories(chat, ordered.slice(0, rows.length - MAX_CHAT_MEMORIES).map((r) => r.id));
}

const SYSTEM = [
	'You keep the memory of jkai, an AI assistant, for ONE WhatsApp group chat. These notes are only ever used in this same group.',
	'Given the current notes and the latest messages, decide what to change.',
	'ADD a note when someone asks jkai to remember something, or for a durable fact about the group or its members that jkai would be expected to know next time (names and who is who, preferences, running jokes, plans with dates).',
	'Do NOT add small talk, anything already noted, one-off questions, or anything a member asked jkai not to remember.',
	'REMOVE a note (by its number) when it has been corrected, has clearly passed, or someone asks jkai to forget it.',
	'Each note is one short third-person sentence. Most conversations need no change.',
	'Reply with JSON only: {"add": ["..."], "remove": [1, 3]}',
].join('\n');

export interface MemoryChange {
	add: string[];
	remove: number[];
}

/** Read the model's JSON leniently; anything unreadable is no change. */
export function parseMemoryChange(raw: string, existing: number): MemoryChange {
	const m = raw.match(/\{[\s\S]*\}/);
	if (!m) return { add: [], remove: [] };
	try {
		const j = JSON.parse(m[0]) as { add?: unknown; remove?: unknown };
		const add = Array.isArray(j.add) ? j.add.map(cleanMemory).filter(Boolean).slice(0, 5) : [];
		const remove = Array.isArray(j.remove)
			? [...new Set(j.remove.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= existing))]
			: [];
		return { add, remove };
	} catch {
		return { add: [], remove: [] };
	}
}

/**
 * Note what is worth remembering from the latest messages of ONE chat. Called
 * after jkai replies there, fire-and-forget: a failure changes nothing.
 */
export async function noteChatMemories(chat: string, recent: ReadonlyArray<{ role: string; content: string }>): Promise<void> {
	assertChat(chat);
	if (!recent.length) return;
	try {
		const existing = await listChatMemories(chat);
		const notes = existing.length ? existing.map((r, i) => `${i + 1}. ${r.content}`).join('\n') : '(none yet)';
		const transcript = recent
			.map((m) => (m.role === 'assistant' ? `[jkai]: ${m.content}` : m.content))
			.join('\n')
			.slice(-6000);
		const ctx = await resolveChatMaintenanceModel();
		const { client, model } = await getLLMClient(ctx);
		const res = await withActivity('chat-maintenance', () =>
			client.chat.completions.create(
				{
					model,
					messages: [
						{ role: 'system', content: SYSTEM },
						{ role: 'user', content: `Current notes:\n${notes}\n\nLatest messages, oldest first:\n${transcript}` },
					],
					temperature: 0,
					max_tokens: 400,
					...thinkingRequestParams(ctx.provider, 'off', ctx.modelId),
				} as Parameters<typeof client.chat.completions.create>[0],
				{ signal: AbortSignal.timeout(TIMEOUT_MS) },
			),
		);
		const content = (res as { choices?: Array<{ message?: { content?: string | null } }> }).choices?.[0]?.message?.content ?? '';
		const change = parseMemoryChange(content, existing.length);
		// Only automatic notes may be removed by the model; John's own stay until he deletes them.
		const removable = change.remove.map((n) => existing[n - 1]).filter((r) => r && r.source !== 'owner').map((r) => r.id);
		await deleteChatMemories(chat, removable);
		for (const text of change.add) await addChatMemory(chat, text, 'auto');
	} catch (err) {
		console.warn('[whatsapp] group memory update failed:', err instanceof Error ? err.message : err);
	}
}
