import { db } from '$lib/db';
import { orchestratorChats, conversations, jkaiAttachments } from '$lib/db/schema';
import type { JkaiAttachment } from '$lib/db/schema';
import { and, eq, asc, desc } from 'drizzle-orm';
import { chatTurn } from '$lib/jkai/chat/turn';
import { assistantTurnMetadata } from '$lib/jkai/chat/turn-metadata';
import type { HistoryMessage } from '$lib/jkai/chat/conversation-history';
import { saveBuffer } from '$lib/jkai/media/storage';
import { extensionForMime } from '$lib/jkai/media/mime';
import type { WhatsAppInboundMessage, WhatsAppPollVote, WhatsAppSendResult } from './types';
import { resolveChatTurnModel } from '$lib/server/models/workload-settings';
import { WHATSAPP_CONFIRM_BY_CODE, WHATSAPP_TOOL_WHITELIST } from './tool-whitelist';
import { isOwnerNumber } from '$lib/config/owner-number';
import {
	DEFAULT_CHIME_COOLDOWN_MINUTES,
	DEFAULT_FOLLOW_ON_MINUTES,
	followOnDecision,
	groupDisposition,
	planTurn,
	type TurnPlan,
} from './contact-policy';
import { getContact, getGroup, listGroupPolicies, noteGroupSeen, noteParticipantSeen } from './contacts.server';
import { GroupEngine, type GroupIO } from './group/engine.server';
import { LifeEngine } from './life/engine.server';
import { groupCompletion } from './group/llm.server';
import { townPng } from './town-png.server';
import * as lifeStore from './life/store.server';
import { shouldChimeIn } from './chime-in.server';
import { listChatMemories, noteChatMemories } from './chat-memory.server';
import { getSharedPrompt } from './shared-prompt.server';

/** History a shared (contact or group) turn sees: the latest rows only. */
const SHARED_HISTORY_ROWS = 40;

/** What a non-owner sender is told: nothing about the owner, nothing run. */
export const NON_OWNER_REPLY = 'This number only answers its owner.';

type SendFn = (to: string, text: string) => Promise<WhatsAppSendResult>;
type SendAttachmentFn = (to: string, att: JkaiAttachment, caption?: string) => Promise<WhatsAppSendResult>;
type TypingFn = (to: string) => Promise<void>;

/** How often the group engine's scheduler looks at each group. */
const GROUP_TICK_MS = 5 * 60_000;
/** How often a game of Other Lives looks at the clock, the panel and its unsent messages. */
const LIFE_TICK_MS = 60_000;

/**
 * WhatsApp orchestrator bridge — now reads/writes via the unified
 * jkai_conversations + orchestrator_chats tables (source='whatsapp').
 * Task 13 will rewrite this file more thoroughly.
 */
export class OrchestratorBridge {
	private sendFn: SendFn;
	private sendAttachmentFn: SendAttachmentFn | null;
	private typingFn: TypingFn | null;
	private typingDoneFn: TypingFn | null;

	/** Groups run on their own engine — never Core, jkai's tools or its memory (./group). */
	private groupEngine: GroupEngine;
	private groupTimer: ReturnType<typeof setInterval> | null = null;
	/** Other Lives: in a group where it is on, it takes the group engine's place (./life). */
	private life: LifeEngine;
	private lifeTimer: ReturnType<typeof setInterval> | null = null;

	constructor(sendFn: SendFn, opts?: {
		sendAttachmentFn?: SendAttachmentFn;
		typingFn?: TypingFn;
		typingDoneFn?: TypingFn;
		reactFn?: GroupIO['react'];
		pollFn?: GroupIO['poll'];
		pictureFn?: (jid: string, png: Buffer, caption: string) => Promise<{ sent: boolean; messageId?: string }>;
	}) {
		this.sendFn = sendFn;
		this.sendAttachmentFn = opts?.sendAttachmentFn || null;
		this.typingFn = opts?.typingFn || null;
		this.typingDoneFn = opts?.typingDoneFn || null;
		this.groupEngine = new GroupEngine({
			send: (jid, text) => this.sendFn(jid, text),
			react: opts?.reactFn,
			poll: opts?.pollFn,
			typing: opts?.typingFn,
			typingDone: opts?.typingDoneFn,
		});
		const pictureFn = opts?.pictureFn;
		this.life = new LifeEngine({
			io: {
				picture: pictureFn && (async (jid, svg, caption) => pictureFn(jid, await townPng(svg), caption)),
				send: (jid, text) => this.sendFn(jid, text),
				react: opts?.reactFn,
				poll: opts?.pollFn,
				typing: opts?.typingFn,
				typingDone: opts?.typingDoneFn,
			},
			store: lifeStore,
			complete: (brief, o) => groupCompletion(brief.system, brief.user, o),
		});
	}

