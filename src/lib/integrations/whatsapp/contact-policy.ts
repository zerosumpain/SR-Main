/**
 * Who jkai talks to on WhatsApp, and what it may do and share for them. PURE.
 *
 * Every non-owner turn runs on SR-Jkai-Core as a SHARED-AUDIENCE turn
 * (Core `$lib/jkai/member-chat/audience`): its own persona, none of John's
 * memory, graph, email or files in the prompt, its own thread, and only the
 * tools listed here — which Core cuts again to its closed AUDIENCE_TOOLS set.
 * So a capability is the only way anything about John reaches anyone else, and
 * each one is a named, read-only slice.
 *
 * Tiers (per contact): 'blocked', 'guest', 'trusted', and 'unlisted' for
 * someone seen in a group whom John never set — Guest level in an enabled
 * group, ignored in a DM. The owner is never a contact row.
 *
 * Groups: everyone in a group reads every reply, so a group's CEILING caps it,
 * whoever asks — John included. A reply runs with the capabilities that BOTH
 * the group and the asker have.
 *
 * Spec: the WhatsApp contacts panel, 2026-12-13 (PR description).
 */

export type ContactTier = 'unlisted' | 'blocked' | 'guest' | 'trusted';
export type Level = 'guest' | 'trusted';
export type Engagement = 'addressed' | 'chime_in' | 'listen';

export const CONTACT_TIERS: readonly ContactTier[] = ['unlisted', 'blocked', 'guest', 'trusted'];
export const LEVELS: readonly Level[] = ['guest', 'trusted'];
export const ENGAGEMENTS: readonly Engagement[] = ['addressed', 'chime_in', 'listen'];

export interface Capability {
	id: string;
	label: string;
	/** What it lets jkai share, in John's terms. */
	description: string;
	/** The lowest level that may be granted it. */
	minLevel: Level;
	/** On by default at these levels (overrides flip it). */
	defaultOn: readonly Level[];
	tools: readonly string[];
	/** Its tools save something (even only into the chat): off in a read-only chat. */
	writes?: boolean;
}

/**
 * The closed catalogue. Mail, memory, notes, files, location history and
 * anything that acts (home control, sending, scheduling) are deliberately NOT
 * here: they are never offered in a chat someone else can read.
 */
export const CAPABILITIES: readonly Capability[] = [
	{
		id: 'web',
		label: 'Web and news',
		description: 'Search the web and the news, and read a public page.',
		minLevel: 'guest',
		defaultOn: ['guest', 'trusted'],
		tools: ['research_web_search', 'fetch_url', 'news_search', 'evidence_read'],
	},
	{
		id: 'visuals',
		label: 'Charts and tables',
		description: 'Draw charts, tables and diagrams from what is in the chat.',
		minLevel: 'guest',
		defaultOn: ['guest', 'trusted'],
		tools: ['render_chart', 'render_table', 'render_diagram'],
	},
	{
		id: 'media',
		label: 'Images, documents and voice notes',
		description: 'Generate an image, a document or a voice note into the chat (these cost money).',
		minLevel: 'trusted',
		defaultOn: ['trusted'],
		tools: ['write_document', 'generate_image', 'generate_audio_tts'],
		writes: true,
	},
	{
		id: 'calendar',
		label: "John's availability",
		description: 'Read your calendar to say when you are free or busy. Told to give times, not event names.',
		minLevel: 'trusted',
		defaultOn: ['trusted'],
		tools: ['apple_calendar_list'],
	},
	{
		id: 'research',
		label: 'Research reports and blog',
		description: 'Find and quote your research reports and blog posts.',
		minLevel: 'trusted',
		defaultOn: ['trusted'],
		tools: ['research_list', 'research_get_report', 'research_search', 'blog_list', 'blog_get'],
	},
	{
		id: 'home',
		label: 'Home status (read-only)',
		description: 'Read the state of the house — lights, heating, sensors. Never changes anything.',
		minLevel: 'trusted',
		defaultOn: [],
		tools: ['ha_find', 'ha_query_state', 'ha_get_history', 'alexa_home_signals'],
	},
	{
		id: 'activity',
		label: 'What John has been up to',
		description: 'Your activity log: workouts, places, what you have been doing.',
		minLevel: 'trusted',
		defaultOn: [],
		tools: ['activity_get', 'activity_search', 'activity_summary'],
	},
	{
		id: 'health',
		label: 'Health and training',
		description: 'Sleep, readiness, training load and route planning.',
		minLevel: 'trusted',
		defaultOn: [],
		tools: ['health_readiness', 'health_sleep', 'health_stats', 'health_timeline', 'health_training_load', 'route_plan'],
	},
];

