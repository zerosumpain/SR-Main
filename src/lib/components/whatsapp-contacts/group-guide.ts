/**
 * The guidance on the WhatsApp contacts page: what a group's settings add up to
 * in plain words, what is left to set up, and a few starting styles. Pure, so
 * the page and its tests share it.
 */
import type { Impression } from '$lib/integrations/whatsapp/group/habits';
import { NEEDS, type GroupTuning } from '$lib/integrations/whatsapp/group/tuning';

export type Engagement = 'addressed' | 'chime_in' | 'listen';
export type FollowOn = 'anyone' | 'speaker' | 'off';
export type ReplyLength = 'brief' | 'normal' | 'detailed';
export type Spice = 'clean' | 'cheeky' | 'adult';
export type Emoji = 'none' | 'some' | 'lots';

/** Every field of the group form, as the editor holds it. */
export interface GroupDraft {
	enabled: boolean;
	engagement: Engagement;
	triggers: string;
	followOn: FollowOn;
	followOnMinutes: number;
	chimeCooldownMinutes: number;
	replyLength: ReplyLength;
	humour: number;
	spice: Spice;
	emoji: Emoji;
	language: string;
	persona: string;
	roast: string;
	instructions: string;
	basePrompt: string;
	featuresOn: Record<string, boolean>;
	unpromptedPerWeek: number;
	quietStart: number;
	quietEnd: number;
	nudges: boolean;
	neverShare: string;
	memory: boolean;
	readOnly: boolean;
	unpromptedPaused: boolean;
	/** Voice by need, memory weight and the guard's blocked terms (whatsapp_group.tuning). */
	tuning: GroupTuning;
}

export const MEMORY_WEIGHT = [
	{ value: 'off', label: 'Off', help: 'Only pinned notes and plans coming up in the next fortnight. Replies come from the chat alone.' },
	{ value: 'light', label: 'Light', help: 'The chat leads. Notes on the people talking, and anything that bears on what they are talking about now. Nothing else.' },
	{ value: 'balanced', label: 'Balanced', help: 'A little more background: a few more notes and diary entries, still chosen by the current topic.' },
	{ value: 'rich', label: 'Everything', help: 'Every note on every person and every fact, every reply. The old behaviour: memory can take over.' },
] as const;

export const CALLBACKS = [
	{ value: 'never', label: 'Never', help: 'Running jokes and quotes stay out of replies.' },
	{ value: 'rare', label: 'Rarely', help: 'At most one, and only when it fits what is being said right now.' },
	{ value: 'often', label: 'Often', help: 'Up to three, even if the chat has moved on.' },
] as const;

export const HISTORY = [
	{ value: '20', label: '20', help: 'The last 20 messages: quick to move on.' },
	{ value: '40', label: '40', help: 'The last 40 messages: a normal evening’s chat.' },
	{ value: '80', label: '80', help: 'The last 80 messages: keeps long threads in view.' },
] as const;

export const LIVE_HOURS = [
	{ value: '1', label: '1h', help: 'Only the last hour counts: it moves on fast.' },
	{ value: '2', label: '2h', help: 'The last two hours.' },
	{ value: '4', label: '4h', help: 'The last four hours: anything older is finished unless someone raises it.' },
	{ value: '8', label: '8h', help: 'The last eight hours: a whole day’s chat stays live.' },
	{ value: '24', label: '24h', help: 'The last day: slow groups.' },
] as const;

export const NEED_HUMOUR = [
	{ value: '', label: 'Group' },
	{ value: '0', label: 'None' },
	{ value: '1', label: 'Light' },
	{ value: '2', label: 'Plenty' },
	{ value: '3', label: 'Max' },
] as const;