	/**
	 * The group engine's clock: diary entries after a lull, agreement
	 * reminders and the occasional conversation starter. Started once, by the
	 * process that owns the WhatsApp socket.
	 */
	startGroupScheduler(): void {
		if (this.groupTimer) return;
		// One pass at a time: a slow pass must never overlap the next and send twice.
		let running = false;
		const run = () => {
			if (running) return;
			running = true;
			void listGroupPolicies()
				.then(async (groups) => {
					const playing = await Promise.all(groups.map((g) => lifeStore.lifeFor(g.jid)));
					await this.groupEngine.tick(groups.filter((_, i) => !playing[i]));
				})
				.catch((err) => console.warn('[wa-group] scheduler pass failed:', err instanceof Error ? err.message : err))
				.finally(() => {
					running = false;
				});
		};
		this.groupTimer = setInterval(run, GROUP_TICK_MS);
		this.groupTimer.unref?.();
		setTimeout(run, 60_000).unref?.();
		this.startLife();
	}

	private startLife(): void {
		let running = false;
		this.lifeTimer = setInterval(() => {
			if (running) return;
			running = true;
			void (async () => {
				for (const game of await lifeStore.liveGames()) {
					// A group switched off on the panel is left alone, game or not.
					if (!(await getGroup(game.jid))?.enabled) continue;
					await this.life.tick(game).catch((err) => console.warn('[wa-life] pass failed:', err instanceof Error ? err.message : err));
				}
			})()
				.catch((err) => console.warn('[wa-life] scheduler pass failed:', err instanceof Error ? err.message : err))
				.finally(() => {
					running = false;
				});
		}, LIFE_TICK_MS);
		this.lifeTimer.unref?.();
	}

	/** A vote on a poll: only the game reads them, and only on its own polls. */
	async handlePollVote(vote: WhatsAppPollVote): Promise<void> {
		const game = await lifeStore.lifeFor(vote.groupId);
		if (game) await this.life.vote(game, { number: vote.from, pollId: vote.pollId, read: vote.read });
	}

	isResetCommand(text: string): boolean {
		const cmd = text.trim().toLowerCase();
		return cmd === '/clear' || cmd === '/new';
	}

	/** Get or create a jkai_conversations row for this phone number. */
	private async ensureConversation(phoneNumber: string): Promise<string> {
		const [existing] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(and(eq(conversations.whatsappPhoneNumber, phoneNumber), eq(conversations.principalId, 'owner')))
			.limit(1);

		if (existing) return existing.id;

		// A WhatsApp thread is a jkai conversation like any other, so it opens on
		// the `chat` workload rather than the raw site default.
		const modelContext = await resolveChatTurnModel();
		const [created] = await db
			.insert(conversations)
			.values({
				source: 'whatsapp',
				whatsappPhoneNumber: phoneNumber,
				modelProvider: modelContext.provider,
				modelId: modelContext.modelId,
			})
			.returning({ id: conversations.id });

		return created.id;
	}

	/**
	 * Who may reach handleMessage, decided by the socket before any media is
	 * downloaded. The owner's DMs always; a contact's DM if they are Guest or
	 * Trusted; a group message only in an enabled group and not from a blocked
	 * member. Every group, and every member who writes in one, is recorded so
	 * the contacts panel can list them for John to enable, name and tier.
	 */
	async admit(info: { from: string; groupId?: string; groupName?: string; pushName?: string }): Promise<boolean> {
		const owner = isOwnerNumber(info.from);
		try {
			if (info.groupId) {
				await noteGroupSeen(info.groupId, info.groupName);
				if (!owner) await noteParticipantSeen(info.from, info.pushName, info.groupId);
				const group = await getGroup(info.groupId);
				if (!group?.enabled) return false;
				if (owner) return true;
				return (await getContact(info.from))?.tier !== 'blocked';
			}
			if (owner) return true;
			const contact = await getContact(info.from);
			return contact?.tier === 'guest' || contact?.tier === 'trusted';
		} catch (err) {
			// Fail closed for everyone but the owner's own DMs.
			console.error('[whatsapp] admit check failed:', err instanceof Error ? err.message : err);
			return owner && !info.groupId;
		}
	}

