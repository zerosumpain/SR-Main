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
import { cleanEngineSettings, type GroupEngineSettings } from './settings';
import { buildSystemPrompt, londonTime, renderTranscript, GROUND_RULES, ENGINE_DEFAULT_PROMPT, type TranscriptRow } from './prompt';
import { COMMAND_REPLY, parseAction, parseCommand, type EngineAction } from './action';
import { decideUnprompted, splitStretches, type Unprompted } from './schedule';
import { EPISODE_LINE, parseUpkeep, UPKEEP_SYSTEM } from './upkeep';
import { groupCompletion } from './llm.server';
import * as store from './store.server';

/** Messages a reply sees. */
const HISTORY_ROWS = 40;
/** Notes kept per group; the oldest automatic, unpinned ones go first. */
export const MAX_GROUP_NOTES = 150;
/** Diary entries written per scheduler pass, at most. */
const MAX_EPISODES_PER_TICK = 3;

export interface GroupIO {
	send(jid: string, text: string): Promise<WhatsAppSendResult>;
	react?(jid: string, target: { id: string; participant?: string }, emoji: string): Promise<WhatsAppSendResult>;
	poll?(jid: string, poll: { question: string; options: string[]; multi?: boolean }): Promise<WhatsAppSendResult>;
	typing?(jid: string): Promise<void>;
	typingDone?(jid: string): Promise<void>;
}

export interface ReplyContext {
	speaker: string;
	speakerReadOnly: boolean;
	/** The speaker's own never-mention list (a contact's, never John's). */
	speakerNeverShare?: string;
	/** The message being answered, for a reaction. */
	target?: { id: string; participant?: string } | null;
}