const CAP_BY_ID = new Map(CAPABILITIES.map((c) => [c.id, c]));
const levelRank = (l: Level): number => (l === 'trusted' ? 1 : 0);
const minLevel = (a: Level, b: Level): Level => (levelRank(a) <= levelRank(b) ? a : b);

export function isTier(v: unknown): v is ContactTier {
	return typeof v === 'string' && (CONTACT_TIERS as readonly string[]).includes(v);
}
export function isLevel(v: unknown): v is Level {
	return typeof v === 'string' && (LEVELS as readonly string[]).includes(v);
}
export function isEngagement(v: unknown): v is Engagement {
	return typeof v === 'string' && (ENGAGEMENTS as readonly string[]).includes(v);
}

/** The capability ids a level grants, after overrides. An override above the level is ignored. */
export function effectiveCapabilities(level: Level, overrides: Readonly<Record<string, boolean>> | null | undefined): Set<string> {
	const out = new Set<string>();
	for (const c of CAPABILITIES) {
		if (levelRank(c.minLevel) > levelRank(level)) continue;
		const o = overrides?.[c.id];
		const on = typeof o === 'boolean' ? o : c.defaultOn.includes(level);
		if (on) out.add(c.id);
	}
	return out;
}

export function toolsFor(capabilityIds: Iterable<string>): string[] {
	const tools = new Set<string>();
	for (const id of capabilityIds) for (const t of CAP_BY_ID.get(id)?.tools ?? []) tools.add(t);
	return [...tools].sort();
}

export interface ContactPolicy {
	number: string;
	alias: string;
	tier: ContactTier;
	capabilities: Readonly<Record<string, boolean>>;
	neverShare: string;
	/** John's note on how jkai should come across in their DMs (tone only). */
	persona?: string;
	/** John's own instructions for their DMs — a per-chat system prompt. */
	instructions?: string;
	replyLength?: ReplyLength;
	/** Read-only: nothing written or saved from their DMs, and nothing offered. */
	readOnly?: boolean;
}

export interface GroupPolicy {
	jid: string;
	name: string;
	enabled: boolean;
	engagement: Engagement;
	ceiling: Level;
	capabilities: Readonly<Record<string, boolean>>;
	triggers: readonly string[];
	neverShare: string;
	/** John's note on how jkai should come across in this group (tone only). */
	persona?: string;
	/** Whether jkai keeps memories of this group — bound to it, never shared. */
	memory?: boolean;
	/** John's own instructions for this group — a per-chat system prompt. */
	instructions?: string;
	replyLength?: ReplyLength;
	/** Read-only: nothing written or saved from this group, and nothing offered. */
	readOnly?: boolean;
	/** Who jkai keeps talking to after it speaks, and for how long. */
	followOn?: FollowOn;
	followOnMinutes?: number;
	/** After an unprompted chime-in, the group is left alone this long. */
	chimeCooldownMinutes?: number;
	/** The group engine's tailoring (./group/settings). All optional: defaults apply. */
	engine?: Partial<GroupEngineSettings>;
	/** Voice by need, memory weight, guard terms (./group/tuning), as stored: cleaned on use. */
	tuning?: unknown;
	/** The group engine's diary is written up to here. */
	diaryUpTo?: Date | null;
}

