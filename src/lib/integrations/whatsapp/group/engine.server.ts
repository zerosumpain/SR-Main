/**
 * The WhatsApp group engine — how jkai lives in a group, entirely apart from
 * jkai itself.
 *
 * A group turn here never calls SR-Jkai-Core, never offers a tool from the
 * jkai registry, never reads the owner's memory, graph or files, and never
 * writes a jkai conversation. It has its own prompt (./prompt), its own model
 * route (OpenRouter only, ./llm.server), its own storage keyed by the chat
 * (./store.server) and one outside call: the site's web-search balancer, when
 * the group allows search. `group-boundary.test.ts` fails CI if any of that
 * stops being true.
 *
 * Spec: docs/superpowers/specs/2026-12-15-whatsapp-group-engine.md
 */
import type { GroupPolicy } from '../contact-policy';
import { groupThreadPrincipal } from '../contact-policy';
import type { WhatsAppInboundMessage, WhatsAppSendResult } from '../types';
import { setGroupDiaryUpTo, setGroupMutedUntil, setGroupUnprompted } from '../contacts.server';
import { cleanEngineSettings, hasFeature, type GroupEngineSettings } from './settings';
import { cleanTermList, cleanTuning, type GroupTuning } from './tuning';
import { touchesTopic } from './recall';
import { buildSystemPrompt, londonDue, londonTime, renderTranscript, replyUserMessage, GROUND_RULES, ENGINE_DEFAULT_PROMPT, type TranscriptRow } from './prompt';
import { composeTurn, groupLabel, memoryOn, type Composed } from './compose';
import { checkOutbound, GUARD_REASONS, type GuardContext, type GuardVerdict } from './guard';
import { COMMAND_TEMPLATE, muteSpell, parseAction, parseCommand, type EngineAction } from './action';
import { decideUnprompted, splitStretches, type Unprompted } from './schedule';
import { parseUpkeep, upkeepSystem } from './upkeep';
import { tpl } from './templates';
import { anniversaryEpisode, pickInterest, weekSuperlatives } from './fun';
import { groupCompletion } from './llm.server';
import { describePicture, PictureShelf, preparePicture } from './look.server';
import * as store from './store.server';

/** Notes kept per group; the oldest automatic, unpinned ones go first. */
export const MAX_GROUP_NOTES = 150;
/** Diary entries written per scheduler pass, at most. */
const MAX_EPISODES_PER_TICK = 3;
/** Member messages between memory upkeeps while a chat is running. */
export const LEARN_EVERY = 12;

export interface GroupIO {
	send(jid: string, text: string): Promise<WhatsAppSendResult>;
	react?(jid: string, target: { id: string; participant?: string }, emoji: string): Promise<WhatsAppSendResult>;
	poll?(jid: string, poll: { question: string; options: string[]; multi?: boolean }): Promise<WhatsAppSendResult>;
	typing?(jid: string): Promise<void>;
	/** The pause before each follow-up message (tests set 0). */
	followGapMs?: number;
	typingDone?(jid: string): Promise<void>;
}

export interface ReplyContext {
	speaker: string;
	speakerReadOnly: boolean;
	/** The speaker's own never-mention list (a contact's, never John's). */
	speakerNeverShare?: string;
	/** The message being answered, for a reaction. */
	target?: { id: string; participant?: string } | null;
	/** The message that one replies to: it may be a picture. */
	quotedId?: string;
}

export { groupLabel };

/** What a jkai row records about how it was made (whatsapp_group_message.meta). */
interface TurnMeta {
	need?: string | null;
	memory?: { notesUsed: number; notes: number; episodesUsed: number } | null;
	topics?: string[];
	searched?: boolean;
	/** How many pictures it was looking at. */
	pictures?: number;
	/** A game round (a quiz on the group): the next reply stays in the game. */
	game?: boolean;
	guard: 'passed' | 'rewritten' | 'blocked';
	reasons?: string[];
	detail?: string[];
	unprompted?: string;
}

function memoryMeta(c: Composed): TurnMeta['memory'] {
	return c.recall ? { notesUsed: c.recall.counts.notesUsed, notes: c.recall.counts.notes, episodesUsed: c.recall.counts.episodesUsed } : null;
}

/** The longest a reply waits for a picture to be described; it sees the picture itself either way. */
const LOOK_WAIT_MS = 20_000;
/** A picture this many messages back is still part of the conversation. */
const PICTURE_ROWS = 6;

/** The pause before a follow-up message. */
const FOLLOW_GAP_MS = 2500;

/** Everything the action would send as text, for the guard. */
function outboundText(a: EngineAction): string {
	return [a.reply ?? '', ...(a.more ?? []), a.poll ? `${a.poll.question}\n${a.poll.options.join('\n')}` : ''].filter(Boolean).join('\n');
}

/** Asked of a draft that passed the word-level guard, in a group with closed topics or banned words. */
const ALLUSION_SYSTEM = [
	'You check one draft message before it is sent to a WhatsApp group.',
	"The group's owner has closed some subjects: the draft must not refer to them at all.",
	'Answer YES if the draft refers to any closed subject in any way: by name, by another word for the same thing, by a pronoun or euphemism, by a hint, a tease or a callback to it, or by pointedly saying it is not being mentioned.',
	'Answer NO if the draft has nothing to do with them.',
	'Reply with exactly YES or NO.',
].join('\n');

