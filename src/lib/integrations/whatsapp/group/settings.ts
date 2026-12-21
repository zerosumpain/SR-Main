/**
 * How the group engine behaves in one group: the defaults, the features that
 * can be switched off, and cleaning stored or submitted values. PURE.
 */
import type { GroupEngineSettings } from '../contact-policy';

export type { GroupEngineSettings };

export interface EngineFeature {
	id: string;
	label: string;
	description: string;
}

/** Everything the engine can do beyond plain replies. All on unless switched off. */
export const ENGINE_FEATURES: readonly EngineFeature[] = [
	{ id: 'search', label: 'Web search', description: 'Look things up on the public web when asked (one search, no jkai tools).' },
	{ id: 'images', label: 'See pictures', description: 'Look at pictures people send and answer questions about them. A short description stays in the transcript; the picture itself is not saved.' },
	{ id: 'reactions', label: 'Reactions', description: 'React with an emoji instead of a message when a message needs no reply.' },
	{ id: 'polls', label: 'Polls', description: 'Start a native WhatsApp poll when the group is deciding something.' },
	{ id: 'games', label: 'Games', description: 'A quiz on the group itself (from what it remembers), would-you-rather, two truths and a lie — on request, keeping score.' },
	{ id: 'predictions', label: 'Predictions', description: 'Keep bold predictions and bets on record, and call them in when they are due (a reminder, not budgeted).' },
	{ id: 'translation', label: 'Translation', description: 'Translate between languages when asked.' },
	{ id: 'awards', label: 'Monthly awards', description: 'A tongue-in-cheek awards post with a poll, first Sunday of the month (counts as unprompted).' },
	{ id: 'recaps', label: 'Weekly recap', description: 'A short "previously on" recap of a busy week (counts as unprompted).' },
	{ id: 'superlatives', label: 'Weekly superlatives', description: 'Friday awards counted from the chat: most messages, night owl, voice notes (counts as unprompted).' },
	{ id: 'onthisday', label: 'On this day', description: 'Bring back a good moment from the diary a month or a year ago (counts as unprompted).' },
	{ id: 'hooks', label: 'Topical hooks', description: 'When the group is quiet, look up news on its interests and start from that (needs Web search; counts as unprompted).' },
	{ id: 'starters', label: 'Conversation starters', description: 'Start a conversation when the group has been quiet for a few days (counts as unprompted).' },
];

const FEATURE_IDS = new Set(ENGINE_FEATURES.map((f) => f.id));

export const DEFAULT_ENGINE_SETTINGS: GroupEngineSettings = {
	basePrompt: '',
	humour: 2,
	spice: 'cheeky',
	roast: '',
	emoji: 'some',
	language: '',
	featuresOff: [],
	unpromptedPerWeek: 2,
	nudges: true,
	quietStart: 22,
	quietEnd: 9,
	mutedUntil: null,
	unpromptedPaused: false,
};

export const MAX_BASE_PROMPT = 8000;
export const MAX_UNPROMPTED_PER_WEEK = 14;

function hour(v: unknown, fallback: number): number {
	const n = typeof v === 'number' ? v : Number(v);
	return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

/** Any stored or submitted settings, made whole and safe. Unknown values fall back to the defaults. */
export function cleanEngineSettings(raw: Partial<GroupEngineSettings> | null | undefined): GroupEngineSettings {
	const r = raw ?? {};
	const d = DEFAULT_ENGINE_SETTINGS;
	const humour = Number(r.humour);
	const perWeek = Number(r.unpromptedPerWeek);
	return {
		basePrompt: typeof r.basePrompt === 'string' ? r.basePrompt.trim().slice(0, MAX_BASE_PROMPT) : d.basePrompt,
		humour: Number.isInteger(humour) && humour >= 0 && humour <= 3 ? humour : d.humour,
		spice: r.spice === 'clean' || r.spice === 'cheeky' || r.spice === 'adult' ? r.spice : d.spice,
		roast: typeof r.roast === 'string' ? r.roast.trim().slice(0, 1000) : d.roast,
		emoji: r.emoji === 'none' || r.emoji === 'some' || r.emoji === 'lots' ? r.emoji : d.emoji,
		language: typeof r.language === 'string' ? r.language.replace(/\s+/g, ' ').trim().slice(0, 60) : d.language,
		featuresOff: Array.isArray(r.featuresOff) ? [...new Set(r.featuresOff.filter((f) => typeof f === 'string' && FEATURE_IDS.has(f)))] : [],
		unpromptedPerWeek: Number.isInteger(perWeek) && perWeek >= 0 ? Math.min(perWeek, MAX_UNPROMPTED_PER_WEEK) : d.unpromptedPerWeek,
		nudges: typeof r.nudges === 'boolean' ? r.nudges : d.nudges,
		quietStart: hour(r.quietStart, d.quietStart),
		quietEnd: hour(r.quietEnd, d.quietEnd),
		mutedUntil: r.mutedUntil instanceof Date && !Number.isNaN(r.mutedUntil.getTime()) ? r.mutedUntil : null,
		unpromptedPaused: r.unpromptedPaused === true,
	};
}

export function hasFeature(s: Pick<GroupEngineSettings, 'featuresOff'>, id: string): boolean {
	return !s.featuresOff.includes(id);
}
