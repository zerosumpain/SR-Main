import makeWASocket, {
	fetchLatestBaileysVersion,
	fetchLatestWaWebVersion,
	makeCacheableSignalKeyStore,
	DisconnectReason,
	downloadMediaMessage
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import { existsSync, mkdirSync, renameSync } from 'fs';
import { useAtomicMultiFileAuthState } from './auth-state';
import { readPollVote } from './poll-vote';
import { readBuffer } from '$lib/jkai/media/storage';
import type { JkaiAttachment } from '$lib/db/schema';
import { whatsappBridgeHeaders, whatsappBridgeUrl } from '$lib/config/whatsapp-bridge';
import { ownsWhatsAppSession } from '$lib/server/service-role';
import { isAllowedSender, normaliseAllowList, normaliseNumber, resolveGroupParticipant, resolveSender } from './sender';
import type {
	WhatsAppServiceStatus,
	WhatsAppServiceState,
	WhatsAppInboundMessage,
	WhatsAppPollVote,
	WhatsAppSendResult
} from './types';

type MessageHandler = (msg: WhatsAppInboundMessage) => void;
/** Who may reach the handler: decided before media is downloaded. */
export type AdmitFn = (info: { from: string; groupId?: string; groupName?: string; pushName?: string }) => Promise<boolean>;

export class WhatsAppService {
	private sock: ReturnType<typeof makeWASocket> | null = null;
	private status: WhatsAppServiceStatus = 'disconnected';
	private qrCode: string | null = null;
	private connectedNumber: string | null = null;
	private allowedNumbers: Set<string> = new Set();
	private messageHandler: MessageHandler | null = null;
	private pollVoteHandler: ((vote: WhatsAppPollVote) => void) | null = null;
	private admitFn: AdmitFn | null = null;
	private reconnectAttempts = 0;
	private saveCreds: (() => Promise<void>) | null = null;
	private credsWriteQueue: Promise<void> = Promise.resolve();
	/** Where the session lives, remembered from connect() so unpair() can archive it. */
	private authDir: string | null = null;
	/**
	 * Sockets unpair() has taken over. Baileys buffers events, so a logged-out
	 * socket's 'close' arrives AFTER unpair() has archived the session (seen live
	 * on the first unpair) — and its handler would then archive again and mark
	 * the NEW connection disconnected. Every event from a retired socket is ignored.
	 */
	private retiredSockets = new WeakSet<object>();

	// Delegated mode: when a bridge URL is set we don't run our own Baileys
	// client (which would fight the owning process for the paired session and
	// loop on failed QR-pair attempts). Instead, every outbound send POSTs to
	// the bridge's HTTP API, and inbound is relayed back to us.
	//
	// A WhatsApp worker deployed beside the web app reads the SAME
	// EnvironmentFile, so reading this variable alone would make it see a
	// bridge URL and forward its sends — to itself. The process that OWNS the
	// session is never delegated, whatever the environment says.
	private bridgeUrl: string | null =
		typeof process !== 'undefined' && !ownsWhatsAppSession() ? whatsappBridgeUrl() : null;
	private get delegated(): boolean { return this.bridgeUrl !== null; }

	getState(): WhatsAppServiceState {
		return {
			status: this.status,
			qrCode: this.qrCode,
			connectedNumber: this.connectedNumber
		};
	}

	setAllowedNumbers(numbers: string[]): void {
		this.allowedNumbers = normaliseAllowList(numbers);
	}

	/** Fails closed: an empty allow-list admits nobody (see `./sender`). */
	isAllowed(number: string): boolean {
		return isAllowedSender(this.allowedNumbers, number);
	}

	/**
	 * Who may reach the message handler at all, decided BEFORE any media is
	 * downloaded. Set by the bridge from the contacts panel; without it the
	 * boot-time allow-list decides, for DMs only, as it always did.
	 */
	setAdmit(fn: AdmitFn): void {
		this.admitFn = fn;
	}

	/** Whether a JID is this device's own account (by phone number or LID). */
	private isMe(jid: string | null | undefined): boolean {
		if (!jid) return false;
		const user = (this.sock as any)?.user;
		const mine = [user?.id, user?.lid].filter(Boolean).map((j: string) => normaliseNumber(j));
		const n = normaliseNumber(jid);
		return !!n && mine.includes(n);
	}

	private groupNames = new Map<string, { name: string; at: number }>();

	private async groupName(jid: string): Promise<string | undefined> {
		const hit = this.groupNames.get(jid);
		if (hit && Date.now() - hit.at < 60 * 60_000) return hit.name;
		try {
			const meta = await (this.sock as any)?.groupMetadata?.(jid);
			const name = typeof meta?.subject === 'string' ? meta.subject : '';
			this.groupNames.set(jid, { name, at: Date.now() });
			return name || undefined;
		} catch {
			return hit?.name;
		}
	}

	onMessage(handler: MessageHandler): void {
		this.messageHandler = handler;
	}

	/** Votes on polls in admitted groups. */
	onPollVote(handler: (vote: WhatsAppPollVote) => void): void {
		this.pollVoteHandler = handler;
	}

	private async takePollVote(msg: any): Promise<void> {
		const groupId = msg.key.remoteJid || '';
		const update = msg.message.pollUpdateMessage;
		const pollId = update?.pollCreationMessageKey?.id;
		if (!this.pollVoteHandler || !groupId.endsWith('@g.us') || !pollId || !update.vote) return;
		const author = await resolveGroupParticipant(msg.key, (lid) =>
			(this.sock as any)?.signalRepository?.lidMapping?.getPNForLID?.(lid) ?? Promise.resolve(null),
		);
		if (!author.number || !this.admitFn || !(await this.admitFn({ from: author.number, groupId }))) return;
		const me = (this.sock as any)?.user;
		this.pollVoteHandler({
			from: author.number,
			groupId,
			pollId,
			read: (secret, options) =>
				readPollVote(update.vote, {
					pollId,
					secret,
					options,
					creators: [me?.id, me?.lid],
					voters: [msg.key.participant, msg.key.participantAlt, `${author.number}@s.whatsapp.net`],
				}),
		});
	}

	toJid(phoneNumber: string): string {
		// Strip every non-digit so panel-formatted numbers (e.g. "+44 7700900123",
		// "+44 (0) 7700 900123", "+44-7700-900123") all collapse to the
		// digits-only form Baileys/WhatsApp expects. Leaving a space in here
		// produces an invalid JID — the server silently drops the send and
		// Baileys logs "timed out waiting for message".
		const cleaned = phoneNumber.replace(/\D+/g, '');
		return `${cleaned}@s.whatsapp.net`;
	}

	fromJid(jid: string): string {
		return jid.split('@')[0].split(':')[0];
	}

	async connect(authDir: string): Promise<void> {
		if (this.status === 'connected' || this.status === 'connecting') return;

		// Delegated mode: don't pair our own Baileys. Probe the bridge once to
		// surface a connected/disconnected status correctly; outbound sends
		// will hit /send on every call regardless.
		if (this.delegated) {
			try {
				const res = await fetch(`${this.bridgeUrl}/health`, { signal: AbortSignal.timeout(3000) });
				// The worker answers 200 while LOGGED OUT, so res.ok alone reported a
				// dead session as connected and the send path believed it could send
				// while /admin/connections correctly said "scan a QR". The session
				// state is in the body, not the status line — same read as
				// $lib/connectors/probes.ts, which found this first.
				const health = (await res.json().catch(() => null)) as { status?: string } | null;
				this.status = res.ok && health?.status === 'connected' ? 'connected' : 'disconnected';
			} catch {
				// Bridge unreachable at boot is fine — it may still be coming up.
				// Sends will fail per-call with a clear error until it is live.
				this.status = 'disconnected';
			}
			this.qrCode = null;
			return;
		}

		this.status = 'connecting';
		this.qrCode = null;
		this.authDir = authDir;

		mkdirSync(authDir, { recursive: true });

		const { state, saveCreds } = await useAtomicMultiFileAuthState(authDir);
		this.saveCreds = saveCreds;
		const pairedAtConnect = Boolean(state.creds.registered || state.creds.me);

		// Baileys' own version file lags WhatsApp Web by months, and WhatsApp
		// refuses to link a client that old ("can't link new devices right
		// now"). Ask web.whatsapp.com first; the Baileys file is the fallback.
		const web = await fetchLatestWaWebVersion().catch(() => null);
		const { version } = web?.isLatest ? web : await fetchLatestBaileysVersion();
		console.log(`[whatsapp] Using WA Web version ${version.join('.')}`);

		this.sock = makeWASocket({
			auth: {
				creds: state.creds,
				keys: makeCacheableSignalKeyStore(state.keys, undefined as any)
			},
			version,
			printQRInTerminal: false,
			browser: ['strange-rambling', 'workflows', '1.0'],
			syncFullHistory: false,
			markOnlineOnConnect: true
		});

		this.sock.ev.on('creds.update', () => {
			this.credsWriteQueue = this.credsWriteQueue.then(async () => {
				try {
					// Atomic and written 0600 — see ./auth-state.
					await this.saveCreds?.();
				} catch (err) {
					console.error('[whatsapp] Failed to save credentials:', err);
				}
			});
		});

		const sock = this.sock;
		this.sock.ev.on('connection.update', (update: any) => {
			if (this.retiredSockets.has(sock)) return; // unpair() owns its end
			const { connection, lastDisconnect, qr } = update;

			if (qr) {
				this.status = 'qr_pending';
				this.qrCode = qr;
			}

			if (connection === 'open') {
				this.status = 'connected';
				this.qrCode = null;
				this.reconnectAttempts = 0;
				const rawId = this.sock?.user?.id;
				this.connectedNumber = rawId ? this.fromJid(rawId) : null;
				console.log(`[whatsapp] Connected as ${this.connectedNumber}`);
				// Show as online
				this.sock?.sendPresenceUpdate('available').catch(() => {});
			}

			if (connection === 'close') {
				const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
				const isLoggedOut = statusCode === DisconnectReason.loggedOut;

				// Always mark as disconnected so reconnect guard doesn't block
				this.status = 'disconnected';
				this.connectedNumber = null;
				this.qrCode = null; // a dead socket's QR can never be scanned
				this.sock = null;

				if (isLoggedOut) {
					// The creds belong to a device WhatsApp has removed; they will 401
					// forever. Archive them (never delete) and offer a fresh QR.
					const archived = `${authDir}-loggedout-${new Date().toISOString().replace(/[:.]/g, '-')}`;
					try {
						renameSync(authDir, archived);
						console.log(`[whatsapp] Logged out — session archived to ${archived}, offering a new QR`);
					} catch (err) {
						console.error('[whatsapp] Logged out — could not archive session:', err);
						return;
					}
					this.reconnectAttempts = 0;
					setTimeout(() => this.connect(authDir), 2000);
				} else if (statusCode === DisconnectReason.restartRequired) {
					// WhatsApp asks for exactly this right after a QR is scanned. It is
					// the second half of pairing, not a failure, so it must never be
					// refused by the attempt budget — that stranded a successful scan.
					console.log('[whatsapp] Restart required (pairing step) — reconnecting');
					setTimeout(() => this.connect(authDir), 500);
				} else if (!pairedAtConnect) {
					// Unpaired: the only "failure" is a QR nobody scanned yet. Keep
					// offering codes indefinitely so /whatsapp/connection always
					// has one, instead of going dark after ~15 minutes.
					setTimeout(() => this.connect(authDir), 5000);
				} else {
					// Paired and dropped (a WhatsApp 503, a network blip): keep trying,
					// backing off to once a minute. Giving up after five tries left the
					// bot offline for four hours on 2026-12-14 until a deploy restarted it.
					this.reconnectAttempts++;
					const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 60_000);
					console.log(
						`[whatsapp] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`
					);
					setTimeout(() => this.connect(authDir), delay);
				}
			}
		});

		this.sock.ev.on('messages.upsert', async (upsert: any) => {
			if (!this.messageHandler) return;
			const { messages } = upsert;

			for (const msg of messages) {
				if (!msg.message || msg.key.fromMe) continue;

				const content = msg.message;
				if (content.pollUpdateMessage) {
					await this.takePollVote(msg).catch((err) => console.warn('[whatsapp] poll vote not taken:', err instanceof Error ? err.message : err));
					continue;
				}

				// Extract text from standard text messages
				const plainText =
					content.conversation || content.extendedTextMessage?.text || '';

				// Detect media messages
				let mediaKind: 'image' | 'audio' | 'video' | 'document' | undefined;
				let mediaMimeType: string | undefined;
				let mediaFilename: string | undefined;
				let mediaBuffer: Buffer | undefined;
				let mediaDuration: number | undefined;
				let caption = '';

				if (content.imageMessage) {
					mediaKind = 'image';
					mediaMimeType = content.imageMessage.mimetype ?? 'image/jpeg';
					caption = content.imageMessage.caption ?? '';
				} else if (content.audioMessage) {
					mediaKind = 'audio';
					mediaMimeType = content.audioMessage.mimetype ?? 'audio/ogg';
					mediaDuration = content.audioMessage.seconds ?? undefined;
				} else if (content.videoMessage) {
					mediaKind = 'video';
					mediaMimeType = content.videoMessage.mimetype ?? 'video/mp4';
					mediaDuration = content.videoMessage.seconds ?? undefined;
					caption = content.videoMessage.caption ?? '';
				} else if (content.documentMessage) {
					mediaKind = 'document';
					mediaMimeType = content.documentMessage.mimetype ?? 'application/octet-stream';
					mediaFilename = content.documentMessage.fileName ?? undefined;
					caption = content.documentMessage.caption ?? '';
				}

				// Use caption as text for media messages, otherwise use plain text
				const text = caption || plainText;

				// Skip messages with no text and no media
				if (!text && !mediaKind) continue;

				const remoteJid = msg.key.remoteJid || '';
				const isGroup = remoteJid.endsWith('@g.us');
				const isLid = remoteJid.endsWith('@lid');

				if (isGroup) {
					// Who wrote it, as a phone number — fail closed like a DM.
					const author = await resolveGroupParticipant(msg.key, (lid) =>
						(this.sock as any)?.signalRepository?.lidMapping?.getPNForLID?.(lid) ?? Promise.resolve(null),
					);
					if (!author.number) {
						console.log('[whatsapp] Ignored a group message whose author could not be resolved to a number');
						continue;
					}
					const ctx =
						content.extendedTextMessage?.contextInfo ??
						content.imageMessage?.contextInfo ??
						content.videoMessage?.contextInfo ??
						content.documentMessage?.contextInfo ??
						content.audioMessage?.contextInfo;
					const mentioned: string[] = Array.isArray(ctx?.mentionedJid) ? ctx.mentionedJid : [];
					const groupName = await this.groupName(remoteJid);
					const pushName = typeof msg.pushName === 'string' ? msg.pushName : undefined;
					// The bridge decides from the contacts panel (and lists the
					// group and member there); no admit hook → groups stay ignored.
					const admitted = this.admitFn ? await this.admitFn({ from: author.number, groupId: remoteJid, groupName, pushName }) : false;
					if (!admitted) continue;
					if (mediaKind) {
						try {
							mediaBuffer = (await downloadMediaMessage(msg, 'buffer', {}, {
								logger: undefined as any,
								reuploadRequest: this.sock!.updateMediaMessage,
							})) as Buffer;
						} catch (err) {
							console.warn('[whatsapp] media download failed:', err);
						}
					}
					this.messageHandler({
						from: author.number,
						// Replies go to the group, never to the author privately.
						replyJid: remoteJid,
						text,
						timestamp: msg.messageTimestamp as number,
						messageId: msg.key.id || '',
						isGroup: true,
						groupId: remoteJid,
						groupName,
						pushName,
						mentionsMe: mentioned.some((j) => this.isMe(j)),
						repliesToMe: this.isMe(ctx?.participant),
						participantJid: typeof msg.key.participant === 'string' ? msg.key.participant : undefined,
						quotedId: typeof ctx?.stanzaId === 'string' ? ctx.stanzaId : undefined,
						quotedText: quotedTextOf(ctx?.quotedMessage),
						quotedImage: ctx?.quotedMessage?.imageMessage ? () => this.quotedPicture(remoteJid, ctx) : undefined,
						mediaKind,
						mediaMimeType,
						mediaFilename,
						mediaBuffer,
						mediaDuration,
					});
					continue;
				}

				// Who sent it, as a PHONE NUMBER, checked against the allow-list
				// before anything else is done with the message (media included).
				// A LID is resolved to its number; one that cannot be resolved is
				// refused rather than waved through, which is what used to happen
				// to every LID message (see `./sender`).
				const sender = await resolveSender(msg.key, (lid) =>
					(this.sock as any)?.signalRepository?.lidMapping?.getPNForLID?.(lid) ?? Promise.resolve(null),
				);
				if (!sender.number) {
					console.log(`[whatsapp] Blocked LID message that could not be resolved to a number (pushName: ${msg.pushName || 'unknown'})`);
					continue;
				}
				const from = sender.number;
				const admitted = this.admitFn
					? await this.admitFn({ from, pushName: typeof msg.pushName === 'string' ? msg.pushName : undefined })
					: this.isAllowed(from);
				if (!admitted) {
					console.log(`[whatsapp] Blocked message from unapproved ${isLid ? 'LID sender' : 'number'}`);
					continue;
				}

				// Download media bytes if present
				if (mediaKind) {
					try {
						const stream = await downloadMediaMessage(msg, 'buffer', {}, {
							logger: undefined as any,
							reuploadRequest: this.sock!.updateMediaMessage,
						});
						mediaBuffer = stream as Buffer;
					} catch (err) {
						console.warn('[whatsapp] media download failed:', err);
					}
				}

				this.messageHandler({
					from,
					replyJid: isLid ? remoteJid : undefined,
					text,
					timestamp: msg.messageTimestamp as number,
					messageId: msg.key.id || '',
					isGroup,
					groupId: isGroup ? remoteJid : undefined,
					mediaKind,
					mediaMimeType,
					mediaFilename,
					mediaBuffer,
					mediaDuration,
				});
			}
		});
	}

	/**
	 * Unlink this device from whichever WhatsApp account it is paired with, then
	 * offer a fresh QR.
	 *
	 * Built after the session was paired to the wrong account and the only way out
	 * was a shell on the VPS. A live socket is logged out properly, so the device
	 * also disappears from that phone's Linked devices; a dead one can only be
	 * dropped locally. Either way the session is archived (never deleted) and the
	 * next connect() starts unpaired, which is what puts a QR on
	 * /whatsapp/connection.
	 */
	async unpair(): Promise<{ loggedOut: boolean; archived: string | null }> {
		if (this.delegated) throw new Error('this process does not own the WhatsApp session');
		const authDir = this.authDir ?? 'data/whatsapp-auth';
		let loggedOut = false;
		try {
			const sock = this.sock;
			if (sock) this.retiredSockets.add(sock);
			if (sock && this.status === 'connected') {
				try {
					await sock.logout('unpaired from /whatsapp/connection');
					loggedOut = true;
				} catch (err) {
					console.error('[whatsapp] Unpair: logout failed, dropping the session locally:', err);
				}
			}
			if (this.sock) this.sock.end(undefined);
			this.sock = null;
			this.status = 'disconnected';
			this.qrCode = null;
			this.connectedNumber = null;
			this.reconnectAttempts = 0;

			let archived: string | null = null;
			if (existsSync(authDir)) {
				archived = `${authDir}-unpaired-${new Date().toISOString().replace(/[:.]/g, '-')}`;
				renameSync(authDir, archived);
			}
			console.log(`[whatsapp] Unpaired (logged out: ${loggedOut}); session archived to ${archived ?? '(none)'}`);
			return { loggedOut, archived };
		} finally {
			// Fresh, unpaired connect: offers QR codes until one is scanned.
			setTimeout(() => this.connect(authDir), 1000);
		}
	}

	async disconnect(): Promise<void> {
		if (this.sock) {
			this.sock.end(undefined);
			this.sock = null;
		}
		this.status = 'disconnected';
		this.qrCode = null;
		this.connectedNumber = null;
		this.reconnectAttempts = 0;
	}

	async sendTyping(to: string): Promise<void> {
		const jid = to.includes('@') ? to : this.toJid(to);
		if (this.delegated) {
			try {
				await fetch(`${this.bridgeUrl}/typing`, {
					method: 'POST',
					headers: whatsappBridgeHeaders(process.env, { 'Content-Type': 'application/json' }),
					body: JSON.stringify({ chatId: jid }),
					signal: AbortSignal.timeout(3000),
				});
			} catch {}
			return;
		}
		if (!this.sock || this.status !== 'connected') return;
		try {
			await this.sock.sendPresenceUpdate('composing', jid);
		} catch {}
	}

	async sendTypingDone(to: string): Promise<void> {
		// The bridge has no explicit "stop typing" endpoint; presence
		// resets on its own. No-op in delegated mode.
		if (this.delegated) return;
		if (!this.sock || this.status !== 'connected') return;
		try {
			const jid = to.includes('@') ? to : this.toJid(to);
			await this.sock.sendPresenceUpdate('paused', jid);
		} catch {}
	}

	async sendMessage(to: string, text: string): Promise<WhatsAppSendResult> {
		const jid = to.includes('@') ? to : this.toJid(to);

		if (this.delegated) {
			try {
				const res = await fetch(`${this.bridgeUrl}/send`, {
					method: 'POST',
					headers: whatsappBridgeHeaders(process.env, { 'Content-Type': 'application/json' }),
					body: JSON.stringify({ chatId: jid, message: text }),
					signal: AbortSignal.timeout(15_000),
				});
				if (!res.ok) {
					const body = await res.text().catch(() => '');
					return { sent: false, error: `WhatsApp bridge /send returned ${res.status}: ${body.slice(0, 200)}` };
				}
				const json = (await res.json().catch(() => ({}))) as { messageId?: string; id?: string };
				return { sent: true, messageId: json.messageId ?? json.id };
			} catch (err: unknown) {
				const msg = err instanceof Error ? err.message : 'Unknown error';
				return { sent: false, ...(err instanceof Error && err.name === 'TimeoutError' ? { unsure: true } : {}), error: `WhatsApp bridge unreachable: ${msg}` };
			}
		}

		if (!this.sock || this.status !== 'connected') {
			return { sent: false, error: 'WhatsApp not connected' };
		}

		try {
			const result = await this.sock.sendMessage(jid, { text });
			return { sent: true, messageId: result?.key?.id || undefined };
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : 'Unknown error';
			console.error('[whatsapp] Send failed:', message);
			return { sent: false, error: message };
		}
	}

	/** React to a message in a chat with one emoji ('' removes jkai's reaction). */
	async sendReaction(chatJid: string, target: { id: string; participant?: string }, emoji: string): Promise<WhatsAppSendResult> {
		if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
		try {
			const result = await this.sock.sendMessage(chatJid, {
				react: { text: emoji, key: { remoteJid: chatJid, id: target.id, participant: target.participant, fromMe: false } },
			});
			return { sent: true, messageId: result?.key?.id || undefined };
		} catch (err: unknown) {
			return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
		}
	}

	/** A native WhatsApp poll. Votes come back through onPollVote, readable with the secret returned here. */
	async sendPoll(chatJid: string, poll: { question: string; options: string[]; multi?: boolean }): Promise<WhatsAppSendResult> {
		if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
		try {
			const result = await this.sock.sendMessage(chatJid, {
				poll: { name: poll.question, values: poll.options, selectableCount: poll.multi ? poll.options.length : 1 },
			});
			const secret = result?.message?.messageContextInfo?.messageSecret;
			return { sent: true, messageId: result?.key?.id || undefined, ...(secret ? { pollSecret: Buffer.from(secret).toString('base64') } : {}) };
		} catch (err: unknown) {
			return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
		}
	}

	/** The picture a message replies to. WhatsApp's copy lasts a couple of weeks. */
	private async quotedPicture(chatJid: string, ctx: any): Promise<Buffer | null> {
		if (!this.sock) return null;
		const key = { remoteJid: chatJid, id: ctx.stanzaId, participant: ctx.participant, fromMe: this.isMe(ctx.participant) };
		return (await downloadMediaMessage({ key, message: ctx.quotedMessage } as any, 'buffer', {}, {
			logger: undefined as any,
			reuploadRequest: this.sock.updateMediaMessage,
		})) as Buffer;
	}

	/** A picture made here, straight from memory. */
	async sendPicture(chatJid: string, png: Buffer, caption: string): Promise<WhatsAppSendResult> {
		if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
		try {
			const result = await this.sock.sendMessage(chatJid, { image: png, mimetype: 'image/png', caption });
			return { sent: true, messageId: result?.key?.id || undefined };
		} catch (err: unknown) {
			return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
		}
	}

	async sendImage(to: string, att: JkaiAttachment, caption?: string): Promise<WhatsAppSendResult> {
		if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
		try {
			const jid = to.includes('@') ? to : this.toJid(to);
			const buf = await readBuffer(att.diskPath);
			const result = await this.sock.sendMessage(jid, {
				image: buf, mimetype: att.mimeType, caption: caption ?? undefined,
			});
			return { sent: true, messageId: result?.key?.id || undefined };
		} catch (err: unknown) {
			return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
		}
	}

	async sendAudio(to: string, att: JkaiAttachment): Promise<WhatsAppSendResult> {
		if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
		try {
			const jid = to.includes('@') ? to : this.toJid(to);
			const buf = await readBuffer(att.diskPath);
			const result = await this.sock.sendMessage(jid, {
				audio: buf, mimetype: att.mimeType, ptt: true,
			});
			return { sent: true, messageId: result?.key?.id || undefined };
		} catch (err: unknown) {
			return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
		}
	}

	async sendDocument(to: string, att: JkaiAttachment, caption?: string): Promise<WhatsAppSendResult> {
		if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
		try {
			const jid = to.includes('@') ? to : this.toJid(to);
			const buf = await readBuffer(att.diskPath);
			const result = await this.sock.sendMessage(jid, {
				document: buf, mimetype: att.mimeType,
				fileName: att.originalName ?? 'document',
				caption: caption ?? undefined,
			});
			return { sent: true, messageId: result?.key?.id || undefined };
		} catch (err: unknown) {
			return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
		}
	}

	async sendAttachment(to: string, att: JkaiAttachment, caption?: string): Promise<WhatsAppSendResult> {
		// Delegated mode: route every attachment through the bridge's
		// /send-media endpoint, which takes a filePath the bridge will read
		// directly. Works for both processes on homeserv because they share
		// the same user + filesystem.
		if (this.delegated) {
			const jid = to.includes('@') ? to : this.toJid(to);
			const mediaType =
				att.kind === 'image' ? 'image' :
				att.kind === 'audio' ? 'audio' :
				att.kind === 'video' ? 'video' : 'document';
			try {
				const res = await fetch(`${this.bridgeUrl}/send-media`, {
					method: 'POST',
					headers: whatsappBridgeHeaders(process.env, { 'Content-Type': 'application/json' }),
					body: JSON.stringify({
						chatId: jid,
						filePath: att.diskPath,
						mediaType,
						caption: caption ?? undefined,
						fileName: att.originalName ?? undefined,
					}),
					signal: AbortSignal.timeout(60_000),
				});
				if (!res.ok) {
					const body = await res.text().catch(() => '');
					return { sent: false, error: `WhatsApp bridge /send-media returned ${res.status}: ${body.slice(0, 200)}` };
				}
				const json = (await res.json().catch(() => ({}))) as { messageId?: string; id?: string };
				return { sent: true, messageId: json.messageId ?? json.id };
			} catch (err: unknown) {
				const msg = err instanceof Error ? err.message : 'Unknown error';
				return { sent: false, error: `WhatsApp bridge unreachable: ${msg}` };
			}
		}
		if (att.kind === 'image') return this.sendImage(to, att, caption);
		if (att.kind === 'audio') return this.sendAudio(to, att);
		if (att.kind === 'video') {
			if (!this.sock || this.status !== 'connected') return { sent: false, error: 'WhatsApp not connected' };
			try {
				const jid = to.includes('@') ? to : this.toJid(to);
				const buf = await readBuffer(att.diskPath);
				const result = await this.sock.sendMessage(jid, { video: buf, mimetype: att.mimeType, caption });
				return { sent: true, messageId: result?.key?.id || undefined };
			} catch (err: unknown) {
				return { sent: false, error: err instanceof Error ? err.message : 'Unknown error' };
			}
		}
		return this.sendDocument(to, att, caption);
	}
}

// Singleton instance
let _instance: WhatsAppService | null = null;

export function getWhatsAppService(): WhatsAppService {
	if (!_instance) {
		_instance = new WhatsAppService();
	}
	return _instance;
}

/** The text of a quoted message, if it had any (trimmed for the transcript). */
function quotedTextOf(q: any): string | undefined {
	if (!q || typeof q !== 'object') return undefined;
	const t = q.conversation || q.extendedTextMessage?.text || q.imageMessage?.caption || q.videoMessage?.caption || q.pollCreationMessage?.name || q.pollCreationMessageV3?.name;
	return typeof t === 'string' && t.trim() ? t.trim().slice(0, 300) : undefined;
}