	async handleMessage(msg: WhatsAppInboundMessage): Promise<void> {
		const { from, replyJid } = msg;
		const replyTo = replyJid || from;
		const isOwner = isOwnerNumber(from);

		if (msg.isGroup && msg.groupId) {
			await this.handleGroupMessage(msg, isOwner);
			return;
		}

		// Everyone but the owner runs a SHARED-AUDIENCE turn on their own thread
		// (./contact-policy): never the owner's tools, memory or private reads.
		// Someone with no Guest or Trusted tier is refused here, before the
		// intercepts (daydream feedback is not owner-gated) and before any
		// conversation row or chatTurn.
		if (!isOwner) {
			const contact = await getContact(from).catch(() => null);
			const plan = planTurn({ isOwner: false, number: from, contact, group: null, pushName: msg.pushName });
			if (plan.kind !== 'shared') {
				console.log(`[whatsapp] Refused a DM from a number that is not the owner (${plan.kind === 'ignore' ? plan.reason : plan.kind})`);
				await this.sendFn(replyTo, NON_OWNER_REPLY).catch(() => {});
				return;
			}
			await this.recordAndReply(msg, plan, replyTo, { store: false });
			return;
		}

		await this.handleOwnerMessage(msg, replyTo);
	}

	private lastChimeIn = new Map<string, number>();

	/**
	 * A group message, on the group engine. Nothing here reaches Core: the
	 * message goes into the group's own transcript, and a reply (if one is
	 * due) is written by the engine with the group's own prompt and memory.
	 */
	private async handleGroupMessage(msg: WhatsAppInboundMessage, isOwner: boolean): Promise<void> {
		const groupJid = msg.groupId!;
		const [group, contact] = await Promise.all([getGroup(groupJid), isOwner ? Promise.resolve(null) : getContact(msg.from)]);
		const plan = planTurn({ isOwner, number: msg.from, contact, group, groupJid, pushName: msg.pushName });
		if (plan.kind !== 'shared' || !group) return;
		const game = await lifeStore.lifeFor(groupJid);
		if (game) {
			// Only what is said to the game is read; nothing is added to the group's transcript.
			await this.life
				.handle(game, {
					number: msg.from,
					name: plan.speaker,
					owner: isOwner,
					text: msg.text ?? '',
					toGame: !!msg.repliesToMe || !!msg.mentionsMe,
					quotedId: msg.quotedId,
					target: msg.messageId ? { id: msg.messageId, participant: msg.participantJid } : null,
				})
				.catch((err) => console.error('[wa-life] message failed:', err instanceof Error ? err.message : err));
			return;
		}
		const engine = this.groupEngine;
		try {
			await engine.record(group, msg, plan.speaker);
		} catch (err) {
			console.error('[wa-group] could not record a message:', err instanceof Error ? err.message : err);
			return;
		}
		// A listen-only group never hears from jkai, commands included.
		if (group.engagement === 'listen') return;
		if (await engine.handleCommand(group, msg.text ?? '').catch(() => false)) return;

		const ctx = {
			speaker: plan.speaker,
			speakerReadOnly: !isOwner && contact?.readOnly === true,
			speakerNeverShare: isOwner ? '' : (contact?.neverShare ?? ''),
			target: msg.messageId ? { id: msg.messageId, participant: msg.participantJid } : null,
			quotedId: msg.quotedId,
		};
		const disposition = groupDisposition(group, {
			text: msg.text ?? '',
			mentionsMe: !!msg.mentionsMe,
			repliesToMe: !!msg.repliesToMe,
		});
		if (disposition === 'reply') {
			await engine.reply(group, ctx);
			return;
		}
		// "jkai quiet": only an explicit mention gets through until it lapses.
		const muted = group.engine?.mutedUntil && group.engine.mutedUntil.getTime() > Date.now();
		if (muted) return;
		// Whether to join in depends on what the picture shows.
		await engine.looked(group);
		const recent = await engine.flowRows(group, 12);
		const transcript = recent.map((r) => ({ role: r.role, content: r.content }));
		// jkai just spoke: keep the conversation going. The person it answered
		// carrying on is talking to it — no model gets a veto over that. Someone
		// else speaking gets a check biased to reply. No chime-in cooldown here.
		const follow = followOnDecision(recent, {
			mode: group.followOn ?? 'anyone',
			windowMinutes: group.followOnMinutes ?? DEFAULT_FOLLOW_ON_MINUTES,
		});
		if (follow === 'reply') {
			await engine.reply(group, ctx);
			return;
		}
		if (follow === 'check') {
			if (await shouldChimeIn(transcript, { followOn: true, groupModel: true })) await engine.reply(group, ctx);
			return;
		}
		if (disposition !== 'consider') return;
		const last = this.lastChimeIn.get(groupJid) ?? 0;
		const cooldownMs = (group.chimeCooldownMinutes ?? DEFAULT_CHIME_COOLDOWN_MINUTES) * 60_000;
		if (Date.now() - last < cooldownMs) return;
		if (!(await shouldChimeIn(transcript, { groupModel: true }))) return;
		this.lastChimeIn.set(groupJid, Date.now());
		await engine.reply(group, ctx);
	}

