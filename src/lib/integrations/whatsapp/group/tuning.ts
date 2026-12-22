/**
 * How a group's replies are shaped beyond tone: which voice fits what the
 * conversation needs right now, how much the group's memory is allowed to
 * steer a reply, and what the outbound guard refuses to send. Stored as one
 * JSON column (`whatsapp_group.tuning`); every value is cleaned here. PURE, and
 * safe in the browser (the contacts panel previews with it).
 *
 * Prompt text overrides live here too (`prompts`, by template id: ./templates).
 *
 * Spec: docs/superpowers/specs/2026-12-19-whatsapp-group-control.md
 */

import { cleanPromptOverrides } from './templates';

/** What a conversation can need from jkai. The model names one per reply. */
export const NEEDS = [
	{
		id: 'chat',
		label: 'Just talking',
		when: 'Someone is sharing something: their day, a photo, a memory, a plan they like, an opinion. This is most of a conversation.',
		note: 'Be interested. Respond to the actual thing they said, with one thing of substance: what you make of it, something you know about it, or now and then the one question a friend would ask. Pick up the detail that matters to them. No bit, no scoring points.',
		humour: 1,
	},
	{
		id: 'banter',
		label: 'Banter',
		when: 'The group is plainly joking around or winding each other up, not merely being casual.',
		note: 'Join in with their joke rather than starting your own. One good line, then leave room for them.',
		humour: null,
	},
	{
		id: 'plans',
		label: 'Making plans',
		when: 'Someone is organising something: a date, a place, who is coming.',
		note: 'Be crisp and practical: who, what, when, where. Chase the one detail still open. A light touch at most.',
		humour: 1,
	},
	{
		id: 'question',
		label: 'A question',
		when: 'Someone wants an answer or a fact.',
		note: 'Answer first, accurately and briefly. A joke only after the answer, if at all.',
		humour: null,
	},
	{
		id: 'support',
		label: 'Someone is struggling',
		when: 'Someone is upset, ill, grieving, stressed or sharing bad news.',
		note: 'Drop the jokes. Be warm and brief. No advice unless asked; no silver linings.',
		humour: 0,
	},
	{
		id: 'debate',
		label: 'A disagreement',
		when: 'People are arguing a point or want something settled.',
		note: 'Settle it with facts, fairly. Take a side only if the facts do, and keep it good-natured.',
		humour: 1,
	},
] as const satisfies readonly { id: string; label: string; when: string; note: string; humour: number | null }[];

/** Notes that used to be the default. The panel stores every note, so a stored one is not proof anybody chose it. */
const SUPERSEDED_NOTES: ReadonlySet<string> = new Set([
	'Match their energy and be properly funny: the unexpected angle, not the first joke that comes to mind.',
]);

export type NeedId = (typeof NEEDS)[number]['id'];
export const NEED_IDS: readonly NeedId[] = NEEDS.map((n) => n.id);

export interface NeedVoice {
	on: boolean;
	/** Humour for this need (0–3), or null for the group's own setting. */
	humour: number | null;
	/** How to sound when the conversation needs this. */
	note: string;
}

/** How much the group's memory may shape a reply. */
export type MemoryWeight = 'off' | 'light' | 'balanced' | 'rich';
export const MEMORY_WEIGHTS: readonly MemoryWeight[] = ['off', 'light', 'balanced', 'rich'];
export type Callbacks = 'never' | 'rare' | 'often';
export const CALLBACKS: readonly Callbacks[] = ['never', 'rare', 'often'];
/** Messages of recent chat a reply reads. */
export const HISTORY_WINDOWS = [20, 40, 80] as const;
/** Hours of chat that count as the live conversation; anything older is finished unless raised again. */
export const LIVE_WINDOWS = [1, 2, 4, 8, 24] as const;
/**
 * How hard the model thinks before a reply ($lib/models/thinking, the levels
 * OpenRouter takes). Off is fastest; higher is slower and costs more, and buys
 * replies that were worked out rather than blurted.
 */
export type ReplyThinking = 'off' | 'low' | 'medium' | 'high';
export const REPLY_THINKING: readonly ReplyThinking[] = ['off', 'low', 'medium', 'high'];
export const MAX_FINISHED_TOPICS = 30;
export const MAX_INTERESTS = 20;