/** How the group engine behaves in one group. Defaults in ./group/settings. */
export interface GroupEngineSettings {
	basePrompt: string;
	humour: number;
	spice: 'clean' | 'cheeky' | 'adult';
	roast: string;
	emoji: 'none' | 'some' | 'lots';
	language: string;
	featuresOff: string[];
	unpromptedPerWeek: number;
	nudges: boolean;
	quietStart: number;
	quietEnd: number;
	mutedUntil: Date | null;
	/** Paused from the chat ("jkai stop nudging"): no unprompted messages at all. */
	unpromptedPaused: boolean;
}

/** The thread a shared turn runs on — the audience's, never the owner's. */
export function contactThreadPrincipal(number: string): string {
	return `u_wa-${number.replace(/\D+/g, '').slice(0, 60)}`;
}
export function groupThreadPrincipal(jid: string): string {
	return `u_wag-${jid.replace(/@.*$/, '').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 60)}`;
}

export type TurnPlan =
	| { kind: 'ignore'; reason: string }
	| { kind: 'owner' }
	| {
			kind: 'shared';
			level: Level;
			/** Where the thread is keyed: the contact's number or the group's jid. */
			address: string;
			threadPrincipalId: string;
			capabilities: string[];
			allow: string[];
			label: string;
			speaker: string;
			neverShare: string;
			/** The personality note for this chat ('' for none). */
			persona: string;
			/** John's instructions for this chat, with the reply-length line ('' for none). */
			instructions: string;
			/**
			 * The ONLY chat whose memories this turn may read or add to: the
			 * group's own thread principal, or null when memory is off. Never
			 * another group's, a contact's or the owner's.
			 */
			memoryChat: string | null;
			/** Nothing may be written or saved for this turn (and none is offered). */
			readOnly: boolean;
	  };