	/**
	 * Save the inbound message on the audience's thread and, unless `store`,
	 * answer it with a shared-audience turn. Group rows are prefixed with the
	 * speaker so the model can tell people apart. Returns the thread id.
	 */
	private async recordAndReply(
		msg: WhatsAppInboundMessage,
		plan: Extract<TurnPlan, { kind: 'shared' }>,
		replyTo: string,
		opts: { store: boolean },
	): Promise<string | null> {
		try {
			const convId = await this.ensureThread(plan.address, plan.threadPrincipalId);
			const body = this.displayText(msg);
			const content = msg.isGroup ? `[${plan.speaker}]: ${body}` : body;
			const [userMsg] = await db
				.insert(orchestratorChats)
				.values({ conversationId: convId, role: 'user', content, metadata: { channel: 'whatsapp', speaker: plan.speaker } })
				.returning({ id: orchestratorChats.id });
			if (opts.store) return convId;
			const attachment = await this.saveInboundMedia(msg, convId, userMsg.id);
			await this.runSharedTurn(convId, plan, replyTo, attachment);
			return convId;
		} catch (err) {
			console.error('[whatsapp-bridge] shared message failed:', err instanceof Error ? err.message : err);
			return null;
		}
	}

	/** Run one shared-audience turn on a thread whose latest row is the message to answer. */
	/** Threads with a shared turn running, and the follow-up queued behind it (if any). */
	private inFlight = new Map<string, { plan: Extract<TurnPlan, { kind: 'shared' }>; replyTo: string } | null>();

	/**
	 * One shared turn at a time per thread. Messages that should be answered
	 * while jkai is still writing get ONE more reply between them afterwards,
	 * rather than a reply each, or none.
	 */
	private async runSharedTurn(
		convId: string,
		plan: Extract<TurnPlan, { kind: 'shared' }>,
		replyTo: string,
		attachment: JkaiAttachment | null = null,
	): Promise<void> {
		if (this.inFlight.has(convId)) {
			this.inFlight.set(convId, { plan, replyTo });
			return;
		}
		this.inFlight.set(convId, null);
		try {
			await this.runSharedTurnOnce(convId, plan, replyTo, attachment);
			for (let i = 0; i < 3; i++) {
				const next = this.inFlight.get(convId);
				if (!next) break;
				this.inFlight.set(convId, null);
				await this.runSharedTurnOnce(convId, next.plan, next.replyTo);
			}
		} finally {
			this.inFlight.delete(convId);
		}
	}