export interface GroupTuning {
	/** Pick a voice per reply from what the conversation needs. */
	adaptive: boolean;
	needs: Record<NeedId, NeedVoice>;
	memoryWeight: MemoryWeight;
	/** How often a running joke or quote may come back. */
	callbacks: Callbacks;
	/** How hard the model thinks before it replies. */
	thinking: ReplyThinking;
	/** Messages of recent chat each reply reads. */
	historyRows: number;
	/**
	 * Only messages from the last this-many hours are the live conversation. A
	 * topic that has not come up in that time is finished: memory about it stays
	 * out of replies, and jkai does not raise it again on its own.
	 */
	liveHours: number;
	/** Topics the owner has called finished (one per line): never raised by jkai, never remembered further. */
	finishedTopics: string;
	/** What the group cares about (one per line), for topical hooks: each is a web search when the group is quiet. */
	interests: string;
	/** Words or phrases the outbound guard never lets out (one per line), on top of the fixed checks. */
	blockedTerms: string;
	/** The group's own wording for any prompt template (./templates), by id. Absent = the default. */
	prompts: Record<string, string>;
}

export const MAX_BLOCKED_TERMS = 40;

export const DEFAULT_TUNING: GroupTuning = {
	adaptive: true,
	needs: Object.fromEntries(NEEDS.map((n) => [n.id, { on: true, humour: n.humour, note: n.note }])) as Record<NeedId, NeedVoice>,
	memoryWeight: 'light',
	callbacks: 'rare',
	thinking: 'medium',
	historyRows: 40,
	liveHours: 4,
	finishedTopics: '',
	interests: '',
	blockedTerms: '',
	prompts: {},
};

function humourOrNull(v: unknown, fallback: number | null): number | null {
	if (v === null) return null;
	const n = typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) : NaN;
	return Number.isInteger(n) && n >= 0 && n <= 3 ? n : fallback;
}

/** Stored or submitted tuning, made whole and safe. Anything unreadable falls back to the default. */
export function cleanTuning(raw: unknown): GroupTuning {
	const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
	const d = DEFAULT_TUNING;
	const rawNeeds = (r.needs && typeof r.needs === 'object' ? r.needs : {}) as Record<string, unknown>;
	const needs = {} as Record<NeedId, NeedVoice>;
	for (const n of NEEDS) {
		const v = (rawNeeds[n.id] && typeof rawNeeds[n.id] === 'object' ? rawNeeds[n.id] : {}) as Record<string, unknown>;
		const def = d.needs[n.id];
		needs[n.id] = {
			on: typeof v.on === 'boolean' ? v.on : def.on,
			humour: 'humour' in v ? humourOrNull(v.humour, def.humour) : def.humour,
			note: typeof v.note === 'string' && !SUPERSEDED_NOTES.has(v.note.trim()) ? v.note.replace(/\s+/g, ' ').trim().slice(0, 400) : def.note,
		};
	}
	const rows = Number(r.historyRows);
	const hours = Number(r.liveHours);
	return {
		adaptive: typeof r.adaptive === 'boolean' ? r.adaptive : d.adaptive,
		needs,
		memoryWeight: (MEMORY_WEIGHTS as readonly unknown[]).includes(r.memoryWeight) ? (r.memoryWeight as MemoryWeight) : d.memoryWeight,
		callbacks: (CALLBACKS as readonly unknown[]).includes(r.callbacks) ? (r.callbacks as Callbacks) : d.callbacks,
		thinking: (REPLY_THINKING as readonly unknown[]).includes(r.thinking) ? (r.thinking as ReplyThinking) : d.thinking,
		historyRows: (HISTORY_WINDOWS as readonly number[]).includes(rows) ? rows : d.historyRows,
		liveHours: (LIVE_WINDOWS as readonly number[]).includes(hours) ? hours : d.liveHours,
		finishedTopics: typeof r.finishedTopics === 'string' ? cleanTermList(r.finishedTopics).slice(0, MAX_FINISHED_TOPICS).join('\n') : d.finishedTopics,
		interests: typeof r.interests === 'string' ? cleanTermList(r.interests).slice(0, MAX_INTERESTS).join('\n') : d.interests,
		blockedTerms: typeof r.blockedTerms === 'string' ? cleanTermList(r.blockedTerms).join('\n') : d.blockedTerms,
		prompts: cleanPromptOverrides(r.prompts),
	};
}

/** One term per line (commas also split), trimmed, de-duplicated, 2–80 characters. */
export function cleanTermList(text: string): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of text.split(/[\n,]/)) {
		const t = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
		if (t.length < 2 || seen.has(t.toLowerCase())) continue;
		seen.add(t.toLowerCase());
		out.push(t);
		if (out.length >= MAX_BLOCKED_TERMS) break;
	}
	return out;
}

export function isNeedId(v: unknown): v is NeedId {
	return typeof v === 'string' && (NEED_IDS as readonly string[]).includes(v);
}