export const HUMOUR = [
	{ value: '0', label: 'Straight', help: 'No jokes. Answers and nothing else.', sample: 'The Crown opens at 12. Food until 9.' },
	{ value: '1', label: 'Light', help: 'The odd wry line when it fits.', sample: 'The Crown opens at 12 — plenty of time to be late.' },
	{ value: '2', label: 'Plenty', help: 'Joins in the banter, and can still hold a conversation.', sample: 'The Crown opens at 12. Sam, that gives you three hours to pick a shirt.' },
	{ value: '3', label: 'Unhinged', help: 'Quick and irreverent. The most likely to turn a chat into a routine.', sample: 'The Crown opens at 12. Which gives Sam all morning to regret last night.' },
] as const;

export const SPICE = [
	{ value: 'clean', label: 'Clean', help: 'Nothing you would mind a parent reading.' },
	{ value: 'cheeky', label: 'Cheeky', help: 'Innuendo and mild swearing, nothing crude.' },
	{ value: 'adult', label: 'Adult', help: 'Anything goes between consenting adults.' },
] as const;

export const EMOJI = [
	{ value: 'none', label: 'None', help: 'Plain text only.' },
	{ value: 'some', label: 'Some', help: 'One now and then, where it adds something.' },
	{ value: 'lots', label: 'Lots', help: 'Freely, like the rest of the group.' },
] as const;

export const LENGTH = [
	{ value: 'brief', label: 'Brief', help: 'A line or two, like a person texting.' },
	{ value: 'normal', label: 'Normal', help: 'A short paragraph when it needs one.' },
	{ value: 'detailed', label: 'As needed', help: 'A line when a line lands, a few paragraphs when it deserves them.' },
] as const;

export const THINKING = [
	{ value: 'off', label: 'Off', help: 'Fastest. Says the first thing that comes to mind.' },
	{ value: 'low', label: 'A little', help: 'A moment of thought before it replies.' },
	{ value: 'medium', label: 'Properly', help: 'Works the reply out first. A few seconds slower.' },
	{ value: 'high', label: 'Hard', help: 'Slowest and dearest; for groups that want its best.' },
] as const;

export const ENGAGEMENT = [
	{ value: 'addressed', label: 'When asked', help: 'Replies when someone says a trigger word, @mentions it or replies to it.' },
	{ value: 'chime_in', label: 'Joins in', help: 'Also speaks up unasked when a quick check says it would clearly help or land a joke.' },
	{ value: 'listen', label: 'Listens', help: 'Never speaks. It still keeps notes, agreements and a diary if memory is on.' },
] as const;

export const FOLLOW_ON = [
	{ value: 'anyone', label: 'Anyone', help: 'Keeps talking with whoever carries the thread, checking it is still wanted.' },
	{ value: 'speaker', label: 'Just them', help: 'Keeps talking only with the person it answered.' },
	{ value: 'off', label: 'Nobody', help: 'Must be addressed every time.' },
] as const;

/** Examples the owner can drop into a text box, per field. */
export const EXAMPLES: Record<'persona' | 'roast' | 'instructions' | 'neverShare', string[]> = {
	persona: [
		'Dry, quick and a bit cheeky. Joins in the jokes but knows when to be useful.',
		'Warm and encouraging, like the friend who remembers everyone’s birthday.',
		'A sardonic pub quizmaster who keeps score of everything.',
	],
	roast: [
		'Everyone is fair game, but keep it affectionate. Nothing about family or health.',
		'Gentle teasing only, and only of people who joke back.',
		'No roasting at all.',
	],
	instructions: [
		'This is a friends’ chat. Help plan nights out, settle arguments with facts, and keep track of who said they would come.',
		'This is a family group. Keep plans clear: who, when and where. Be patient with questions.',
		'This is a club. Help organise sessions, chase replies kindly and never lecture anyone.',
	],
	neverShare: ['Anything about work.', 'Where anyone lives or is right now.', 'Money and salaries.'],
};

/** A starting style: settings it sets, and words it fills only where the owner has left a box empty. */
export interface Preset {
	id: string;
	label: string;
	blurb: string;
	set: Partial<Omit<GroupDraft, 'tuning'>>;
	fill: Partial<Pick<GroupDraft, 'persona' | 'roast' | 'instructions'>>;
	featuresOff: string[];
	/** Memory weight and callbacks for the style (voice by need and blocked terms are left alone). */
	tune: Pick<GroupTuning, 'memoryWeight' | 'callbacks'>;
}