/** The line that asks the model to try again without what the guard refused. */
function rewriteLine(v: GuardVerdict): string {
	// John's own blocked terms and closed topics are named, so the model can steer round them.
	const named = v.detail.filter((d) => d.startsWith('blocked term') || d.startsWith('finished topic') || d.startsWith('alludes'));
	const which = named.length ? ` (${[...new Set(named)].join(', ')})` : '';
	return `\n\nYour last draft was NOT sent: it contained ${v.reasons.map((r) => GUARD_REASONS[r].toLowerCase()).join('; ')}${which}. Write a different reply that still answers the latest message but leaves that subject out entirely: no mention, no hint, no other word for it, no joke about it, and do not say that you are avoiding it. Reply null only if there is nothing else to say.`;
}

/** A message as the transcript keeps it. `seen` is what its pictures turned out to show. */
function displayText(msg: WhatsAppInboundMessage, seen: { own?: string; quoted?: string } = {}): string {
	const body = !msg.text && msg.mediaKind
		? msg.mediaKind === 'audio' ? '[voice note]'
			: msg.mediaKind === 'video' ? '[video]'
			: `[document: ${msg.mediaFilename ?? 'file'}]`
		: msg.text;
	const own = isPicture(msg) ? [imageTag(seen.own), msg.text].filter(Boolean).join(' ') : body;
	const quoted = [msg.quotedImage ? imageTag(seen.quoted) : '', msg.quotedText ? `"${msg.quotedText.slice(0, 160)}"` : ''].filter(Boolean).join(' ');
	return quoted ? `(replying to ${quoted}) ${own}` : own;
}

const imageTag = (description?: string): string => (description ? `[image: ${description}]` : '[image]');