	private async runSharedTurnOnce(
		convId: string,
		plan: Extract<TurnPlan, { kind: 'shared' }>,
		replyTo: string,
		attachment: JkaiAttachment | null = null,
	): Promise<void> {
		try {
			await this.typingFn?.(replyTo);
			// The reply is stamped with when jkai read the thread, so messages
			// that arrive while it writes sort AFTER it and are answered next.
			const readAt = new Date();
			const history = await this.getConversationHistory(convId, SHARED_HISTORY_ROWS);
			const current = history[history.length - 1];
			const modelContext = await resolveChatTurnModel();
			// This chat's own memories, by its own key — never anyone else's.
			const memories = plan.memoryChat
				? (await listChatMemories(plan.memoryChat).catch(() => [])).map((m) => m.content)
				: [];
			const basePrompt = await getSharedPrompt();
			const turn = await chatTurn(
				{ text: current?.content ?? '', attachments: attachment ? [attachment] : [] },
				history.slice(0, -1),
				{
					modelContext,
					priceSnapshot: null,
					conversationId: convId,
					// Sent as the whitelist too, so even a Core that ignored the
					// audience could not offer more — and its reply is dropped below.
					toolWhitelist: plan.allow,
					envelope: { surface: 'whatsapp' },
					audience: {
						threadPrincipalId: plan.threadPrincipalId,
						label: plan.label,
						speaker: plan.speaker,
						neverShare: plan.neverShare,
						allow: plan.allow,
						basePrompt,
						persona: plan.persona,
						instructions: plan.instructions,
						memories,
					},
				},
			);
			await this.typingDoneFn?.(replyTo);
			if (!turn.audienceApplied) {
				// An older Core ran this as an owner turn, with the owner's memory
				// in its prompt. Nothing it wrote may reach anyone else.
				console.error('[whatsapp-bridge] Core did not apply the shared audience — reply withheld');
				return;
			}
			const [assistantMsg] = await db
				.insert(orchestratorChats)
				.values({ conversationId: convId, role: 'assistant', content: turn.response, metadata: assistantTurnMetadata(turn, 'whatsapp'), createdAt: readAt })
				.returning({ id: orchestratorChats.id });
			await this.sendReply(replyTo, turn.response, assistantMsg?.id);
			if (plan.memoryChat) {
				// Fire-and-forget: note what is worth keeping, for this chat only.
				const recentRows = [...history, { role: 'assistant', content: turn.response }].slice(-16);
				void noteChatMemories(plan.memoryChat, recentRows.map((r) => ({ role: r.role, content: r.content })));
			}
		} catch (err) {
			await this.typingDoneFn?.(replyTo);
			console.error('[whatsapp-bridge] shared turn failed:', err instanceof Error ? err.message : err);
		}
	}

	/** The thread for an address and principal, created on first use. */
	private async ensureThread(address: string, principalId: string): Promise<string> {
		const [existing] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(and(eq(conversations.whatsappPhoneNumber, address), eq(conversations.principalId, principalId)))
			.limit(1);
		if (existing) return existing.id;
		const modelContext = await resolveChatTurnModel();
		const [created] = await db
			.insert(conversations)
			.values({
				source: 'whatsapp',
				whatsappPhoneNumber: address,
				principalId,
				modelProvider: modelContext.provider,
				modelId: modelContext.modelId,
			})
			.returning({ id: conversations.id });
		return created.id;
	}

	private displayText(msg: WhatsAppInboundMessage): string {
		return !msg.text && msg.mediaKind
			? msg.mediaKind === 'audio' ? '[voice note]'
				: msg.mediaKind === 'image' ? '[image]'
				: msg.mediaKind === 'video' ? '[video]'
				: `[document: ${msg.mediaFilename ?? 'file'}]`
			: msg.text;
	}

	private async saveInboundMedia(msg: WhatsAppInboundMessage, convId: string, messageId: string): Promise<JkaiAttachment | null> {
		if (!msg.mediaKind || !msg.mediaBuffer || !msg.mediaMimeType) return null;
		const ext = extensionForMime(msg.mediaMimeType);
		const { diskPath, sizeBytes } = await saveBuffer(msg.mediaBuffer, ext);
		const [row] = await db.insert(jkaiAttachments).values({
			conversationId: convId,
			messageId,
			source: 'whatsapp',
			kind: msg.mediaKind === 'document' ? 'document' : msg.mediaKind,
			mimeType: msg.mediaMimeType,
			originalName: msg.mediaFilename ?? null,
			sizeBytes,
			diskPath,
			duration: msg.mediaDuration ?? null,
			metadata: { whatsappMessageId: msg.messageId },
		}).returning();
		return row;
	}

