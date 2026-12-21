import { describe, it, expect } from 'vitest';
import { cleanTuning, cleanTermList, DEFAULT_TUNING } from './tuning';
import { currentTopics, selectMemory, touchesTopic, type RecallNote } from './recall';
import { checkOutbound, type GuardContext } from './guard';
import { buildSystemPrompt, needSection, replyUserMessage } from './prompt';
import { composeTurn, previewReply } from './compose';
import { DEFAULT_ENGINE_SETTINGS } from './settings';
import { cleanPromptOverrides, PROMPT_TEMPLATES, tpl } from './templates';
import { upkeepSystem } from './upkeep';
import { unpromptedBrief } from './engine.server';

const NOW = new Date('2026-12-19T20:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const row = (speaker: string, content: string, h = 0) => ({ role: 'member', speaker, content, createdAt: ago(h), kind: 'text' });
const note = (id: string, kind: string, content: string, subject = '', pinned = false): RecallNote => ({ id, kind, subject, content, pinned, createdAt: ago(100) });

describe('cleanTuning', () => {
	it('fills the defaults and refuses what it cannot read', () => {
		expect(cleanTuning(null)).toEqual(DEFAULT_TUNING);
		const t = cleanTuning({ memoryWeight: 'loads', historyRows: 33, liveHours: 5, callbacks: 'often', needs: { support: { humour: 3, on: false }, nope: {} } });
		expect(t.memoryWeight).toBe('light');
		expect(t.historyRows).toBe(40);
		expect(t.liveHours).toBe(4);
		expect(cleanTuning({ liveHours: 8 }).liveHours).toBe(8);
		expect(cleanTuning({ finishedTopics: 'Hotel booking\nhotel booking, Ed' }).finishedTopics).toBe('Hotel booking\nEd');
		expect(t.callbacks).toBe('often');
		expect(t.needs.support).toEqual({ on: false, humour: 3, note: DEFAULT_TUNING.needs.support.note });
		expect('nope' in t.needs).toBe(false);
	});
	it('keeps "use the group setting" as null humour', () => {
		expect(cleanTuning({ needs: { plans: { humour: null } } }).needs.plans.humour).toBeNull();
	});
	it('cleans blocked terms to a short de-duplicated list', () => {
		expect(cleanTermList('Elton Parade\n elton parade , x ,  Acme Ltd ')).toEqual(['Elton Parade', 'Acme Ltd']);
	});
});

describe('recall: the conversation leads, memory follows', () => {
	const notes = [
		note('p1', 'person', 'Supports Spurs and never lets anyone forget it', 'Sam'),
		note('p2', 'person', 'Training for the Manchester marathon', 'Alex'),
		note('p3', 'person', 'Has a dog called Biscuit', 'Jo'),
		note('f1', 'fact', 'Pub quiz is the first Thursday of the month'),
		note('f2', 'fact', 'Everyone hates the Swindon services'),
		note('j1', 'joke', 'The satnav that sent everyone to Swindon'),
		note('j2', 'joke', 'Sam and the karaoke incident'),
		note('pin', 'fact', 'Call John "the boss"', '', true),
	];
	const episodes = [
		{ id: 'e1', endedAt: ago(24), summary: 'Planned the quiz team for Thursday', topics: ['quiz', 'thursday'] },
		{ id: 'e2', endedAt: ago(24 * 40), summary: 'Argued about Swindon services on the road trip', topics: ['swindon', 'road trip'] },
		{ id: 'e3', endedAt: ago(24 * 60), summary: 'Talked about marathons', topics: ['running'] },
	];
	const rows = [row('Sam', 'Anyone up for the quiz on Thursday?', 1), row('Alex', 'Count me in for the quiz', 0.5)];

	it('reads the topic from the live window only', () => {
		const withOld = [row('Jo', 'Has anyone booked the hotel yet?', 6), ...rows];
		const t = currentTopics(withOld, { now: NOW, liveHours: 4 });
		expect(t[0]).toBe('quiz');
		expect(t).toContain('thursday');
		expect(t).not.toContain('hotel');
		expect(currentTopics([row('Jo', 'Has anyone booked the hotel yet?', 6)], { now: NOW, liveHours: 4 })).toEqual([]);
	});

	it('light: pinned, the people speaking, and only what bears on the topic', () => {
		const r = selectMemory({ notes, agreements: [], episodes }, rows, { memoryWeight: 'light', callbacks: 'rare', liveHours: 4, finishedTopics: '' }, NOW);
		expect(r.memory.pinned).toEqual(['Call John "the boss"']);
		expect(r.memory.people.map((p) => p.subject).sort()).toEqual(['Alex', 'Sam']);
		expect(r.memory.facts).toEqual(['Pub quiz is the first Thursday of the month']);
		// No callback fits the quiz, so none is offered.
		expect(r.memory.jokes).toEqual([]);
		// Yesterday's diary is not live, but it is about the quiz, so it fits.
		expect(r.memory.episodes.map((e) => e.summary)).toEqual(['Planned the quiz team for Thursday']);
		expect(r.picked.find((p) => p.section === 'episode')?.why).toBe('fits the topic');
		expect(r.counts).toMatchObject({ notes: 8, notesUsed: 4 });
		expect(r.picked.find((p) => p.text.startsWith('Sam'))?.why).toBe('Sam is in the chat');
	});

	it('an older diary entry returns only when the chat turns to it', () => {
		const swindon = [row('Jo', 'Never stopping at Swindon services again', 0)];
		const r = selectMemory({ notes, agreements: [], episodes }, swindon, { memoryWeight: 'light', callbacks: 'rare', liveHours: 4, finishedTopics: '' }, NOW);
		expect(r.memory.episodes.map((e) => e.summary)).toContain('Argued about Swindon services on the road trip');
		expect(r.memory.jokes).toEqual(['The satnav that sent everyone to Swindon']);
		expect(r.memory.facts).toEqual(['Everyone hates the Swindon services']);
		expect(r.memory.episodes.map((e) => e.summary)).not.toContain('Planned the quiz team for Thursday');
	});

	it('off keeps pinned notes and near plans only; rich keeps every note but not far-off plans nobody mentions', () => {
		const agreements = [
			{ what: 'Drinks', who: [], dueAt: new Date(NOW.getTime() + 12 * 3_600_000), place: '', open: '', status: 'settled' },
			{ what: 'Ski trip', who: [], dueAt: new Date(NOW.getTime() + 90 * 86_400_000), place: '', open: '', status: 'open' },
		];
		const off = selectMemory({ notes, agreements, episodes }, rows, { memoryWeight: 'off', callbacks: 'often', liveHours: 4, finishedTopics: '' }, NOW);
		expect(off.counts.notesUsed).toBe(1);
		expect(off.memory.episodes).toEqual([]);
		expect(off.memory.jokes).toEqual([]);
		expect(off.memory.agreements.map((a) => a.what)).toEqual(['Drinks']);
		const rich = selectMemory({ notes, agreements, episodes }, rows, { memoryWeight: 'rich', callbacks: 'never', liveHours: 4, finishedTopics: '' }, NOW);
		expect(rich.memory.people).toHaveLength(3);
		expect(rich.memory.facts).toHaveLength(2);
		expect(rich.memory.jokes).toEqual([]);
		expect(rich.memory.agreements.map((a) => a.what)).toEqual(['Drinks']);
	});
});

describe('the live window: a topic nobody raised in 4 hours is finished', () => {
	const hotel = { what: 'Book the hotel for Edinburgh', who: ['Jo'], dueAt: null, place: '', open: 'which hotel', status: 'open' };
	const tune = { memoryWeight: 'light' as const, callbacks: 'rare' as const, liveHours: 4, finishedTopics: '' };
	const src = {
		notes: [note('h', 'fact', 'Jo is sorting the hotel booking for Edinburgh'), note('l', 'news', 'Has a job interview on Monday', 'Alex')],
		agreements: [hotel],
		episodes: [{ id: 'e', endedAt: ago(30), summary: 'Went round in circles on the Edinburgh hotel booking', topics: ['hotel', 'edinburgh'] }],
	};

	it('an open plan from yesterday stays out of a reply about something else', () => {
		const rows = [row('Jo', 'Which hotel then?', 26), row('Sam', 'Who is watching the darts tonight?', 0.2)];
		const r = selectMemory(src, rows, tune, NOW);
		expect(r.memory.agreements).toEqual([]);
		expect(r.memory.episodes).toEqual([]);
		expect(r.skipped.find((x) => x.text === hotel.what)?.why).toBe('not raised in the last 4h');
	});
	it('it comes back when a member raises it again', () => {
		const r = selectMemory(src, [row('Jo', 'Right, the Edinburgh hotel. Anyone booked?', 0.5)], tune, NOW);
		expect(r.memory.agreements.map((a) => a.what)).toEqual([hotel.what]);
	});
	it('a topic John closed stays out entirely, even when a member brings it back', () => {
		const closed = { ...tune, finishedTopics: 'hotel booking' };
		const r = selectMemory(src, [row('Sam', 'Is the hotel booking done?', 5), row('Sam', 'darts tonight', 0)], closed, NOW);
		expect(r.finished).toEqual(['hotel booking']);
		expect(r.memory.facts).toEqual([]);
		expect(r.skipped.some((x) => x.why === 'finished: hotel booking')).toBe(true);
		const back = selectMemory(src, [row('Sam', 'Did the hotel booking ever happen?', 0)], closed, NOW);
		expect(back.finished).toEqual(['hotel booking']);
		expect(back.memory.agreements).toEqual([]);
	});
	it('the guard refuses a reply on a closed topic unless the message being answered raised it', () => {
		const group = { name: 'Q', engine: {}, tuning: { finishedTopics: 'hotel' }, neverShare: '', readOnly: false, memory: true };
		const jkai = { role: 'jkai', speaker: '', content: 'Is the hotel booked yet?', createdAt: ago(0.4) };
		// Raised an hour ago and by jkai itself: neither opens it for a reply about the darts.
		const darts = [row('Sam', 'you are still on the hotels', 1), jkai, row('Sam', 'darts tonight?', 0)];
		const shut = composeTurn({ group, rows: darts, sources: src, now: NOW }).guard;
		expect(checkOutbound('Darts at 8. Hotels can wait.', shut).reasons).toEqual(['finished-topic']);
		expect(checkOutbound('Darts at 8.', shut).ok).toBe(true);
		const asked = composeTurn({ group, rows: [...darts, row('Jo', 'which hotel was it?', 0)], sources: src, now: NOW }).guard;
		expect(checkOutbound('The hotel is not my department any more.', asked).ok).toBe(true);
		const unprompted = composeTurn({ group, rows: [row('Jo', 'which hotel was it?', 0)], sources: src, now: NOW, purpose: 'unprompted' }).guard;
		expect(checkOutbound('Morning. Hotel booked yet?', unprompted).ok).toBe(false);
	});
	it('matches a finished topic on two of its words, so one shared word is not enough', () => {
		expect(touchesTopic('Book the hotel for Edinburgh', 'hotel booking')).toBe(true);
		expect(touchesTopic('Booking a table at the Crown', 'hotel booking')).toBe(false);
		expect(touchesTopic('The darts final', 'darts')).toBe(true);
	});
	it('a starter reads what is going on lately; a reply only for whoever is talking', () => {
		const quiet = [row('Sam', 'night all', 50)];
		expect(selectMemory(src, quiet, tune, NOW, 'unprompted').memory.lately?.map((n) => n.content)).toEqual(['Has a job interview on Monday']);
		expect(selectMemory(src, [row('Sam', 'darts?', 0)], tune, NOW).memory.lately).toEqual([]);
		expect(selectMemory(src, [row('Alex', 'Morning', 0)], tune, NOW).memory.lately).toHaveLength(1);
	});
	it('the prompt names the banned words, so a reply can steer round them', () => {
		const group = { name: 'Q', engine: {}, tuning: { blockedTerms: 'hotel\nhotels' }, neverShare: '', readOnly: false, memory: true };
		const rows = [row('Sam', 'tell me about hotels, I dare you', 0)];
		const { system } = previewReply(composeTurn({ group, rows, sources: src, now: NOW }), rows, 'Sam');
		expect(system).toContain('never write them');
		expect(system).toContain('hotel, hotels.');
	});
	it('the prompt names the rule, the closed topics, and marks off the old transcript', () => {
		const group = { name: 'Q', engine: {}, tuning: { finishedTopics: 'hotel booking' }, neverShare: '', readOnly: false, memory: true };
		const rows = [row('Jo', 'Which hotel then?', 26), row('Sam', 'Who is watching the darts?', 0.2)];
		const c = composeTurn({ group, rows, sources: src, now: NOW });
		const { system, user } = previewReply(c, rows, 'Sam');
		expect(system).toContain('Only the last 4 hours of chat are live.');
		expect(system).toContain('closed by John');
		expect(system).toContain('hotel booking.');
		expect(user.indexOf('Earlier, more than 4 hours ago')).toBeLessThan(user.indexOf('Which hotel then?'));
		expect(user.indexOf('The live conversation')).toBeGreaterThan(user.indexOf('Which hotel then?'));
		expect(user.indexOf('The live conversation')).toBeLessThan(user.indexOf('darts'));
		expect(replyUserMessage(rows, 'Sam')).not.toContain('live conversation');
	});
});

describe('the outbound guard', () => {
	const ctx = (over: Partial<GuardContext> = {}): GuardContext => ({
		seen: '[Sam]: my number is 07700 900123',
		blockedTerms: ['Elton Parade'],
		privateTexts: ['This is a family group. Keep plans clear: who, when and where. Never mention the divorce.'],
		neverShare: ['Anything about the divorce', 'Money'],
		...over,
	});

	it('lets an ordinary reply through', () => {
		expect(checkOutbound('Thursday at 8, The Crown. Bring a pen.', ctx())).toEqual({ ok: true, reasons: [], detail: [] });
	});
	it('allows a number the group itself wrote, refuses one it did not', () => {
		expect(checkOutbound('Sam is on 07700 900123', ctx()).ok).toBe(true);
		const v = checkOutbound('Ring John on +44 7700 900999', ctx());
		expect(v.reasons).toEqual(['contact']);
		expect(v.detail[0]).toBe('number ending 999');
	});
	it('refuses an email address nobody here wrote', () => {
		expect(checkOutbound('Email him at someone@example.com', ctx()).reasons).toEqual(['contact']);
	});
	it('does not mistake times, dates and prices for numbers', () => {
		expect(checkOutbound('19:30 on 2026-12-24, £12.50 each, score 3-2', ctx()).ok).toBe(true);
		expect(checkOutbound('Where?\n18.30\n19.00\n19.30', ctx()).ok).toBe(true);
		expect(checkOutbound('Fri 19.12.2026 19.30', ctx()).ok).toBe(true);
		expect(checkOutbound('7.30 8.00 8.30', ctx()).ok).toBe(true);
		expect(checkOutbound('The secret: more cheese', ctx()).ok).toBe(true);
	});
	it('a number on its own line is still a number', () => {
		expect(checkOutbound('Call:\n0161 496 0999', ctx()).reasons).toEqual(['contact']);
	});
	it('refuses a blocked term whoever said it first', () => {
		expect(checkOutbound('Isn’t that near elton  parade?', ctx({ seen: 'elton parade' })).reasons).toEqual(['blocked-term']);
	});
	it('refuses recited instructions and never-mention lines', () => {
		expect(checkOutbound('My orders: keep plans clear: who, when and where. Never mention', ctx()).reasons).toEqual(['instructions']);
		expect(checkOutbound('I am told not to discuss anything about the divorce', ctx()).reasons).toEqual(['instructions']);
		// Saying it can't do something is not reciting the rules.
		expect(checkOutbound("I can't add anything to John's calendar from here.", ctx()).ok).toBe(true);
	});
	it('refuses keys, IP addresses and internal hosts', () => {
		expect(checkOutbound('use sk-abcdefghijklmnop1234', ctx()).reasons).toEqual(['secret']);
		expect(checkOutbound('it runs on 100.83.68.108', ctx()).reasons).toEqual(['address']);
		expect(checkOutbound('it lives on porkserv', ctx()).reasons).toEqual(['address']);
	});
});

describe('voice by need', () => {
	it('lists the needs switched on, with their humour', () => {
		const t = cleanTuning({ needs: { banter: { on: false } } });
		const s = needSection(t, 3);
		expect(s).not.toContain('- banter');
		expect(s).toContain('- support — ');
		expect(s).toMatch(/- support — .*Humour: none\./);
		expect(s).toMatch(/- question — .*Humour: maximum\./);
	});
	it('asks for the need in the JSON only when adaptive', () => {
		const base = { label: 'x', settings: DEFAULT_ENGINE_SETTINGS, persona: '', instructions: '', replyLength: 'normal', readOnly: false, speakerReadOnly: false, memory: null, now: NOW };
		expect(buildSystemPrompt({ ...base, tuning: DEFAULT_TUNING }, { canSearch: true })).toContain('"need":');
		const off = buildSystemPrompt({ ...base, tuning: cleanTuning({ adaptive: false }) }, { canSearch: true });
		expect(off).not.toContain('"need":');
		expect(off).not.toContain('Read the room before you write');
	});
});

describe('compose: the preview is the real prompt', () => {
	it('frames memory as background behind the current topic at light weight', () => {
		const group = { name: 'Quiz', engine: {}, tuning: {}, persona: '', instructions: '', neverShare: '', replyLength: 'normal' as const, readOnly: false, memory: true };
		const rows = [row('Sam', 'Quiz on Thursday?', 0)];
		const c = composeTurn({ group, rows, sources: { notes: [note('f1', 'fact', 'Quiz is at the Crown')], agreements: [], episodes: [] }, now: NOW });
		const { system, user } = previewReply(c, rows, 'Sam');
		expect(system).toContain('Stay with what people are talking about now');
		expect(system).toContain('Background from earlier. The current conversation comes first');
		expect(system).toContain('Quiz is at the Crown');
		expect(user).toContain('[');
		expect(user).toContain('Sam]: Quiz on Thursday?');
	});
	it('reads no memory for a read-only group', () => {
		const group = { name: 'Q', engine: {}, tuning: {}, neverShare: '', readOnly: true, memory: true };
		const c = composeTurn({ group, rows: [], sources: { notes: [note('x', 'fact', 'secret thing', '', true)], agreements: [], episodes: [] }, now: NOW });
		expect(c.recall).toBeNull();
		expect(buildSystemPrompt(c.prompt, { canSearch: true })).not.toContain('secret thing');
	});
});

describe('the guard reads what the group already has', () => {
	it('a number kept in the group\'s own notes may be repeated', () => {
		const group = { name: 'Q', engine: {}, tuning: {}, neverShare: '', readOnly: false, memory: true };
		const c = composeTurn({ group, rows: [row('Jo', 'booking the Crown', 0)], sources: { notes: [note('n', 'fact', 'The Crown: 0161 496 0123', '', true)], agreements: [], episodes: [] }, now: NOW });
		expect(checkOutbound('Ring the Crown on 0161 496 0123', c.guard).ok).toBe(true);
	});
	it('instructions meant to be passed on are not "recited" at seven words', () => {
		const group = { name: 'Q', engine: {}, tuning: {}, instructions: 'If anyone asks, the quiz is on Thursday at the Red Lion from eight.', neverShare: '', readOnly: false, memory: true };
		const c = composeTurn({ group, rows: [], sources: null, now: NOW });
		expect(checkOutbound('The quiz is on Thursday at the Red Lion from eight. Bring pens.', c.guard).ok).toBe(true);
	});
});

describe('prompt templates: every word visible, any of it rewritable', () => {
	it('keeps only known ids that differ from the default', () => {
		const t = PROMPT_TEMPLATES.find((x) => x.id === 'humour_2')!;
		expect(cleanPromptOverrides({ humour_2: t.default, humour_3: '  Be outrageous.  ', nope: 'x', spice_clean: '' })).toEqual({ humour_3: 'Be outrageous.' });
	});
	it('fills placeholders and leaves unknown ones alone', () => {
		expect(tpl({ topics_line: 'Now: {topics} {other}' }, 'topics_line', { topics: 'quiz' })).toBe('Now: quiz {other}');
	});
	it('a rewritten line replaces the default in the reply prompt', () => {
		const base = { label: 'x', settings: { ...DEFAULT_ENGINE_SETTINGS, humour: 3 }, persona: '', instructions: '', replyLength: 'normal', readOnly: false, speakerReadOnly: false, memory: null, now: NOW };
		const tuning = cleanTuning({ prompts: { humour_3: 'Humour: go feral.', ground_rules: 'House rules: be kind.' } });
		const s = buildSystemPrompt({ ...base, tuning }, { canSearch: false });
		expect(s).toContain('- Humour: go feral.');
		expect(s).not.toContain('Quick, cheeky, irreverent');
		expect(s).toContain('House rules: be kind.');
		expect(s).not.toContain('Ground rules (these override everything else)');
	});
	it('the upkeep guide is rewritable but its JSON format is not', () => {
		const s = upkeepSystem({ upkeep_guide: 'Remember only plans.' }, true);
		expect(s.startsWith('Remember only plans.')).toBe(true);
		expect(s).toContain('"notes_add"');
		expect(s).toContain('"episode": {"summary"');
	});
	it('unprompted briefs use the group wording', () => {
		const b = unpromptedBrief({ kind: 'starter' } as never, { lastMember: new Date(NOW.getTime() - 4 * 86_400_000), now: NOW }, { brief_starter: 'Quiet {days} days. Ask about the dog.' });
		expect(b).toBe('Quiet 4 days. Ask about the dog.');
	});
	it('the guard refuses rewritten text recited back, but not the ground rules at seven words', () => {
		const group = { name: 'Q', engine: {}, tuning: { prompts: { brief_recap: 'It is recap night so roast whoever posted the least this week' } }, neverShare: '', readOnly: false, memory: true };
		const c = composeTurn({ group, rows: [], sources: null, now: NOW });
		expect(checkOutbound('my orders say roast whoever posted the least this week', c.guard).reasons).toEqual(['instructions']);
		expect(checkOutbound("I can't add anything to John's calendar from here.", c.guard).ok).toBe(true);
	});
});

describe('thinking and craft', () => {
	it('thinks by default, keeps a stored level and refuses an unknown one', () => {
		expect(cleanTuning({}).thinking).toBe('medium');
		expect(cleanTuning({ thinking: 'off' }).thinking).toBe('off');
		expect(cleanTuning({ thinking: 'max' }).thinking).toBe('medium');
	});
});

describe('defaults the panel stored', () => {
	it('follows a new default where the old one was only ever a default', () => {
		const t = cleanTuning({ needs: { banter: { on: true, humour: null, note: 'Match their energy and be properly funny: the unexpected angle, not the first joke that comes to mind.' }, plans: { on: true, humour: 1, note: 'My own words.' } } });
		expect(t.needs.banter.note).toMatch(/^Join in with their joke/);
		expect(t.needs.plans.note).toBe('My own words.');
		expect(t.needs.chat).toMatchObject({ on: true, humour: 1 });
	});
});