export const PRESETS: Preset[] = [
	{
		id: 'banter',
		label: 'Mates and banter',
		blurb: 'Joins in, funny, cheeky, keeps the running jokes going.',
		set: { engagement: 'chime_in', followOn: 'anyone', humour: 2, spice: 'cheeky', emoji: 'some', replyLength: 'brief', unpromptedPerWeek: 2, nudges: true, memory: true },
		fill: { persona: EXAMPLES.persona[0], roast: EXAMPLES.roast[0], instructions: EXAMPLES.instructions[0] },
		featuresOff: [],
		tune: { memoryWeight: 'light', callbacks: 'rare' },
	},
	{
		id: 'organiser',
		label: 'Family organiser',
		blurb: 'Answers when asked, clear and kind, keeps plans on track.',
		set: { engagement: 'addressed', followOn: 'speaker', humour: 1, spice: 'clean', emoji: 'some', replyLength: 'normal', unpromptedPerWeek: 1, nudges: true, memory: true },
		fill: { persona: EXAMPLES.persona[1], roast: EXAMPLES.roast[2], instructions: EXAMPLES.instructions[1] },
		featuresOff: ['awards', 'games'],
		tune: { memoryWeight: 'balanced', callbacks: 'never' },
	},
	{
		id: 'club',
		label: 'Club or team',
		blurb: 'Polls, reminders and a weekly recap; light on jokes.',
		set: { engagement: 'addressed', followOn: 'anyone', humour: 1, spice: 'clean', emoji: 'some', replyLength: 'brief', unpromptedPerWeek: 2, nudges: true, memory: true },
		fill: { persona: EXAMPLES.persona[1], roast: EXAMPLES.roast[1], instructions: EXAMPLES.instructions[2] },
		featuresOff: ['awards'],
		tune: { memoryWeight: 'balanced', callbacks: 'never' },
	},
	{
		id: 'quiet',
		label: 'Quiet helper',
		blurb: 'Only when asked, brief, nothing unprompted.',
		set: { engagement: 'addressed', followOn: 'off', humour: 0, spice: 'clean', emoji: 'none', replyLength: 'brief', unpromptedPerWeek: 0, nudges: false },
		fill: {},
		featuresOff: ['awards', 'recaps', 'starters', 'games'],
		tune: { memoryWeight: 'off', callbacks: 'never' },
	},
];

/** Apply a style: settings always, words only into empty boxes. */
export function applyPreset(d: GroupDraft, p: Preset, featureIds: readonly string[]): GroupDraft {
	const next: GroupDraft = {
		...d,
		...p.set,
		featuresOn: Object.fromEntries(featureIds.map((id) => [id, !p.featuresOff.includes(id)])),
		tuning: { ...d.tuning, ...p.tune },
	};
	for (const [k, v] of Object.entries(p.fill) as [keyof Preset['fill'], string][]) {
		if (!next[k].trim()) next[k] = v;
	}
	return next;
}

export interface Step {
	id: string;
	label: string;
	done: boolean;
	help: string;
	/** The editor tab that fixes it. */
	tab: 'chat' | 'character' | 'abilities' | 'memory';
	optional?: boolean;
}