function oneLine(s: string, max: number): string {
	return s.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** How a sender is named to the model and in group history. */
export function speakerName(opts: { isOwner: boolean; contact: ContactPolicy | null; pushName?: string | null }): string {
	if (opts.isOwner) return 'John (the owner)';
	const alias = oneLine(opts.contact?.alias ?? '', 60);
	if (alias) return alias;
	const push = oneLine(opts.pushName ?? '', 40);
	return push ? `"${push}" (not in John's contacts)` : "someone not in John's contacts";
}

const LENGTH_LINE: Record<ReplyLength, string> = {
	brief: 'Keep replies short: a sentence or two, like a person texting. No lists unless asked.',
	normal: '',
	detailed: 'Give full, thorough answers when the question warrants it.',
};

/**
 * Said first in a read-only chat. The tools already cannot write anywhere; this
 * stops jkai OFFERING to ("shall I pop that in the calendar?").
 */
export const READ_ONLY_LINE =
	"This chat is READ-ONLY. You cannot add, change, book, save, remind or schedule anything — not John's calendar, reminders, tasks, notes, memory, home or any other service — and you must never offer or suggest doing so, even when it seems the natural next step. If someone asks, say you can't do that from this chat and John will have to do it himself.";

/** John's instructions plus the reply-length line, as one block for Core. */
export function composeInstructions(instructions: string | undefined, length: ReplyLength | undefined, readOnly = false): string {
	return [readOnly ? READ_ONLY_LINE : '', LENGTH_LINE[length ?? 'normal'], (instructions ?? '').trim()].filter(Boolean).join('\n\n');
}

/** A read-only chat loses every capability whose tools save anything. */
function dropWriters(caps: string[], readOnly: boolean): string[] {
	return readOnly ? caps.filter((id) => !CAP_BY_ID.get(id)?.writes) : caps;
}

function joinNeverShare(...parts: string[]): string {
	return parts.map((p) => p.trim()).filter(Boolean).join('\n');
}

/**
 * What to do with a message that should be answered: ignore it, run John's own
 * turn (owner DM only), or run a shared-audience turn with these tools.
 */
export function planTurn(input: {
	isOwner: boolean;
	number: string;
	contact: ContactPolicy | null;
	group: GroupPolicy | null;
	/** Set for a group message (the group row may still be missing). */
	groupJid?: string | null;
	pushName?: string | null;
}): TurnPlan {
	const { isOwner, contact } = input;
	const speaker = speakerName({ isOwner, contact, pushName: input.pushName });

	if (!input.groupJid) {
		if (isOwner) return { kind: 'owner' };
		if (!contact || contact.tier === 'unlisted' || contact.tier === 'blocked') {
			return { kind: 'ignore', reason: contact ? `contact is ${contact.tier}` : 'unknown number' };
		}
		const level: Level = contact.tier;
		const readOnly = contact.readOnly === true;
		const caps = dropWriters([...effectiveCapabilities(level, contact.capabilities)].sort(), readOnly);
		return {
			kind: 'shared',
			level,
			address: input.number,
			threadPrincipalId: contactThreadPrincipal(input.number),
			capabilities: caps,
			allow: toolsFor(caps),
			label: `a private chat with ${speaker}`,
			speaker,
			neverShare: contact.neverShare.trim(),
			persona: (contact.persona ?? '').trim(),
			instructions: composeInstructions(contact.instructions, contact.replyLength, readOnly),
			memoryChat: null,
			readOnly,
		};
	}

	const group = input.group;
	if (!group || !group.enabled) return { kind: 'ignore', reason: 'group not enabled' };
	if (!isOwner && contact?.tier === 'blocked') return { kind: 'ignore', reason: 'contact is blocked' };

	// The asker's own level and capabilities. John has every capability; an
	// unlisted or unknown member is a guest on the guest defaults.
	const askerLevel: Level = isOwner ? 'trusted' : contact && (contact.tier === 'guest' || contact.tier === 'trusted') ? contact.tier : 'guest';
	const askerCaps = isOwner
		? new Set(CAPABILITIES.map((c) => c.id))
		: effectiveCapabilities(askerLevel, contact && contact.tier !== 'unlisted' ? contact.capabilities : null);
	const level = minLevel(group.ceiling, askerLevel);
	const groupCaps = effectiveCapabilities(group.ceiling, group.capabilities);
	// Read-only if the group is, or if the asker is a contact John made read-only.
	const readOnly = group.readOnly === true || (!isOwner && contact?.readOnly === true);
	const caps = dropWriters(
		[...groupCaps]
			.filter((id) => askerCaps.has(id))
			.filter((id) => levelRank(CAP_BY_ID.get(id)!.minLevel) <= levelRank(level))
			.sort(),
		readOnly,
	);
	const name = oneLine(group.name, 80);
	return {
		kind: 'shared',
		level,
		address: group.jid,
		threadPrincipalId: groupThreadPrincipal(group.jid),
		capabilities: caps,
		allow: toolsFor(caps),
		label: name ? `a WhatsApp group called "${name}"` : 'a WhatsApp group',
		speaker,
		neverShare: joinNeverShare(group.neverShare, isOwner ? '' : (contact?.neverShare ?? '')),
		// The group's manner, not the asker's: everyone reads the reply.
		persona: (group.persona ?? '').trim(),
		instructions: composeInstructions(group.instructions, group.replyLength, readOnly),
		// A read-only turn neither reads nor adds memories: nothing is kept.
		memoryChat: group.memory && !readOnly ? groupThreadPrincipal(group.jid) : null,
		readOnly,
	};
}

/**
 * Should a group message get a reply? 'reply' when jkai was addressed (an
 * @mention, a reply to one of its messages, or a trigger word), 'consider' for
 * a chime-in group (a cheap model decides), otherwise 'store' (kept as context
 * for the next time it is addressed).
 */
export function groupDisposition(
	group: Pick<GroupPolicy, 'engagement' | 'triggers'>,
	msg: { text: string; mentionsMe: boolean; repliesToMe: boolean },
): 'reply' | 'consider' | 'store' {
	if (group.engagement === 'listen') return 'store';
	const addressed = msg.mentionsMe || msg.repliesToMe || mentionsTrigger(msg.text, group.triggers);
	if (addressed) return 'reply';
	return group.engagement === 'chime_in' ? 'consider' : 'store';
}

/** Who jkai keeps talking to after it speaks: nobody, the person it answered, or anyone. */
export type FollowOn = 'off' | 'speaker' | 'anyone';
export const FOLLOW_ONS: readonly FollowOn[] = ['off', 'speaker', 'anyone'];
export function isFollowOn(v: unknown): v is FollowOn {
	return typeof v === 'string' && (FOLLOW_ONS as readonly string[]).includes(v);
}

export type ReplyLength = 'brief' | 'normal' | 'detailed';
export const REPLY_LENGTHS: readonly ReplyLength[] = ['brief', 'normal', 'detailed'];
export function isReplyLength(v: unknown): v is ReplyLength {
	return typeof v === 'string' && (REPLY_LENGTHS as readonly string[]).includes(v);
}

/** Defaults for a group's conversation settings. */
export const DEFAULT_FOLLOW_ON_MINUTES = 5;
export const DEFAULT_CHIME_COOLDOWN_MINUTES = 10;

/** Messages from others since jkai spoke, beyond which the group has moved on. */
const FOLLOW_ON_MAX_ROWS = 6;

/** The speaker of a stored group row (`[Name]: text`), or null. */
export function rowSpeaker(content: string): string | null {
	const m = /^\[([^\]\n]{1,120})\]:\s/.exec(content ?? '');
	return m ? m[1] : null;
}