export function groupLabel(group: Pick<GroupPolicy, 'name'>): string {
	const name = (group.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
	return name ? `a WhatsApp group called "${name}"` : 'a WhatsApp group';
}

function displayText(msg: WhatsAppInboundMessage): string {
	const body = !msg.text && msg.mediaKind
		? msg.mediaKind === 'audio' ? '[voice note]'
			: msg.mediaKind === 'image' ? '[image]'
			: msg.mediaKind === 'video' ? '[video]'
			: `[document: ${msg.mediaFilename ?? 'file'}]`
		: msg.text;
	return msg.quotedText ? `(replying to "${msg.quotedText.slice(0, 160)}") ${body}` : body;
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
			content: displayText(msg),
			kind: msg.mediaKind && !msg.text ? 'media' : 'text',
			waId: msg.messageId || null,
			waParticipant: msg.participantJid ?? null,
		});
		void store.markNudgesAnswered(chat, row.createdAt).catch(() => {});
		return row;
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
		if (cmd === 'mute') await setGroupMutedUntil(group.jid, new Date(Date.now() + 24 * 3_600_000));
		if (cmd === 'unmute') await setGroupMutedUntil(group.jid, null);
		if (cmd === 'stop-unprompted') await setGroupUnprompted(group.jid, false);
		if (cmd === 'start-unprompted') await setGroupUnprompted(group.jid, true);
		await this.say(group, COMMAND_REPLY[cmd]);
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

	private memoryOn(group: GroupPolicy): boolean {
		return group.memory !== false && group.readOnly !== true;
	}

	private async replyOnce(group: GroupPolicy, ctx: ReplyContext): Promise<void> {
		const chat = this.chatKey(group.jid);
		try {
			await this.io.typing?.(group.jid);
			const readAt = new Date();
			const rows = await store.recentMessages(chat, HISTORY_ROWS);
			const latest = [...rows].reverse().find((r) => r.role === 'member');
			const settings = cleanEngineSettings(group.engine);
			const memory = this.memoryOn(group) ? await store.loadPromptMemory(chat, latest?.content ?? '').catch(() => null) : null;
			const promptInput = {
				label: groupLabel(group),
				settings,
				persona: (group.persona ?? '').trim(),
				instructions: (group.instructions ?? '').trim(),
				neverShare: [group.neverShare ?? '', ctx.speakerNeverShare ?? ''].map((t) => t.trim()).filter(Boolean).join('\n'),
				replyLength: group.replyLength ?? 'normal',
				readOnly: group.readOnly === true,
				speakerReadOnly: ctx.speakerReadOnly,
				memory,
				now: readAt,
			};
			const transcript = `The conversation so far, oldest first. The last message (from ${ctx.speaker}) is the one to respond to.\n\n${renderTranscript(toPromptRows(rows))}`;
			let action = parseAction(await groupCompletion(buildSystemPrompt(promptInput, { canSearch: true }), transcript, { maxTokens: 900 }), settings, { canSearch: true });
			if (action.search && !action.reply) {
				const results = await webSearch(action.search);
				action = parseAction(
					await groupCompletion(
						buildSystemPrompt(promptInput, { canSearch: false }),
						`${transcript}\n\nWeb results for "${action.search}" (public sources; cite a link if useful):\n\n${results}`,
						{ maxTokens: 900 },
					),
					settings,
					{ canSearch: false },
				);
			}
			await this.io.typingDone?.(group.jid);
			const sent = await this.perform(group, action, { target: ctx.target ?? null, reactingTo: ctx.speaker, at: readAt });
			if (sent && this.memoryOn(group)) {
				const recent = await store.recentMessages(chat, 16);
				this.queueUpkeep(chat, recent, false);
			}
		} catch (err) {
			await this.io.typingDone?.(group.jid);
			console.error('[wa-group] reply failed:', err instanceof Error ? err.message : err);
		}
	}

	/** Send what the model chose, keeping each thing in the transcript. True when anything was sent. */
	private async perform(
		group: GroupPolicy,
		action: EngineAction,
		opts: { target: { id: string; participant?: string } | null; reactingTo: string; at: Date; nudge?: boolean },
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
				await store.appendMessage(chat, { role: 'jkai', content: action.reply, kind: opts.nudge ? 'nudge' : 'text', waId: r.messageId ?? null, createdAt: opts.at });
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
	private queueUpkeep(chat: string, rows: Awaited<ReturnType<typeof store.recentMessages>>, episode: boolean): Promise<void> {
		const prev = this.upkeepChain.get(chat) ?? Promise.resolve();
		const next = prev.then(() => this.upkeep(chat, rows, episode)).catch((err) => {
			console.warn('[wa-group] memory upkeep failed:', err instanceof Error ? err.message : err);
		});
		this.upkeepChain.set(chat, next);
		void next.finally(() => {
			if (this.upkeepChain.get(chat) === next) this.upkeepChain.delete(chat);
		});
		return next;
	}

	private async upkeep(chat: string, rows: Awaited<ReturnType<typeof store.recentMessages>>, episode: boolean): Promise<void> {
		if (!rows.length) return;
		const [notes, agreements] = await Promise.all([store.listNotes(chat), store.listAgreements(chat, { live: true })]);
		const noteList = notes.length
			? notes.map((n, i) => `${i + 1}. [${n.kind}${n.subject ? `: ${n.subject}` : ''}${n.pinned ? ', pinned' : ''}] ${n.content}`).join('\n')
			: '(none)';
		const agreementList = agreements.length
			? agreements
					.map((a, i) => `${i + 1}. [${a.status}] ${a.what}${a.who.length ? ` (${a.who.join(', ')})` : ''}${a.dueAt ? ` — ${londonTime(a.dueAt)}` : ''}${a.place ? ` at ${a.place}` : ''}${a.open ? `; open: ${a.open}` : ''}`)
					.join('\n')
			: '(none)';
		const user = [
			`Current time: ${londonTime(new Date())} (UK).`,
			`Notes:\n${noteList}`,
			`Agreements:\n${agreementList}`,
			`Conversation, oldest first:\n${renderTranscript(toPromptRows(rows))}`,
		].join('\n\n');
		const raw = await groupCompletion(episode ? `${UPKEEP_SYSTEM}\n\n${EPISODE_LINE}` : UPKEEP_SYSTEM, user, { maxTokens: 1500, temperature: 0.2 });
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
			known.add(a.content.toLowerCase());
			await store.addNote(chat, { kind: a.kind, subject: a.kind === 'person' ? a.subject : '', content: a.content });
		}
		await this.trimNotes(chat);

		// Agreements.
		const whats = new Set(agreements.map((a) => a.what.toLowerCase()));
		for (const a of change.agreementsAdd) {
			if (whats.has(a.what.toLowerCase())) continue;
			whats.add(a.what.toLowerCase());
			await store.addAgreement(chat, { what: a.what, who: a.who, dueAt: a.due, place: a.place, open: a.open });
		}
		for (const u of change.agreementsUpdate) {
			const row = agreements[u.n - 1];
			if (!row) continue;
			await store.updateAgreement(chat, row.id, {
				...(u.status ? { status: u.status } : {}),
				...(u.due !== undefined ? { dueAt: u.due } : {}),
				...(u.place !== undefined ? { place: u.place } : {}),
				...(u.open !== undefined ? { open: u.open } : {}),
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

		if (this.memoryOn(group)) {
			// A diary entry per finished stretch, oldest first, a few per pass
			// (history moved in from elsewhere catches up over several passes).
			// The marker moves on after every attempt, so a model that returns no
			// entry (or fails) never has the same stretch sent again every pass.
			const since = group.diaryUpTo ?? (await store.lastEpisodeEnd(chat));
			const stretches = splitStretches(await store.messagesBetween(chat, since, now), now);
			for (const stretch of stretches.slice(0, MAX_EPISODES_PER_TICK)) {
				await this.queueUpkeep(chat, stretch, true);
				await setGroupDiaryUpTo(group.jid, stretch[stretch.length - 1].createdAt);
			}
		}

		const [nudges, agreements, episodesThisWeek] = await Promise.all([
			store.recentNudges(chat, now),
			store.listAgreements(chat, { live: true }),
			store.episodesSince(chat, new Date(now.getTime() - 7 * 86_400_000)),
		]);
		const decision = decideUnprompted({
			now,
			settings,
			enabled: group.enabled,
			readOnly: group.readOnly === true,
			lastMemberAt: lastMember,
			lastMessageAt: lastAny,
			nudges: nudges.map((n) => ({ kind: n.kind, refId: n.refId, sentAt: n.sentAt, answeredAt: n.answeredAt })),
			agreements: agreements.map((a) => ({ id: a.id, status: a.status, dueAt: a.dueAt, open: a.open, lastNudgedAt: a.lastNudgedAt, nudges: a.nudges })),
			episodesThisWeek,
		});
		if (decision) await this.sendUnprompted(group, settings, decision, now, { agreements, lastMember });
	}

	private async sendUnprompted(
		group: GroupPolicy,
		settings: GroupEngineSettings,
		d: Unprompted,
		now: Date,
		facts: { agreements: Awaited<ReturnType<typeof store.listAgreements>>; lastMember: Date | null },
	): Promise<void> {
		const chat = this.chatKey(group.jid);
		const agreement = d.kind === 'agreement' ? facts.agreements.find((a) => a.id === d.agreementId) : undefined;
		const declineKey = `${chat}:${d.kind}:${agreement?.id ?? ''}`;
		if ((this.declinedUntil.get(declineKey) ?? 0) > now.getTime()) return;
		const brief = unpromptedBrief(d, { agreement, lastMember: facts.lastMember, now });
		if (!brief) return;
		const rows = await store.recentMessages(chat, 30);
		const memory = this.memoryOn(group) ? await store.loadPromptMemory(chat, agreement?.what ?? '').catch(() => null) : null;
		const system = buildSystemPrompt(
			{
				label: groupLabel(group),
				settings: { ...settings, featuresOff: [...settings.featuresOff, 'search', 'reactions', ...(d.kind === 'awards' ? [] : ['polls'])] },
				persona: (group.persona ?? '').trim(),
				instructions: (group.instructions ?? '').trim(),
				neverShare: group.neverShare ?? '',
				replyLength: group.replyLength ?? 'normal',
				readOnly: group.readOnly === true,
				speakerReadOnly: false,
				memory,
				now,
			},
			{ canSearch: false },
		);
		const raw = await groupCompletion(
			`${system}\n\nNobody has spoken to you: you are starting this one yourself. ${brief}\nKeep it to one short message. Never about intimate or sensitive topics. If there is genuinely nothing good to say, reply null.`,
			`Recent conversation, oldest first:\n\n${renderTranscript(toPromptRows(rows)) || '(nothing yet)'}`,
			{ maxTokens: 600 },
		);
		const action = parseAction(raw, { featuresOff: d.kind === 'awards' ? [...settings.featuresOff, 'search', 'reactions'] : [...settings.featuresOff, 'search', 'reactions', 'polls'] }, { canSearch: false });
		if (!action.reply && !action.poll) {
			// Nothing worth saying: leave it a few hours rather than asking every pass.
			this.declinedUntil.set(declineKey, now.getTime() + 6 * 3_600_000);
			return;
		}
		const sent = await this.perform(group, { ...action, react: null, search: null }, { target: null, reactingTo: '', at: now, nudge: true });
		if (!sent) return;
		await store.recordNudge(chat, { kind: d.kind, refId: agreement?.id ?? null, content: action.reply ?? action.poll?.question ?? '' });
		if (agreement) await store.updateAgreement(chat, agreement.id, { lastNudgedAt: now, nudges: agreement.nudges + 1 });
	}
}

/** What the unprompted message is for, in the model's terms. Null when there is nothing to say. */
export function unpromptedBrief(
	d: Unprompted,
	f: { agreement?: { what: string; who: string[]; dueAt: Date | null; place: string; open: string }; lastMember: Date | null; now: Date },
): string | null {
	if (d.kind === 'agreement') {
		const a = f.agreement;
		if (!a) return null;
		const when = a.dueAt ? londonTime(a.dueAt) : 'soon';
		const who = a.who.length ? ` (${a.who.join(', ')})` : '';
		if (d.when === 'week') {
			return `Remind the group, lightly and with a smile, of something they agreed: "${a.what}"${who}, ${when}${a.place ? `, ${a.place}` : ''}. It is about a week away and this is still undecided: ${a.open || 'the details'}. One friendly nudge, no nagging.`;
		}
		return `Today is the day for "${a.what}"${who}${a.place ? ` (${a.place})` : ''}, ${when}. A short, warm, slightly cheeky note to mark it. No advice.`;
	}
	if (d.kind === 'starter') {
		const days = f.lastMember ? Math.max(1, Math.round((f.now.getTime() - f.lastMember.getTime()) / 86_400_000)) : 3;
		return `The group has been quiet for ${days} days. Start a conversation: follow up on something from the diary or notes ("how did … go?"), or a playful question that fits these people. Not a generic icebreaker.`;
	}
	if (d.kind === 'awards') {
		return 'It is the monthly awards. Announce two or three tongue-in-cheek award categories drawn from this month\'s diary, notes and hall of fame, with a nominee or two each, and put ONE category to a vote with "poll". Affectionate, never cruel.';
	}
	if (d.kind === 'recap') {
		return 'It is the weekly recap: a short, funny "previously on" summary of this week from the diary — three or four lines, best moments only.';
	}
	return null;
}

export { GROUND_RULES, ENGINE_DEFAULT_PROMPT };
