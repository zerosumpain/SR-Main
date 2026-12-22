import { describe, it, expect } from 'vitest';
import { cleanEngineSettings, DEFAULT_ENGINE_SETTINGS, hasFeature } from './settings';
import { cleanEmoji, muteSpell, parseAction, parseCommand } from './action';
import { budgetUsed, decideUnprompted, inQuietHours, minGapMs, splitStretches, type ScheduleFacts } from './schedule';
import { londonLocalToDate, parseUpkeep } from './upkeep';
import { buildSystemPrompt, ENGINE_DEFAULT_PROMPT, GROUND_RULES, renderTranscript, type PromptInput } from './prompt';

const DAY = 86_400_000;

describe('settings', () => {
	it('fills defaults and refuses nonsense', () => {
		expect(cleanEngineSettings(null)).toEqual(DEFAULT_ENGINE_SETTINGS);
		const s = cleanEngineSettings({ humour: 9, spice: 'filthy' as never, emoji: 'lots', featuresOff: ['polls', 'nope', 'polls'], unpromptedPerWeek: 99, quietStart: 25 });
		expect(s.humour).toBe(2);
		expect(s.spice).toBe('cheeky');
		expect(s.emoji).toBe('lots');
		expect(s.featuresOff).toEqual(['polls']);
		expect(s.unpromptedPerWeek).toBe(14);
		expect(s.quietStart).toBe(22);
		expect(hasFeature(s, 'polls')).toBe(false);
		expect(hasFeature(s, 'games')).toBe(true);
	});
	it('takes 0 unprompted a week as "none"', () => {
		expect(cleanEngineSettings({ unpromptedPerWeek: 0 }).unpromptedPerWeek).toBe(0);
	});
});

describe('parseAction', () => {
	const all = { featuresOff: [] as string[] };
	it('reads the JSON action', () => {
		const a = parseAction('{"reply":"ha","react":"😂","poll":{"question":"Where?","options":["A","B","A"]},"search":null}', all, { canSearch: true });
		expect(a).toEqual({ reply: 'ha', react: '😂', poll: { question: 'Where?', options: ['A', 'B'], multi: false }, search: null, need: null });
	});
	it('takes plain text as the reply, but never sends broken JSON', () => {
		expect(parseAction('just words', all, { canSearch: true }).reply).toBe('just words');
		expect(parseAction('{"reply": "unterminated', all, { canSearch: true }).reply).toBeNull();
	});
	it('drops what the group switched off, and search when not allowed', () => {
		const a = parseAction('{"reply":null,"react":"👍","poll":{"question":"Q","options":["a","b"]},"search":"x"}', { featuresOff: ['reactions', 'polls'] }, { canSearch: false });
		expect(a).toEqual({ reply: null, react: null, poll: null, search: null, need: null });
	});
	it('needs two poll options and one real emoji', () => {
		expect(parseAction('{"poll":{"question":"Q","options":["only"]}}', all, { canSearch: true }).poll).toBeNull();
		expect(cleanEmoji('lol')).toBeNull();
		expect(cleanEmoji('😂😂')).toBeNull();
		expect(cleanEmoji('👍🏽')).toBe('👍🏽');
	});
});

describe('parseCommand', () => {
	it('knows the group controls, only when jkai is named first', () => {
		expect(parseCommand('jkai quiet')).toBe('mute');
		expect(parseCommand('JKai, pipe down for the day!')).toBe('mute');
		expect(parseCommand('jkai you can talk again')).toBe('unmute');
		expect(parseCommand('jkai stop nudging us')).toBe('stop-unprompted');
		expect(parseCommand('jkai nudge again')).toBe('start-unprompted');
		expect(parseCommand('be quiet jkai')).toBeNull();
		expect(parseCommand('jkai quiet down the music would you')).toBeNull();
	});
});

