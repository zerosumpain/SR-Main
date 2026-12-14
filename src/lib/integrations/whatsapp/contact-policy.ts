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
			/**
			 * The ONLY chat whose memories this turn may read or add to: the
			 * group's own thread principal, or null when memory is off. Never
			 * another group's, a contact's or the owner's.
			 */
			memoryChat: string | null;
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
		const caps = [...effectiveCapabilities(level, contact.capabilities)].sort();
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
			memoryChat: null,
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
	const caps = [...groupCaps]
		.filter((id) => askerCaps.has(id))
		.filter((id) => levelRank(CAP_BY_ID.get(id)!.minLevel) <= levelRank(level))
		.sort();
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
		memoryChat: group.memory ? groupThreadPrincipal(group.jid) : null,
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

/** How long after jkai last spoke in a group its follow-ups count as a conversation with it. */
export const FOLLOW_ON_MS = 5 * 60_000;
/** Messages from others since jkai spoke, beyond which the group has moved on. */
const FOLLOW_ON_MAX_ROWS = 4;

/**
 * Whether jkai is mid-conversation in a group: it spoke within FOLLOW_ON_MS
 * and no more than a few messages have come since. Then an unaddressed
 * message ("nowt, just introducing you to Gracie") may be meant for it, and
 * is checked as a follow-on rather than dropped. `recent` is oldest first and
 * includes the message being considered.
 */
export function inConversationWithJkai(
	recent: ReadonlyArray<{ role: string; createdAt?: Date | string | null }>,
	now: number = Date.now(),
): boolean {
	let since = 0;
	for (let i = recent.length - 1; i >= 0; i--) {
		const row = recent[i];
		if (row.role !== 'assistant') {
			if (++since > FOLLOW_ON_MAX_ROWS) return false;
			continue;
		}
		const at = row.createdAt ? new Date(row.createdAt).getTime() : NaN;
		return Number.isFinite(at) && now - at <= FOLLOW_ON_MS;
	}
	return false;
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