/** A photo, or a picture sent as a file. */
function isPicture(msg: WhatsAppInboundMessage): boolean {
	return msg.mediaKind === 'image' || (msg.mediaKind === 'document' && /^image\//.test(msg.mediaMimeType ?? ''));
}

function toPromptRows(rows: ReadonlyArray<{ role: string; speaker: string; content: string; createdAt: Date; kind: string }>): TranscriptRow[] {
	return rows.map((r) => ({ role: r.role, speaker: r.speaker, content: r.content, createdAt: r.createdAt, kind: r.kind }));
}

async function webSearch(query: string): Promise<string> {
	try {
		const { search } = await import('$lib/deepdive/web-search');
		const res = await search(query, { purpose: 'whatsapp.group', maxResults: 5 });
		const lines = res.results.slice(0, 5).map((r, i) => `${i + 1}. ${r.title} — ${r.url}\n${(r.content ?? '').replace(/\s+/g, ' ').slice(0, 500)}`);
		return lines.length ? lines.join('\n\n') : '(no results)';
	} catch (err) {
		console.warn('[wa-group] web search failed:', err instanceof Error ? err.message : err);
		return '(search failed — answer from what you know, and say so if it matters)';
	}
}

export class GroupEngine {
	private inFlight = new Map<string, ReplyContext | null>();
	/** An unprompted message the model declined: not asked again until then (chat:kind → ms). */
	private declinedUntil = new Map<string, number>();
	private upkeepChain = new Map<string, Promise<void>>();
	/** Member messages since the last upkeep, per chat (in memory: a restart only delays learning). */
	private sinceUpkeep = new Map<string, number>();

	private shelf = new PictureShelf();
	/** Pictures still being looked at, per chat. */
	private looking = new Map<string, Promise<void>>();

	constructor(private io: GroupIO) {}

	chatKey(jid: string): string {
		return groupThreadPrincipal(jid);
	}

	/** Keep a member's message in the group's transcript. */
	async record(group: GroupPolicy, msg: WhatsAppInboundMessage, speaker: string) {
		const chat = this.chatKey(group.jid);
		const row = await store.appendMessage(chat, {
			role: 'member',
			speaker,
			number: msg.from,
			content: displayText(msg, { quoted: this.shelf.get(chat, msg.quotedId)?.description }),
			kind: msg.mediaKind && !msg.text ? 'media' : 'text',
			waId: msg.messageId || null,
			waParticipant: msg.participantJid ?? null,
		});
		void store.markNudgesAnswered(chat, row.createdAt).catch(() => {});
		this.look(group, chat, row, msg, speaker);
		// Keep learning while the chat runs, not only after jkai speaks or a lull:
		// every LEARN_EVERY member messages, the latest stretch goes through upkeep.
		if (memoryOn(group)) {
			const n = (this.sinceUpkeep.get(chat) ?? 0) + 1;
			this.sinceUpkeep.set(chat, n);
			if (n >= LEARN_EVERY) {
				this.sinceUpkeep.set(chat, 0);
				void store
					.recentMessages(chat, LEARN_EVERY * 2)
					.then((recent) => this.queueUpkeep(chat, recent, false, cleanTuning(group.tuning)))
					.catch(() => {});
			}
		}
		return row;
	}

	/**
	 * Look at the picture a message brings or replies to, without holding the
	 * message up: the transcript line gains its description when it is ready.
	 * A listen-only group, or one with pictures switched off, is left alone.
	 */
	private look(group: GroupPolicy, chat: string, row: { id: string; createdAt: Date }, msg: WhatsAppInboundMessage, speaker: string): void {
		if (group.engagement === 'listen' || !hasFeature(cleanEngineSettings(group.engine), 'images')) return;
		const own = isPicture(msg) ? msg.mediaBuffer : undefined;
		const quoted = msg.quotedId && !this.shelf.get(chat, msg.quotedId) ? msg.quotedImage : undefined;
		if (!own && !quoted) return;
		const see = async (raw: Buffer | null, waId: string, by: string): Promise<string> => {
			const jpeg = raw && (await preparePicture(raw));
			if (!jpeg) return '';
			const kept = { waId, speaker: by, at: row.createdAt, jpeg, description: '' };
			this.shelf.put(chat, kept);
			kept.description = await describePicture(jpeg).catch((err) => {
				console.warn('[wa-group] a picture could not be described:', err instanceof Error ? err.message : err);
				return '';
			});
			return kept.description;
		};
		const work = (async () => {
			const [mine, theirs] = await Promise.all([
				own ? see(own, msg.messageId, speaker) : '',
				quoted ? quoted().then((b) => see(b, msg.quotedId!, ''), () => '') : (this.shelf.get(chat, msg.quotedId)?.description ?? ''),
			]);
			if (mine || (quoted && theirs)) await store.setMessageContent(chat, row.id, displayText(msg, { own: mine, quoted: theirs }));
		})().catch((err) => console.warn('[wa-group] looking at a picture failed:', err instanceof Error ? err.message : err));
		const all = Promise.all([this.looking.get(chat), work]).then(() => {});
		this.looking.set(chat, all);
		void all.finally(() => {
			if (this.looking.get(chat) === all) this.looking.delete(chat);
		});
	}

	/** Wait for pictures being looked at, but never long enough to stall the chat. */
	async looked(group: GroupPolicy): Promise<void> {
		const work = this.looking.get(this.chatKey(group.jid));
		if (!work) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		await Promise.race([work, new Promise<void>((done) => { timer = setTimeout(done, LOOK_WAIT_MS); })]);
		clearTimeout(timer);
	}

	/** The latest rows in the shape the bridge's flow checks read (`[Name]: text`, assistant for jkai). */
	async flowRows(group: GroupPolicy, n: number) {
		const rows = await store.recentMessages(this.chatKey(group.jid), n);
		return rows
			.filter((r) => r.kind !== 'reaction')
			.map((r) => ({
				role: r.role === 'jkai' ? 'assistant' : 'user',
				content: r.role === 'jkai' ? r.content : `[${r.speaker}]: ${r.content}`,
				createdAt: r.createdAt,
			}));
	}

	/** "jkai quiet" and friends. True when the message was a command (and was answered). */
	async handleCommand(group: GroupPolicy, text: string): Promise<boolean> {
		const cmd = parseCommand(text, ['jkai']);
		if (!cmd) return false;
		const spell = cmd === 'mute' ? muteSpell(text) : null;
		if (cmd === 'mute') await setGroupMutedUntil(group.jid, new Date(Date.now() + (spell?.minutes ?? 24 * 60) * 60_000));
		if (cmd === 'unmute') await setGroupMutedUntil(group.jid, null);
		if (cmd === 'stop-unprompted') await setGroupUnprompted(group.jid, false);
		if (cmd === 'start-unprompted') await setGroupUnprompted(group.jid, true);
		const prompts = cleanTuning(group.tuning).prompts;
		await this.say(group, spell ? tpl(prompts, 'cmd_mute_for', { for: spell.label }) : tpl(prompts, COMMAND_TEMPLATE[cmd]));
		return true;
	}

	/** One reply at a time per group; messages that arrive meanwhile get ONE more pass. */
	async reply(group: GroupPolicy, ctx: ReplyContext): Promise<void> {
		const chat = this.chatKey(group.jid);
		if (this.inFlight.has(chat)) {
			this.inFlight.set(chat, ctx);
			return;
		}
		this.inFlight.set(chat, null);
		try {
			await this.replyOnce(group, ctx);
			for (let i = 0; i < 3; i++) {
				const next = this.inFlight.get(chat);
				if (!next) break;
				this.inFlight.set(chat, null);
				await this.replyOnce(group, next);
			}
		} finally {
			this.inFlight.delete(chat);
		}
	}

	private async replyOnce(group: GroupPolicy, ctx: ReplyContext): Promise<void> {
		const chat = this.chatKey(group.jid);
		try {
			await this.io.typing?.(group.jid);
			await this.looked(group);
			const readAt = new Date();
			const rows = await store.recentMessages(chat, cleanTuning(group.tuning).historyRows);
			const sources = memoryOn(group) ? await store.loadMemorySources(chat).catch(() => null) : null;
			const c = composeTurn({ group, rows, sources, speakerReadOnly: ctx.speakerReadOnly, speakerNeverShare: ctx.speakerNeverShare, now: readAt });
			const transcript = replyUserMessage(toPromptRows(rows), ctx.speaker, { now: readAt, hours: c.tuning.liveHours, prompts: c.tuning.prompts });
			const images = hasFeature(c.settings, 'images')
				? this.shelf.forReply(chat, [ctx.target?.id, ctx.quotedId], rows.slice(-PICTURE_ROWS).map((r) => r.waId), readAt)
				: [];
			const call = { maxTokens: 1500, thinking: c.tuning.thinking, images };
			const guard: GuardContext = { ...c.guard };
			let system = buildSystemPrompt(c.prompt, { canSearch: true });
			let action = parseAction(await groupCompletion(system, transcript, call), c.settings, { canSearch: true });
			let user = transcript;
			let searched = false;
			if (action.search && !action.reply) {
				// The query leaves for a search provider: it goes through the guard too.
				const q = checkOutbound(action.search, guard);
				const results = q.ok ? await webSearch(action.search) : '(search refused: the query contained something that must not leave this chat — answer without it)';
				searched = q.ok;
				guard.seen = `${guard.seen}\n${results}`;
				system = buildSystemPrompt(c.prompt, { canSearch: false });
				user = `${transcript}\n\nWeb results for "${action.search}" (public sources; cite a link if useful):\n\n${results}`;
				action = parseAction(await groupCompletion(system, user, call), c.settings, { canSearch: false });
			}
			const checked = await this.guarded(action, guard, async (line) =>
				parseAction(await groupCompletion(system + line, user, call), c.settings, { canSearch: false }),
			);
			await this.io.typingDone?.(group.jid);
			const meta: TurnMeta = {
				need: checked.action.need ?? action.need ?? null,
				memory: memoryMeta(c),
				topics: c.recall?.topics.slice(0, 6),
				searched,
				...(images.length ? { pictures: images.length } : {}),
				...(c.prompt.game ? { game: true } : {}),
				...checked.meta,
			};
			if (checked.blocked) await this.recordBlocked(chat, checked.blocked, meta, readAt);
			const sent = await this.perform(group, checked.action, { target: ctx.target ?? null, reactingTo: ctx.speaker, at: readAt, meta });
			if (sent && memoryOn(group)) {
				const recent = await store.recentMessages(chat, 16);
				this.queueUpkeep(chat, recent, false, c.tuning);
				this.sinceUpkeep.set(chat, 0);
			}
		} catch (err) {
			await this.io.typingDone?.(group.jid);
			console.error('[wa-group] reply failed:', err instanceof Error ? err.message : err);
		}
	}

	/**
	 * The outbound guard: a draft that would let something out is rewritten
	 * once; if the rewrite fails too, nothing but a reaction is sent and the
	 * draft is kept for the panel's log.
	 */
	private async guarded(
		action: EngineAction,
		guard: GuardContext,
		retry: (line: string) => Promise<EngineAction>,
	): Promise<{ action: EngineAction; meta: Pick<TurnMeta, 'guard' | 'reasons' | 'detail'>; blocked: string | null }> {
		const first = await this.verdict(outboundText(action), guard);
		if (first.ok) return { action, meta: { guard: 'passed' }, blocked: null };
		const again = await retry(rewriteLine(first)).catch(() => null);
		const second = again ? await this.verdict(outboundText(again), guard) : null;
		if (again && second?.ok) {
			return { action: { ...again, react: again.react ?? action.react }, meta: { guard: 'rewritten', reasons: first.reasons, detail: first.detail }, blocked: null };
		}
		const reasons = [...new Set([...first.reasons, ...(second?.reasons ?? [])])];
		const detail = [...first.detail, ...(second?.detail ?? [])];
		console.warn('[wa-group] guard refused a reply:', reasons.join(', '));
		return {
			action: { reply: null, more: [], poll: null, search: null, react: action.react, need: action.need },
			meta: { guard: 'blocked', reasons, detail },
			blocked: outboundText(again ?? action),
		};
	}

	/**
	 * The guard's verdict on one draft: the word-level checks, then, when the
	 * group has closed topics or banned words, one small call that catches the
	 * same thing said another way ("the reservation" for a closed "hotel").
	 * A failed call passes the draft: the check never silences the group.
	 */
	private async verdict(text: string, guard: GuardContext): Promise<GuardVerdict> {
		const v = checkOutbound(text, guard);
		const closed = [...new Set([...(guard.finishedTopics ?? []), ...guard.blockedTerms])];
		if (!v.ok || !text.trim() || !closed.length) return v;
		try {
			const out = await groupCompletion(ALLUSION_SYSTEM, `Closed subjects: ${closed.join('; ')}\n\nDraft:\n${text}`, { maxTokens: 8, temperature: 0, timeoutMs: 8_000, thinking: 'off' });
			if (/^\s*yes\b/i.test(out)) return { ok: false, reasons: ['finished-topic'], detail: [`alludes to a closed subject (${closed.join(', ')})`] };
		} catch (err) {
			console.warn('[wa-group] allusion check failed, draft passed:', err instanceof Error ? err.message : err);
		}
		return v;
	}

	/** A refused draft, kept where only the panel reads it. */
	private async recordBlocked(chat: string, draft: string, meta: TurnMeta, at: Date): Promise<void> {
		await store
			.appendMessage(chat, { role: 'jkai', content: draft, kind: 'blocked', meta: { ...meta }, createdAt: at })
			.catch((err) => console.warn('[wa-group] could not log a refused reply:', err instanceof Error ? err.message : err));
	}

	/** Send what the model chose, keeping each thing in the transcript. True when anything was sent. */
	private async perform(
		group: GroupPolicy,
		action: EngineAction,
		opts: { target: { id: string; participant?: string } | null; reactingTo: string; at: Date; nudge?: boolean; meta?: TurnMeta },
	): Promise<boolean> {
		const chat = this.chatKey(group.jid);
		let any = false;
		if (action.react && opts.target && this.io.react) {
			const r = await this.io.react(group.jid, opts.target, action.react);
			if (r.sent) {
				any = true;
				await store.appendMessage(chat, { role: 'jkai', content: `${action.react} (to ${opts.reactingTo})`, kind: 'reaction', waId: r.messageId ?? null, createdAt: opts.at });
			}
		}
		if (action.reply) {
			const r = await this.io.send(group.jid, action.reply);
			if (r.sent) {
				any = true;
				await store.appendMessage(chat, { role: 'jkai', content: action.reply, kind: opts.nudge ? 'nudge' : 'text', waId: r.messageId ?? null, meta: opts.meta ? { ...opts.meta } : null, createdAt: opts.at });
				// Follow-ups: each its own message, a beat apart, like someone typing a second thought.
				for (const [i, text] of (action.more ?? []).entries()) {
					await this.io.typing?.(group.jid);
					await new Promise((done) => setTimeout(done, this.io.followGapMs ?? FOLLOW_GAP_MS));
					const f = await this.io.send(group.jid, text);
					if (!f.sent) break;
					await store.appendMessage(chat, { role: 'jkai', content: text, kind: 'text', waId: f.messageId ?? null, meta: { followUp: true }, createdAt: new Date(opts.at.getTime() + i + 1) });
				}
				if (action.more?.length) await this.io.typingDone?.(group.jid);
			}
		}
		if (action.poll && this.io.poll) {
			const r = await this.io.poll(group.jid, action.poll);
			if (r.sent) {
				any = true;
				await store.appendMessage(chat, {
					role: 'jkai',
					content: `Poll: ${action.poll.question} — ${action.poll.options.join(' / ')}`,
					kind: 'poll',
					waId: r.messageId ?? null,
					createdAt: new Date(opts.at.getTime() + 1),
				});
			}
		}
		return any;
	}

	/** A plain line from jkai (command answers), kept in the transcript. */
	private async say(group: GroupPolicy, text: string): Promise<void> {
		const r = await this.io.send(group.jid, text);
		if (r.sent) await store.appendMessage(this.chatKey(group.jid), { role: 'jkai', content: text, waId: r.messageId ?? null });
	}

	// ── memory upkeep ───────────────────────────────────────────────────────

	/** Upkeep runs one at a time per group, in order. */
	private queueUpkeep(chat: string, rows: Awaited<ReturnType<typeof store.recentMessages>>, episode: boolean, tuning: GroupTuning): Promise<void> {
		const prev = this.upkeepChain.get(chat) ?? Promise.resolve();
		const next = prev.then(() => this.upkeep(chat, rows, episode, tuning)).catch((err) => {
			console.warn('[wa-group] memory upkeep failed:', err instanceof Error ? err.message : err);
		});
		this.upkeepChain.set(chat, next);
		void next.finally(() => {
			if (this.upkeepChain.get(chat) === next) this.upkeepChain.delete(chat);
		});
		return next;
	}

	private async upkeep(chat: string, rows: Awaited<ReturnType<typeof store.recentMessages>>, episode: boolean, tuning: GroupTuning): Promise<void> {
		if (!rows.length) return;
		const prompts = tuning.prompts;
		const finished = cleanTermList(tuning.finishedTopics);
		const [notes, agreements] = await Promise.all([store.listNotes(chat), store.listAgreements(chat, { live: true })]);
		const noteList = notes.length
			? notes.map((n, i) => `${i + 1}. [${n.kind}${n.subject ? `: ${n.subject}` : ''}${n.pinned ? ', pinned' : ''}] ${n.content}`).join('\n')
			: '(none)';
		const agreementList = agreements.length
			? agreements
					.map((a, i) => `${i + 1}. [${a.kind === 'bet' ? 'bet, ' : ''}${a.status}] ${a.what}${a.who.length ? ` (${a.who.join(', ')})` : ''}${a.dueAt ? ` — ${londonDue(a.dueAt)}` : ''}${a.place ? ` at ${a.place}` : ''}${a.open ? `; open: ${a.open}` : ''}`)
					.join('\n')
			: '(none)';
		const user = [
			`Current time: ${londonTime(new Date())} (UK).`,
			`Notes:\n${noteList}`,
			`Agreements:\n${agreementList}`,
			finished.length
				? `Finished topics (John closed these): add no notes or agreements about them, mark agreements about them dropped, and leave them out of the diary unless members clearly revived them: ${finished.join('; ')}`
				: '',
			`Conversation, oldest first:\n${renderTranscript(toPromptRows(rows))}`,
		]
			.filter(Boolean)
			.join('\n\n');
		const raw = await groupCompletion(upkeepSystem(prompts, episode), user, { maxTokens: 1500, temperature: 0.2 });
		const change = parseUpkeep(raw, { notes: notes.length, agreements: agreements.length });

		// Notes: the model may change only its own, unpinned notes; John's stay until he edits them.
		const editable = (n: number) => {
			const row = notes[n - 1];
			return row && row.source !== 'owner' && !row.pinned ? row : null;
		};
		const removeIds = change.notesRemove.map(editable).filter((r): r is NonNullable<typeof r> => !!r).map((r) => r.id);
		await store.deleteNotes(chat, removeIds);
		for (const u of change.notesUpdate) {
			const row = editable(u.n);
			if (row && !removeIds.includes(row.id)) await store.updateNote(chat, row.id, { content: u.content });
		}
		const known = new Set(notes.map((n) => n.content.toLowerCase()));
		for (const a of change.notesAdd) {
			if (known.has(a.content.toLowerCase())) continue;
			if (finished.some((t) => touchesTopic(`${a.subject} ${a.content}`, t))) continue;
			known.add(a.content.toLowerCase());
			await store.addNote(chat, { kind: a.kind, subject: a.kind === 'person' || a.kind === 'news' ? a.subject : '', content: a.content });
		}
		await this.trimNotes(chat);

		// Agreements. A plan on a finished topic is dropped, whatever the model says.
		for (const a of agreements) {
			if (finished.some((t) => touchesTopic(`${a.what} ${a.place} ${a.open}`, t))) await store.updateAgreement(chat, a.id, { status: 'dropped' });
		}
		const whats = new Set(agreements.map((a) => a.what.toLowerCase()));
		for (const a of change.agreementsAdd) {
			if (whats.has(a.what.toLowerCase())) continue;
			if (finished.some((t) => touchesTopic(`${a.what} ${a.place} ${a.open}`, t))) continue;
			whats.add(a.what.toLowerCase());
			await store.addAgreement(chat, { kind: a.kind, what: a.what, who: a.who, dueAt: a.due, place: a.place, open: a.open });
		}
		for (const u of change.agreementsUpdate) {
			const row = agreements[u.n - 1];
			if (!row) continue;
			await store.updateAgreement(chat, row.id, {
				...(u.status ? { status: u.status } : {}),
				...(u.due !== undefined ? { dueAt: u.due } : {}),
				...(u.place !== undefined ? { place: u.place } : {}),
				...(u.open !== undefined ? { open: u.open } : {}),
				...(u.outcome !== undefined ? { outcome: u.outcome } : {}),
			});
		}

		if (episode && change.episode) {
			const members = rows.filter((r) => r.role === 'member');
			await store.addEpisode(chat, {
				startedAt: rows[0].createdAt,
				endedAt: rows[rows.length - 1].createdAt,
				...change.episode,
				messageCount: members.length,
			});
		}
	}

	private async trimNotes(chat: string): Promise<void> {
		const rows = await store.listNotes(chat);
		if (rows.length <= MAX_GROUP_NOTES) return;
		const dropable = rows.filter((r) => r.source !== 'owner' && !r.pinned);
		await store.deleteNotes(chat, dropable.slice(0, rows.length - MAX_GROUP_NOTES).map((r) => r.id));
	}

	// ── the scheduler ───────────────────────────────────────────────────────

	/** One pass over the enabled groups: diary entries after a lull, then at most one unprompted message each. */
	async tick(groups: readonly GroupPolicy[], now = new Date()): Promise<void> {
		for (const group of groups) {
			if (!group.enabled || group.engagement === 'listen') continue;
			try {
				await this.tickGroup(group, now);
			} catch (err) {
				console.warn('[wa-group] tick failed:', err instanceof Error ? err.message : err);
			}
		}
	}

	private async tickGroup(group: GroupPolicy, now: Date): Promise<void> {
		const chat = this.chatKey(group.jid);
		const settings = cleanEngineSettings(group.engine);
		const [lastAny, lastMember] = await Promise.all([store.lastMessageAt(chat), store.lastMessageAt(chat, 'member')]);

		if (memoryOn(group)) {
			// A diary entry per finished stretch, oldest first, a few per pass
			// (history moved in from elsewhere catches up over several passes).
			// The marker moves on after every attempt, so a model that returns no
			// entry (or fails) never has the same stretch sent again every pass.
			const since = group.diaryUpTo ?? (await store.lastEpisodeEnd(chat));
			const stretches = splitStretches(await store.messagesBetween(chat, since, now), now);
			for (const stretch of stretches.slice(0, MAX_EPISODES_PER_TICK)) {
				await this.queueUpkeep(chat, stretch, true, cleanTuning(group.tuning));
				await setGroupDiaryUpTo(group.jid, stretch[stretch.length - 1].createdAt);
			}
		}

		const tuning = cleanTuning(group.tuning);
		const finished = cleanTermList(tuning.finishedTopics);
		const dead = (text: string) => finished.some((t) => touchesTopic(text, t));
		const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
		const [nudges, agreements, episodesThisWeek, memberMessagesThisWeek, anniversary] = await Promise.all([
			store.recentNudges(chat, now),
			// A plan on a topic John closed gets no reminders.
			store.listAgreements(chat, { live: true }).then((rows) => rows.filter((a) => !finished.some((t) => touchesTopic(`${a.what} ${a.place} ${a.open}`, t)))),
			store.episodesSince(chat, weekAgo),
			hasFeature(settings, 'superlatives') ? store.memberCountSince(chat, weekAgo) : Promise.resolve(0),
			hasFeature(settings, 'onthisday') && memoryOn(group) ? this.anniversary(chat, now, dead) : Promise.resolve(null),
		]);
		const decision = decideUnprompted({
			now,
			settings,
			enabled: group.enabled,
			readOnly: group.readOnly === true,
			lastMemberAt: lastMember,
			lastMessageAt: lastAny,
			nudges: nudges.map((n) => ({ kind: n.kind, refId: n.refId, sentAt: n.sentAt, answeredAt: n.answeredAt })),
			agreements: agreements.map((a) => ({ id: a.id, status: a.status, dueAt: a.dueAt, open: a.open, lastNudgedAt: a.lastNudgedAt, nudges: a.nudges, kind: a.kind })),
			episodesThisWeek,
			memberMessagesThisWeek,
			anniversary: !!anniversary,
			hasInterests: cleanTermList(tuning.interests).length > 0,
		});
		if (decision) await this.sendUnprompted(group, settings, decision, now, { agreements, lastMember, anniversary, nudges });
	}

	/** A diary entry from this day a year or a month ago worth bringing back, if any. */
	private async anniversary(chat: string, now: Date, dead: (text: string) => boolean) {
		const around = async (back: (d: Date) => void) => {
			const at = new Date(now);
			back(at);
			return store.episodesEndedBetween(chat, new Date(at.getTime() - 2 * 86_400_000), new Date(at.getTime() + 2 * 86_400_000));
		};
		const [year, month] = await Promise.all([around((d) => d.setUTCFullYear(d.getUTCFullYear() - 1)), around((d) => d.setUTCMonth(d.getUTCMonth() - 1))]);
		return anniversaryEpisode([...year, ...month], now, dead);
	}

	/**
	 * What only some unprompted messages need, gathered before the brief: the
	 * week's counts, the anniversary entry, the news on one interest. Null when
	 * there turns out to be nothing to say.
	 */
	private async extras(
		group: GroupPolicy,
		d: Unprompted,
		now: Date,
		facts: { anniversary: Awaited<ReturnType<GroupEngine['anniversary']>>; nudges: Awaited<ReturnType<typeof store.recentNudges>> },
		guard: GuardContext,
	): Promise<{ extra: UnpromptedExtra; refId: string | null } | null> {
		const chat = this.chatKey(group.jid);
		if (d.kind === 'superlatives') {
			const stats = weekSuperlatives(await store.memberRowsSince(chat, new Date(now.getTime() - 7 * 86_400_000)), now);
			return stats ? { extra: { stats }, refId: null } : null;
		}
		if (d.kind === 'onthisday') {
			if (!facts.anniversary) return null;
			const e = facts.anniversary.episode;
			return { extra: { anniversary: { ago: facts.anniversary.ago, endedAt: e.endedAt, summary: e.summary, highlights: e.highlights } }, refId: e.id };
		}
		if (d.kind === 'hook') {
			const interest = pickInterest(
				cleanTermList(cleanTuning(group.tuning).interests),
				facts.nudges.filter((n) => n.kind === 'hook').map((n) => ({ refId: n.refId, sentAt: n.sentAt })),
			);
			if (!interest) return null;
			const query = `${interest} latest news this week`;
			// The query leaves for a search provider: through the guard, like a reply's.
			if (!checkOutbound(query, guard).ok) return null;
			const results = await webSearch(query);
			if (results.startsWith('(')) return null;
			return { extra: { hook: { interest, results } }, refId: interest };
		}
		return { extra: {}, refId: null };
	}

	private async sendUnprompted(
		group: GroupPolicy,
		settings: GroupEngineSettings,
		d: Unprompted,
		now: Date,
		facts: {
			agreements: Awaited<ReturnType<typeof store.listAgreements>>;
			lastMember: Date | null;
			anniversary: Awaited<ReturnType<GroupEngine['anniversary']>>;
			nudges: Awaited<ReturnType<typeof store.recentNudges>>;
		},
	): Promise<void> {
		const chat = this.chatKey(group.jid);
		const agreement = d.kind === 'agreement' || d.kind === 'verdict' ? facts.agreements.find((a) => a.id === d.agreementId) : undefined;
		const declineKey = `${chat}:${d.kind}:${agreement?.id ?? ''}`;
		if ((this.declinedUntil.get(declineKey) ?? 0) > now.getTime()) return;
		const prompts = cleanTuning(group.tuning).prompts;
		const rows = await store.recentMessages(chat, 30);
		const sources = memoryOn(group) ? await store.loadMemorySources(chat).catch(() => null) : null;
		const c = composeTurn({ group, rows, sources, now, purpose: 'unprompted' });
		const got = await this.extras(group, d, now, facts, c.guard);
		if (!got) {
			this.declinedUntil.set(declineKey, now.getTime() + 6 * 3_600_000);
			return;
		}
		// Whatever the brief quotes (web results, an old diary entry) is material the guard may see repeated.
		const material = [got.extra.hook?.results, got.extra.anniversary?.summary, ...(got.extra.anniversary?.highlights ?? []), ...(got.extra.stats ?? [])].filter(Boolean).join('\n');
		if (material) c.guard.seen = `${c.guard.seen}\n${material}`;
		const brief = unpromptedBrief(d, { agreement, lastMember: facts.lastMember, now, ...got.extra }, prompts);
		if (!brief) return;
		const system = buildSystemPrompt(
			{ ...c.prompt, settings: { ...settings, featuresOff: [...settings.featuresOff, 'search', 'reactions', ...(d.kind === 'awards' ? [] : ['polls'])] } },
			{ canSearch: false },
		);
		const ask = `${system}\n\n${tpl(prompts, 'unprompted_frame', { brief })}`;
		const user = `Recent conversation, oldest first:\n\n${renderTranscript(toPromptRows(rows)) || '(nothing yet)'}`;
		const allowed = { featuresOff: d.kind === 'awards' ? [...settings.featuresOff, 'search', 'reactions'] : [...settings.featuresOff, 'search', 'reactions', 'polls'] };
		const first = parseAction(await groupCompletion(ask, user, { maxTokens: 900, thinking: c.tuning.thinking }), allowed, { canSearch: false });
		const checked = await this.guarded(first, c.guard, async (line) => parseAction(await groupCompletion(ask + line, user, { maxTokens: 900, thinking: c.tuning.thinking }), allowed, { canSearch: false }));
		const action = checked.action;
		const meta: TurnMeta = { need: action.need ?? null, memory: memoryMeta(c), topics: c.recall?.topics.slice(0, 6), unprompted: d.kind, ...checked.meta };
		if (checked.blocked) await this.recordBlocked(chat, checked.blocked, meta, now);
		if (!action.reply && !action.poll) {
			// Nothing worth saying: leave it a few hours rather than asking every pass.
			this.declinedUntil.set(declineKey, now.getTime() + 6 * 3_600_000);
			return;
		}
		const sent = await this.perform(group, { ...action, react: null, search: null }, { target: null, reactingTo: '', at: now, nudge: true, meta });
		if (!sent) return;
		await store.recordNudge(chat, { kind: d.kind, refId: agreement?.id ?? got.refId, content: action.reply ?? action.poll?.question ?? '' });
		if (agreement) await store.updateAgreement(chat, agreement.id, { lastNudgedAt: now, nudges: agreement.nudges + 1 });
	}
}

/** What some unprompted messages carry besides the facts every one has. */
export interface UnpromptedExtra {
	stats?: string[];
	anniversary?: { ago: string; endedAt: Date; summary: string; highlights?: string[] };
	hook?: { interest: string; results: string };
}

/** What the unprompted message is for, in the model's terms (the group's own wording, ./templates). Null when there is nothing to say. */
export function unpromptedBrief(
	d: Unprompted,
	f: { agreement?: { what: string; who: string[]; dueAt: Date | null; place: string; open: string; createdAt?: Date }; lastMember: Date | null; now: Date } & UnpromptedExtra,
	prompts?: Readonly<Record<string, string>>,
): string | null {
	if (d.kind === 'verdict') {
		const a = f.agreement;
		if (!a) return null;
		return tpl(prompts, 'brief_verdict', {
			who: a.who.length ? a.who.join(' and ') : 'Someone',
			what: a.what,
			made: a.createdAt ? londonTime(a.createdAt) : 'a while ago',
			when: a.dueAt ? londonDue(a.dueAt) : 'now',
			stake: a.open ? ` (the stake: ${a.open})` : '',
		});
	}
	if (d.kind === 'superlatives') return f.stats?.length ? tpl(prompts, 'brief_superlatives', { stats: f.stats.map((s) => `- ${s}`).join('\n') }) : null;
	if (d.kind === 'onthisday') {
		const e = f.anniversary;
		if (!e) return null;
		return tpl(prompts, 'brief_onthisday', { ago: e.ago, date: londonTime(e.endedAt), summary: e.summary, highlights: e.highlights?.length ? e.highlights.join(' | ') : '(none noted)' });
	}
	if (d.kind === 'hook') return f.hook ? tpl(prompts, 'brief_hook', { interest: f.hook.interest, results: f.hook.results }) : null;
	if (d.kind === 'agreement') {
		const a = f.agreement;
		if (!a) return null;
		const vars = { what: a.what, who: a.who.length ? ` (${a.who.join(', ')})` : '', when: a.dueAt ? londonDue(a.dueAt) : 'soon', open: a.open || 'the details' };
		if (d.when === 'week') return tpl(prompts, 'brief_week', { ...vars, place: a.place ? `, ${a.place}` : '' });
		return tpl(prompts, 'brief_day', { ...vars, place: a.place ? ` (${a.place})` : '' });
	}
	if (d.kind === 'starter') {
		const days = f.lastMember ? Math.max(1, Math.round((f.now.getTime() - f.lastMember.getTime()) / 86_400_000)) : 3;
		return tpl(prompts, 'brief_starter', { days: String(days) });
	}
	if (d.kind === 'awards') return tpl(prompts, 'brief_awards');
	if (d.kind === 'recap') return tpl(prompts, 'brief_recap');
	return null;
}

export { GROUND_RULES, ENGINE_DEFAULT_PROMPT };