describe('the schedule', () => {
	// Tue 5 Jan 2027, 14:00 UK (GMT).
	const now = new Date('2027-01-05T14:00:00Z');
	const facts = (over: Partial<ScheduleFacts> = {}): ScheduleFacts => ({
		now,
		settings: cleanEngineSettings({}),
		enabled: true,
		readOnly: false,
		lastMemberAt: new Date(now.getTime() - 4 * DAY),
		lastMessageAt: new Date(now.getTime() - 4 * DAY),
		nudges: [],
		agreements: [],
		episodesThisWeek: 0,
		...over,
	});

	it('honours quiet hours across midnight', () => {
		expect(inQuietHours(new Date('2027-01-05T23:30:00Z'), 22, 9)).toBe(true);
		expect(inQuietHours(new Date('2027-01-05T08:30:00Z'), 22, 9)).toBe(true);
		expect(inQuietHours(new Date('2027-01-05T09:00:00Z'), 22, 9)).toBe(false);
		// Summer: 21:30 UTC is 22:30 BST.
		expect(inQuietHours(new Date('2027-07-05T21:30:00Z'), 22, 9)).toBe(true);
	});

	it('starts a conversation after three quiet days, within budget', () => {
		expect(decideUnprompted(facts())).toEqual({ kind: 'starter' });
		expect(decideUnprompted(facts({ lastMemberAt: new Date(now.getTime() - DAY), lastMessageAt: new Date(now.getTime() - DAY) }))).toBeNull();
		expect(decideUnprompted(facts({ settings: cleanEngineSettings({ unpromptedPerWeek: 0 }) }))).toBeNull();
		expect(decideUnprompted(facts({ settings: cleanEngineSettings({ featuresOff: ['starters'] }) }))).toBeNull();
	});

	it('never speaks when read-only, muted, in quiet hours or over a live conversation', () => {
		expect(decideUnprompted(facts({ readOnly: true }))).toBeNull();
		expect(decideUnprompted(facts({ settings: cleanEngineSettings({ mutedUntil: new Date(now.getTime() + 1000) }) }))).toBeNull();
		expect(decideUnprompted(facts({ now: new Date('2027-01-05T23:00:00Z') }))).toBeNull();
		expect(decideUnprompted(facts({ lastMessageAt: new Date(now.getTime() - 30 * 60_000) }))).toBeNull();
	});

	it('spends the weekly budget and backs off when ignored', () => {
		const sent = (daysAgo: number, answered: boolean) => ({ kind: 'starter', refId: null, sentAt: new Date(now.getTime() - daysAgo * DAY), answeredAt: answered ? now : null });
		expect(budgetUsed([sent(1, true), sent(3, true), sent(8, true)], now)).toBe(2);
		expect(decideUnprompted(facts({ nudges: [sent(1, true), sent(3, true)] }))).toBeNull();
		// Budget 2 a week: 3.5 days apart; two unanswered in a row doubles it.
		expect(minGapMs([sent(4, false)], 2)).toBe(3.5 * DAY);
		expect(minGapMs([sent(4, false), sent(8, false)], 2)).toBe(7 * DAY);
		expect(decideUnprompted(facts({ nudges: [sent(4, false), sent(9, false)], settings: cleanEngineSettings({ unpromptedPerWeek: 3 }) }))).toBeNull();
	});

	it('reminds of an unsettled agreement a week out, then on the morning, without spending the budget', () => {
		const a = { id: 'a1', status: 'open', open: 'the venue', dueAt: new Date('2027-01-11T19:00:00Z'), lastNudgedAt: null, nudges: 0 };
		const full = [{ kind: 'starter', refId: null, sentAt: new Date(now.getTime() - DAY), answeredAt: now }, { kind: 'starter', refId: null, sentAt: new Date(now.getTime() - 2 * DAY), answeredAt: now }];
		expect(decideUnprompted(facts({ agreements: [a], nudges: full }))).toEqual({ kind: 'agreement', agreementId: 'a1', when: 'week' });
		expect(decideUnprompted(facts({ agreements: [{ ...a, nudges: 1 }], nudges: full }))).toBeNull();
		const morning = new Date('2027-01-11T09:30:00Z');
		expect(decideUnprompted(facts({ now: morning, agreements: [{ ...a, nudges: 1 }], lastMessageAt: null }))).toEqual({ kind: 'agreement', agreementId: 'a1', when: 'day' });
		expect(decideUnprompted(facts({ now: morning, agreements: [{ ...a, nudges: 2, lastNudgedAt: morning }], lastMessageAt: null, lastMemberAt: null }))).toBeNull();
		expect(decideUnprompted(facts({ agreements: [a], settings: cleanEngineSettings({ nudges: false }), nudges: full }))).toBeNull();
	});

	it('holds the awards on the first Sunday of the month', () => {
		const sunday = new Date('2027-01-03T14:00:00Z');
		expect(decideUnprompted(facts({ now: sunday, lastMemberAt: new Date(sunday.getTime() - DAY), lastMessageAt: new Date(sunday.getTime() - DAY) }))).toEqual({ kind: 'awards' });
	});

	it('splits history into finished stretches at lulls, carrying short bursts forward', () => {
		const t0 = new Date('2027-01-05T10:00:00Z').getTime();
		const at = (min: number, role = 'member') => ({ role, createdAt: new Date(t0 + min * 60_000) });
		const rows = [
			at(0), at(1), // a short burst, then a lull: carried forward
			at(100), at(101), at(102), at(103), at(104, 'jkai'), at(105), // 7 member messages by here
			at(300), at(301), at(302), at(303), at(304), at(305), // six more, still going
		];
		const s = splitStretches(rows, new Date(t0 + 320 * 60_000));
		expect(s.map((x) => x.length)).toEqual([8]);
		expect(splitStretches(rows, new Date(t0 + 400 * 60_000)).map((x) => x.length)).toEqual([8, 6]);
	});

});