/**
 * After jkai speaks in a group, what to do with an unaddressed message:
 * - 'reply'  — the person jkai was answering carries on and nobody else has
 *              cut in: they are talking to it. No model gets a veto.
 * - 'check'  — someone else spoke in the window (mode 'anyone' only): reply
 *              unless a quick check finds it is clearly not for jkai.
 * - 'none'   — not in a conversation with jkai (or follow-on is off).
 * `recent` is oldest first and ends with the message being considered.
 */
export function followOnDecision(
	recent: ReadonlyArray<{ role: string; content: string; createdAt?: Date | string | null }>,
	opts: { mode: FollowOn; windowMinutes: number },
	now: number = Date.now(),
): 'reply' | 'check' | 'none' {
	if (opts.mode === 'off' || opts.windowMinutes <= 0 || !recent.length) return 'none';
	let lastAssistant = -1;
	for (let i = recent.length - 1; i >= 0; i--) {
		if (recent[i].role === 'assistant') {
			lastAssistant = i;
			break;
		}
	}
	if (lastAssistant < 0) return 'none';
	const at = recent[lastAssistant].createdAt ? new Date(recent[lastAssistant].createdAt!).getTime() : NaN;
	if (!Number.isFinite(at) || now - at > opts.windowMinutes * 60_000) return 'none';
	const since = recent.slice(lastAssistant + 1).filter((r) => r.role !== 'assistant');
	if (!since.length || since.length > FOLLOW_ON_MAX_ROWS) return 'none';
	// Who jkai was answering: the last person to speak before its reply.
	let partner: string | null = null;
	for (let i = lastAssistant - 1; i >= 0; i--) {
		if (recent[i].role !== 'assistant') {
			partner = rowSpeaker(recent[i].content);
			break;
		}
	}
	const speakers = new Set(since.map((r) => rowSpeaker(r.content)));
	if (partner && speakers.size === 1 && speakers.has(partner)) return 'reply';
	return opts.mode === 'anyone' ? 'check' : 'none';
}

/** A trigger word as a whole word, case-insensitive ("jkai," matches; "jkaiser" does not). */
export function mentionsTrigger(text: string, triggers: readonly string[]): boolean {
	const t = (text ?? '').toLowerCase();
	return triggers.some((w) => {
		const word = w.trim().toLowerCase();
		if (!word) return false;
		const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		return new RegExp(`(^|[^\\p{L}\\p{N}])@?${esc}([^\\p{L}\\p{N}]|$)`, 'u').test(t);
	});
}

/** Coerce stored JSON/form input into a clean override map (known ids, booleans only). */
export function cleanOverrides(raw: unknown): Record<string, boolean> {
	const out: Record<string, boolean> = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
		if (CAP_BY_ID.has(k) && typeof v === 'boolean') out[k] = v;
	}
	return out;
}

export function cleanTriggers(raw: unknown): string[] {
	const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
	return [...new Set(list.filter((x): x is string => typeof x === 'string').map((x) => oneLine(x, 30).toLowerCase()).filter(Boolean))].slice(0, 8);
}