/** What is left to make a group good to have jkai in. */
export function setupSteps(d: GroupDraft, counts: { notes: number; messages: number }): Step[] {
	const speaks = d.engagement !== 'listen';
	const remembers = d.memory && !d.readOnly;
	return [
		{ id: 'on', label: 'Switch it on', done: d.enabled, help: 'Nothing happens in this group until it is on.', tab: 'chat' },
		{ id: 'voice', label: 'Give it a personality', done: !!(d.persona.trim() || d.basePrompt.trim()), help: 'One or two lines on how it should come across. Or start from a style.', tab: 'character' },
		{ id: 'purpose', label: 'Tell it what the group is for', done: !!d.instructions.trim(), help: 'Who is in it and what they use it for, so it helps with the right things.', tab: 'character' },
		{ id: 'roast', label: 'Set roast rules', done: !speaks || d.humour < 2 || !!d.roast.trim(), help: 'With humour turned up, say who can be teased and what is off limits.', tab: 'character' },
		{ id: 'memory', label: 'Let it remember', done: remembers, help: 'Notes, running jokes, plans and a diary make it feel part of the group.', tab: 'memory', optional: true },
		{ id: 'teach', label: 'Teach it something', done: !remembers || counts.notes > 0, help: 'Add a note or two: nicknames, running jokes, who is who.', tab: 'memory', optional: true },
		{ id: 'unprompted', label: 'Allow the odd nudge', done: d.readOnly || !speaks || d.unpromptedPerWeek > 0 || d.nudges, help: 'Reminders of plans and the occasional conversation starter keep a group alive.', tab: 'abilities', optional: true },
	];
}

export function hour(h: number): string {
	return `${String(h).padStart(2, '0')}:00`;
}

/** The group's settings, said the way a person would. */
export function describe(d: GroupDraft, featureLabels: Record<string, string>): string[] {
	if (!d.enabled) return ['Switched off. jkai reads nothing and says nothing here.'];
	const triggers = d.triggers.split(',').map((t) => t.trim()).filter(Boolean);
	const name = triggers.length ? triggers.map((t) => `“${t}”`).join(' or ') : 'its name';
	const lines: string[] = [];
	if (d.engagement === 'listen') lines.push('Listens only and never speaks.');
	else {
		lines.push(
			d.engagement === 'chime_in'
				? `Replies when someone says ${name}, mentions or replies to it, and joins in unasked when it clearly helps (at most once every ${d.chimeCooldownMinutes} min).`
				: `Replies when someone says ${name}, mentions or replies to it.`,
		);
		if (d.followOn !== 'off' && d.followOnMinutes > 0)
			lines.push(`Keeps the conversation going with ${d.followOn === 'anyone' ? 'whoever carries it' : 'the person it answered'} for ${d.followOnMinutes} min.`);
		const humour = HUMOUR[Math.max(0, Math.min(3, d.humour))].label.toLowerCase();
		lines.push(`Sounds ${humour === 'straight' ? 'straight' : `${humour} on humour`}, ${d.spice}, with ${d.emoji === 'none' ? 'no' : d.emoji} emoji; ${d.replyLength} replies${d.language.trim() ? ` in ${d.language.trim()}` : ''}.`);
		const needs = NEEDS.filter((n) => d.tuning.needs[n.id]?.on);
		if (d.tuning.adaptive && needs.length)
			lines.push(`Changes its voice to fit what the chat needs: ${needs.map((n) => n.label.toLowerCase()).join(', ')}.`);
		const on = Object.entries(d.featuresOn).filter(([, v]) => v).map(([k]) => featureLabels[k] ?? k);
		if (on.length) lines.push(`Can use: ${on.join(', ')}.`);
	}
	if (d.readOnly) lines.push('Read-only: keeps no notes, plans or diary and sends nothing unprompted.');
	else {
		if (d.memory) {
			lines.push('Remembers people, jokes and plans, and writes a diary after each lull. All of it stays in this group.');
			const w = d.tuning.memoryWeight;
			lines.push(
				w === 'off'
					? 'Replies come from the chat alone: only pinned notes and near plans are read.'
					: w === 'rich'
						? `Reads everything it remembers on every reply, and the last ${d.tuning.historyRows} messages.`
						: `Reads the last ${d.tuning.historyRows} messages, and only the memories that fit what is being talked about now${d.tuning.callbacks === 'never' ? ', with no callbacks' : ''}.`,
			);
		}
		else lines.push('Remembers only the recent chat.');
		const unprompted: string[] = [];
		if (d.unpromptedPaused) unprompted.push('Unprompted messages are paused by the group.');
		else if (d.engagement !== 'listen') {
			if (d.nudges && d.memory) unprompted.push('reminds the group of plans it made');
			if (d.unpromptedPerWeek > 0) unprompted.push(`starts up to ${d.unpromptedPerWeek} conversation${d.unpromptedPerWeek === 1 ? '' : 's'} a week`);
			if (unprompted.length) lines.push(`On its own, it ${unprompted.join(' and ')}, never between ${hour(d.quietStart)} and ${hour(d.quietEnd)}.`);
			else lines.push('Never speaks first.');
		} else lines.push(...unprompted);
	}
	if (d.neverShare.trim()) lines.push('Has topics it must never mention here.');
	const blocked = d.tuning.blockedTerms.split('\n').filter((t) => t.trim()).length;
	if (blocked) lines.push(`Never sends ${blocked} blocked term${blocked === 1 ? '' : 's'}.`);
	return lines;
}