	/** Send a reply, with any attachments the turn generated. */
	private async sendReply(replyTo: string, responseText: string, assistantMsgId: string | undefined): Promise<void> {
		const generatedAtts = assistantMsgId
			? await db.select().from(jkaiAttachments).where(eq(jkaiAttachments.messageId, assistantMsgId))
			: [];
		if (generatedAtts.length === 0 || !this.sendAttachmentFn) {
			await this.sendFn(replyTo, responseText);
			return;
		}
		let captionSent = false;
		for (const att of generatedAtts) {
			if (!captionSent && (att.kind === 'image' || att.kind === 'document')) {
				await this.sendAttachmentFn(replyTo, att, responseText);
				captionSent = true;
			} else {
				await this.sendAttachmentFn(replyTo, att);
			}
		}
		if (!captionSent) await this.sendFn(replyTo, responseText);
	}

	/** John's own DM: his turn, with his tools and reply codes, as it always was. */
	private async handleOwnerMessage(msg: WhatsAppInboundMessage, replyTo: string): Promise<void> {
		const { from, text } = msg;

		if (this.isResetCommand(text)) {
			await this.clearConversation(from);
			await this.sendFn(replyTo, 'Conversation cleared. What can I help with?');
			return;
		}

		// D2/D3 — owner-inbound intercept: an "APPROVE <code>" / "DENY <code>"
		// (yes/no) approval reply, then a whatsapp-trigger keyword dispatch, BEFORE
		// falling through to general chat. Shared with the delegated-mode HTTP entry
		// point (/api/whatsapp/inbound) so both topologies run identical logic.
		// Imported lazily: the intercept pulls engine-resume → the eager node-
		// registry barrel, which must not widen the bridge's static import graph.
		const { interceptOwnerInbound } = await import('./inbound-intercept');
		const intercept = await interceptOwnerInbound(from, text ?? '');
		if (intercept.handled) {
			if (intercept.reply) await this.sendFn(replyTo, intercept.reply);
			return;
		}

		try {
			// Show typing indicator
			await this.typingFn?.(replyTo);

			const convId = await this.ensureConversation(from);

			// Build display text — use placeholder for media-only messages
			const displayText = !msg.text && msg.mediaKind
				? msg.mediaKind === 'audio' ? '[voice note]'
					: msg.mediaKind === 'image' ? '[image]'
					: msg.mediaKind === 'video' ? '[video]'
					: `[document: ${msg.mediaFilename ?? 'file'}]`
				: msg.text;

			// Save user message
			const [userMsg] = await db.insert(orchestratorChats).values({
				conversationId: convId,
				role: 'user',
				content: displayText,
				// The channel this row arrived on. The thread is WhatsApp's, but
				// the owner can also type into it on the web, and those rows say
				// 'web' — so the label is read per message, not off the thread.
				metadata: { channel: 'whatsapp' },
			}).returning({ id: orchestratorChats.id });

			// Save media attachment if present
			let attachment: JkaiAttachment | null = null;
			if (msg.mediaKind && msg.mediaBuffer && msg.mediaMimeType) {
				const ext = extensionForMime(msg.mediaMimeType);
				const { diskPath, sizeBytes } = await saveBuffer(msg.mediaBuffer, ext);
				const [row] = await db.insert(jkaiAttachments).values({
					conversationId: convId,
					messageId: userMsg.id,
					source: 'whatsapp',
					kind: msg.mediaKind === 'document' ? 'document' : msg.mediaKind,
					mimeType: msg.mediaMimeType,
					originalName: msg.mediaFilename ?? null,
					sizeBytes,
					diskPath,
					duration: msg.mediaDuration ?? null,
					metadata: { whatsappMessageId: msg.messageId },
				}).returning();
				attachment = row;
			}

			// Load conversation history
			const history = await this.getConversationHistory(convId);
			const priorHistory = history.slice(0, -1);

			// The WhatsApp flow has no pinned conversation, so the turn runs on the
			// `chat` workload — the same row on /admin/ops/costs that new web threads
			// open on, rather than the raw site default every background role shares.
			const modelContext = await resolveChatTurnModel();
			// The turn itself runs on SR-Jkai-Core, which owns chat. This bridge
			// keeps what is WhatsApp's: the socket, the thread row and the media.
			const turn = await chatTurn(
				{ text: displayText, attachments: attachment ? [attachment] : [] },
				priorHistory,
				// The explicit WhatsApp list (./tool-whitelist): reads and thread
				// outputs, plus the confirm-by-code mutates, which Core freezes for
				// John's reply code rather than runs. Here and not inside chatTurn,
				// which the follow-up queue shares for web threads.
				{
					modelContext,
					priceSnapshot: null,
					conversationId: convId,
					toolWhitelist: [...WHATSAPP_TOOL_WHITELIST],
					confirmByCode: [...WHATSAPP_CONFIRM_BY_CODE],
					// Plain text, short: Core's WhatsApp overlay matches what
					// format.ts can carry.
					envelope: { surface: 'whatsapp' },
				},
			);
			let responseText = turn.response;
			// A call Core froze for a reply code: ask for it under the reply,
			// bound to this sender's number and this thread (./reply-code).
			if (turn.confirm) {
				const { askForReplyCode } = await import('./reply-code.server');
				responseText = `${responseText.trim()}\n\n${await askForReplyCode(from, convId, turn.confirm)}`;
			}

			// Stop typing, save and send
			await this.typingDoneFn?.(replyTo);

			// Stamped like the web route does, so the thread inspector's Memory
			// mode reads THIS turn rather than the last web turn before it.
			const [assistantMsg] = await db.insert(orchestratorChats).values({
				conversationId: convId,
				role: 'assistant',
				content: responseText,
				metadata: assistantTurnMetadata(turn, 'whatsapp'),
			}).returning({ id: orchestratorChats.id });

			// Fetch attachments generated by tools during the assistant turn
			const assistantMsgId = assistantMsg?.id;
			const generatedAtts = assistantMsgId
				? await db.select().from(jkaiAttachments).where(eq(jkaiAttachments.messageId, assistantMsgId))
				: [];

			if (generatedAtts.length === 0) {
				await this.sendFn(replyTo, responseText);
			} else if (this.sendAttachmentFn) {
				let captionSent = false;
				for (const att of generatedAtts) {
					if (!captionSent && (att.kind === 'image' || att.kind === 'document')) {
						await this.sendAttachmentFn(replyTo, att, responseText);
						captionSent = true;
					} else {
						await this.sendAttachmentFn(replyTo, att);
					}
				}
				if (!captionSent) await this.sendFn(replyTo, responseText);
			} else {
				await this.sendFn(replyTo, responseText);
			}
		} catch (err: unknown) {
			await this.typingDoneFn?.(replyTo);
			const errMsg = err instanceof Error ? err.message : 'Unknown error';
			console.error(`[whatsapp-bridge] Error handling message from ${from}:`, errMsg);
			await this.sendFn(replyTo, 'Something went wrong. Try again in a moment.');
		}
	}

	private async getConversationHistory(
		conversationId: string,
		latest?: number,
	): Promise<HistoryMessage[]> {
		const rows = latest
			? (
					await db
						.select()
						.from(orchestratorChats)
						.where(eq(orchestratorChats.conversationId, conversationId))
						.orderBy(desc(orchestratorChats.createdAt))
						.limit(latest)
				).reverse()
			: await db
					.select()
					.from(orchestratorChats)
					.where(eq(orchestratorChats.conversationId, conversationId))
					.orderBy(asc(orchestratorChats.createdAt));

		return rows.map((r) => ({
			role: r.role,
			content: r.content,
			attachments: [],
			createdAt: r.createdAt,
		}));
	}

	private async clearConversation(phoneNumber: string): Promise<void> {
		// Find the conversation for this phone number
		const [conv] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(and(eq(conversations.whatsappPhoneNumber, phoneNumber), eq(conversations.principalId, 'owner')))
			.limit(1);

		if (conv) {
			await db
				.delete(orchestratorChats)
				.where(eq(orchestratorChats.conversationId, conv.id));
		}
	}
}
