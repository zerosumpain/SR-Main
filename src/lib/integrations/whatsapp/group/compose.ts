/**
 * Everything one reply is built from, in one place: the group's settings and
 * tuning, the memory recall chose, the prompt input and the guard's context.
 * PURE. The engine uses it to reply; the contacts panel uses the same function
 * to show the owner exactly what the next reply would see, so the preview
 * cannot drift from the real thing.
 */
import type { GroupPolicy } from '../contact-policy';
import { cleanEngineSettings, type GroupEngineSettings } from './settings';
import { cleanTermList, cleanTuning, NEEDS, type GroupTuning } from './tuning';
import { beingAnswered, finishedInForce, selectMemory, type Recall, type RecallPurpose, type RecallAgreement, type RecallEpisode, type RecallNote, type RecallRow } from './recall';
import { buildSystemPrompt, replyUserMessage, type PromptInput, type TranscriptRow } from './prompt';
import { neverShareLines, type GuardContext } from './guard';
import { tpl } from './templates';
import { hasFeature } from './settings';
import { gameOn } from './fun';
import { habitLines } from './habits';

export function groupLabel(group: Pick<GroupPolicy, 'name'>): string {
	const name = (group.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
	return name ? `a WhatsApp group called "${name}"` : 'a WhatsApp group';
}

export function memoryOn(group: Pick<GroupPolicy, 'memory' | 'readOnly'>): boolean {
	return group.memory !== false && group.readOnly !== true;
}

export interface Composed {
	settings: GroupEngineSettings;
	tuning: GroupTuning;
	recall: Recall | null;
	prompt: PromptInput;
	guard: GuardContext;
}

export type ComposeGroup = Pick<
	GroupPolicy,
	'name' | 'engine' | 'tuning' | 'persona' | 'instructions' | 'neverShare' | 'replyLength' | 'readOnly' | 'memory'
>;

export function composeTurn(input: {
	group: ComposeGroup;
	rows: readonly RecallRow[];
	sources: { notes: readonly RecallNote[]; agreements: readonly RecallAgreement[]; episodes: readonly RecallEpisode[] } | null;
	speakerReadOnly?: boolean;
	speakerNeverShare?: string;
	now: Date;
	/** An unprompted message reads memory for something new to say, not for a live chat. */
	purpose?: RecallPurpose;
}): Composed {
	const { group, now } = input;
	const settings = cleanEngineSettings(group.engine);
	const tuning = cleanTuning(group.tuning);
	// A reply turns into a game round when someone asked for one or one is under way.
	const game = input.purpose === undefined && hasFeature(settings, 'games') && gameOn(input.rows, now);
	const purpose: RecallPurpose = input.purpose ?? (game ? 'game' : 'reply');
	const recall = input.sources && memoryOn(group) ? selectMemory(input.sources, input.rows, tuning, now, purpose) : null;
	const neverShare = [group.neverShare ?? '', input.speakerNeverShare ?? ''].map((t) => t.trim()).filter(Boolean).join('\n');
	const prompt: PromptInput = {
		label: groupLabel(group),
		settings,
		persona: (group.persona ?? '').trim(),
		instructions: (group.instructions ?? '').trim(),
		neverShare,
		replyLength: group.replyLength ?? 'normal',
		readOnly: group.readOnly === true,
		speakerReadOnly: input.speakerReadOnly === true,
		memory: recall?.memory ?? null,
		now,
		tuning,
		topics: recall?.topics ?? [],
		finished: cleanTermList(tuning.finishedTopics),
		unprompted: purpose === 'unprompted',
		game,
		habits: habitLines(input.rows, { emoji: settings.emoji, game }),
	};
	// What the group already has: its recent chat and the memory this reply is given.
	const m = recall?.memory;
	const remembered = m
		? [
				...m.pinned,
				...m.people.map((p) => `${p.subject}: ${p.content}`),
				...(m.lately ?? []).map((n) => `${n.subject}: ${n.content}`),
				...m.facts,
				...m.jokes,
				...m.quotes,
				...m.agreements.map((a) => `${a.what} ${a.place} ${a.open}`),
				...(m.bets ?? []).map((b) => `${b.who.join(', ')} ${b.what} ${b.stake}`),
				...m.episodes.map((e) => [e.summary, ...(e.highlights ?? [])].join('\n')),
			]
		: [];
	const guard: GuardContext = {
		seen: [...input.rows.map((r) => r.content), ...remembered].join('\n'),
		blockedTerms: cleanTermList(tuning.blockedTerms),
		// Unprompted, nothing is being answered: every finished topic is off limits.
		finishedTopics: finishedInForce(tuning.finishedTopics, purpose === 'unprompted' ? [] : beingAnswered(input.rows)),
		// The owner's own words, never to be recited: the defaults are public code, rewrites are not.
		instructions: prompt.instructions,
		privateTexts: [neverShare, settings.basePrompt, settings.roast, ...NEEDS.map((n) => tuning.needs[n.id].note), ...Object.entries(tuning.prompts).filter(([id]) => id !== 'ground_rules').map(([, v]) => v)],
		neverShare: neverShareLines(neverShare),
		groundRules: tpl(tuning.prompts, 'ground_rules'),
	};
	return { settings, tuning, recall, prompt, guard };
}

/** The exact system prompt and user message of the next reply to `speaker`. */
export function previewReply(c: Composed, rows: readonly TranscriptRow[], speaker: string): { system: string; user: string } {
	return {
		system: buildSystemPrompt(c.prompt, { canSearch: true }),
		user: replyUserMessage(rows, speaker, { now: c.prompt.now, hours: c.tuning.liveHours, prompts: c.tuning.prompts }),
	};
}