export type GroupStatus = { label: string; tone: 'off' | 'quiet' | 'on' | 'warn' };

export function groupStatus(g: { enabled: boolean; engagement: string; readOnly: boolean; mutedUntil: string | null; unpromptedPaused: boolean }, now = new Date()): GroupStatus {
	if (!g.enabled) return { label: 'Off', tone: 'off' };
	if (g.mutedUntil && new Date(g.mutedUntil) > now) return { label: 'Muted', tone: 'warn' };
	if (g.engagement === 'listen') return { label: 'Listening', tone: 'quiet' };
	return { label: g.engagement === 'chime_in' ? 'Joins in' : 'When asked', tone: 'on' };
}

/** Things people in the group can say to jkai. */
export function groupCommands(triggers: string): { say: string; does: string }[] {
	const name = triggers.split(',').map((t) => t.trim()).find(Boolean) ?? 'jkai';
	return [
		{ say: `${name} quiet`, does: 'Mutes it for a day. It still answers if mentioned directly.' },
		{ say: `${name} come back`, does: 'Ends the mute early.' },
		{ say: `${name} stop nudging`, does: 'Pauses all unprompted messages until you resume them here.' },
		{ say: `${name} nudge again`, does: 'Resumes them, within the limits set here.' },
	];
}

export interface Observation {
	id: string;
	text: string;
	/** A change to the unsaved settings that would help. */
	fix?: { label: string; apply: (d: GroupDraft) => GroupDraft };
}

/** What is worth the owner's attention in how jkai has been talking, each with the setting that changes it. */
export function observations(i: Impression, d: GroupDraft): Observation[] {
	const out: Observation[] = [];
	const closed = new Set(d.tuning.finishedTopics.toLowerCase().split('\n'));
	const pet = i.pet.filter((w) => !closed.has(w)).slice(0, 3);
	if (pet.length)
		out.push({
			id: 'pet',
			text: `It keeps coming back to ${pet.join(', ')}, and nobody else does.`,
			fix: { label: pet.length > 1 ? 'Close these topics' : 'Close this topic', apply: (x) => ({ ...x, tuning: { ...x.tuning, finishedTopics: [x.tuning.finishedTopics.trim(), ...pet].filter(Boolean).join('\n') } }) },
		});
	if (i.words > 25 && i.words > i.memberWords * 2.5)
		out.push({ id: 'long', text: 'It writes far more than everyone else.', ...(d.replyLength !== 'brief' ? { fix: { label: 'Keep replies brief', apply: (x: GroupDraft) => ({ ...x, replyLength: 'brief' as const }) } } : {}) });
	if (i.emoji >= 50) out.push({ id: 'emoji', text: 'Most of its messages end in an emoji.', ...(d.emoji !== 'none' ? { fix: { label: 'Turn emoji off', apply: (x: GroupDraft) => ({ ...x, emoji: 'none' as const }) } } : {}) });
	if (i.aboutItself >= 40) out.push({ id: 'self', text: 'It talks about itself a lot.', ...(d.humour > 1 ? { fix: { label: 'Turn humour down', apply: (x: GroupDraft) => ({ ...x, humour: x.humour - 1 }) } } : {}) });
	return out;
}