describe('upkeep', () => {
	it('reads UK local times in winter and summer', () => {
		expect(londonLocalToDate('2027-01-12T19:00')?.toISOString()).toBe('2027-01-12T19:00:00.000Z');
		expect(londonLocalToDate('2027-07-12T19:00')?.toISOString()).toBe('2027-07-12T18:00:00.000Z');
		expect(londonLocalToDate('2027-01-12')?.toISOString()).toBe('2027-01-12T12:00:01.000Z');
		expect(londonLocalToDate('soon')).toBeNull();
	});

	it('reads the change, within the numbered lists it saw', () => {
		const c = parseUpkeep(
			JSON.stringify({
				notes_add: [{ kind: 'joke', content: 'The karaoke incident is never to be mentioned' }, { kind: 'weird', content: 'x' }, { kind: 'person', subject: 'Sam', content: '' }],
				notes_update: [{ n: 2, content: 'merged' }, { n: 9, content: 'out of range' }],
				notes_remove: [1, 1, 7],
				agreements_add: [{ what: 'Drinks', who: ['Sam'], due: '2027-01-12T19:00', place: '', open: 'venue' }],
				agreements_update: [{ n: 1, status: 'settled', open: '' }, { n: 4, status: 'done' }],
				episode: { summary: 'They planned drinks.', topics: ['drinks'], mood: 'giddy', highlights: [] },
			}),
			{ notes: 2, agreements: 1 },
		);
		expect(c.notesAdd).toEqual([{ kind: 'joke', subject: '', content: 'The karaoke incident is never to be mentioned' }, { kind: 'fact', subject: '', content: 'x' }]);
		expect(c.notesUpdate).toEqual([{ n: 2, content: 'merged' }]);
		expect(c.notesRemove).toEqual([1]);
		expect(c.agreementsAdd[0]).toMatchObject({ what: 'Drinks', who: ['Sam'], open: 'venue' });
		expect(c.agreementsAdd[0].due?.toISOString()).toBe('2027-01-12T19:00:00.000Z');
		expect(c.agreementsUpdate).toEqual([{ n: 1, status: 'settled', open: '' }]);
		expect(c.episode?.mood).toBe('giddy');
	});

	it('treats anything unreadable as no change', () => {
		expect(parseUpkeep('nope', { notes: 0, agreements: 0 }).notesAdd).toEqual([]);
	});
});

describe('the prompt', () => {
	const input = (over: Partial<PromptInput> = {}): PromptInput => ({
		label: 'a WhatsApp group called "Pub"',
		settings: cleanEngineSettings({}),
		persona: '',
		instructions: '',
		replyLength: 'brief',
		readOnly: false,
		speakerReadOnly: false,
		memory: null,
		now: new Date('2027-01-05T14:00:00Z'),
		...over,
	});

	it('always carries the ground rules and the action format', () => {
		const p = buildSystemPrompt(input(), { canSearch: true });
		expect(p.startsWith(ENGINE_DEFAULT_PROMPT)).toBe(true);
		expect(p).toContain(GROUND_RULES);
		expect(p).toContain('"search": a web search query');
		expect(buildSystemPrompt(input({ settings: cleanEngineSettings({ basePrompt: 'You are Moss.' }) }), { canSearch: true }).startsWith('You are Moss.')).toBe(true);
	});

	it('puts the personality, tone and instructions in, and read-only when it applies', () => {
		const p = buildSystemPrompt(input({ persona: 'cheeky', instructions: 'Speak French.', settings: cleanEngineSettings({ spice: 'clean', roast: 'Sam is fair game.' }), speakerReadOnly: true }), { canSearch: false });
		expect(p).toContain('cheeky');
		expect(p).toContain('Speak French.');
		expect(p).toContain('Keep it clean');
		expect(p).toContain('Sam is fair game.');
		expect(p).toContain('READ-ONLY');
		expect(p).toContain('"search": always null.');
	});

	it('renders memory, agreements and diary', () => {
		const p = buildSystemPrompt(
			input({
				memory: {
					pinned: ['Call her by her name, not her WhatsApp label'],
					people: [{ subject: 'Sam', content: 'learning Greek' }],
					jokes: ['the karaoke incident'],
					quotes: [],
					facts: [],
					agreements: [{ what: 'Drinks', who: ['Sam'], dueAt: new Date('2027-01-12T19:00:00Z'), place: '', open: 'venue', status: 'open' }],
					episodes: [{ endedAt: new Date('2027-01-04T22:00:00Z'), summary: 'Planned drinks.', topics: ['drinks'] }],
				},
			}),
			{ canSearch: true },
		);
		expect(p).toContain('Sam: learning Greek');
		expect(p).toContain('the karaoke incident');
		expect(p).toMatch(/\[open\] Drinks \(Sam\) — .*12 Jan 2027.*Still to decide: venue\./);
		expect(p).toContain('Planned drinks. [drinks]');
	});

	it('renders the transcript with days, times and who', () => {
		const t = renderTranscript([
			{ role: 'member', speaker: 'Sam', content: 'hi', createdAt: new Date('2027-01-05T09:00:00Z') },
			{ role: 'jkai', speaker: '', content: '😂 (to Sam)', createdAt: new Date('2027-01-05T09:01:00Z'), kind: 'reaction' },
		]);
		expect(t).toContain('— Tuesday 5 January —');
		expect(t).toContain('[09:00 Sam]: hi');
		expect(t).toContain('[09:01 jkai (reacted)]');
	});
});

describe('quiet for a while', () => {
	it('reads how long', () => {
		expect(muteSpell('JKai be quiet and don’t reply for ten minutes')).toEqual({ minutes: 10, label: '10 minutes' });
		expect(muteSpell('jkai quiet for 2 hours please')).toEqual({ minutes: 120, label: '2 hours' });
		expect(muteSpell('jkai be quiet a minute')).toEqual({ minutes: 5, label: '5 minutes' });
		expect(muteSpell('jkai shush for half an hour')).toEqual({ minutes: 30, label: '30 minutes' });
		expect(muteSpell('jkai quiet')).toBeNull();
		for (const t of ['JKai be quiet and don’t reply for ten minutes', 'jkai be quiet a minute']) expect(parseCommand(t)).toBe('mute');
		expect(parseCommand('jkai it was quiet for ten minutes then the band came on')).toBeNull();
	});
});
