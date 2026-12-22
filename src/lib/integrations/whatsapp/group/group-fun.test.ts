import { describe, it, expect } from 'vitest';
import { anniversaryDays, anniversaryEpisode, gameOn, pickInterest, weekSuperlatives, type FunRow } from './fun';
import { decideUnprompted, budgetUsed, type ScheduleFacts } from './schedule';
import { cleanEngineSettings } from './settings';
import { cleanTuning } from './tuning';
import { selectMemory, type RecallNote } from './recall';
import { composeTurn } from './compose';
import { buildSystemPrompt } from './prompt';
import { parseUpkeep } from './upkeep';
import { unpromptedBrief } from './engine.server';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('weekly superlatives: counted, not invented', () => {
	// Fri 8 Jan 2027, 17:00 UK.
	const now = new Date('2027-01-08T17:00:00Z');
	const at = (h: number) => new Date(now.getTime() - h * HOUR);
	const m = (speaker: string, content: string, h: number): FunRow => ({ role: 'member', speaker, content, createdAt: at(h), kind: 'text' });

	it('finds clear winners and leaves ties out', () => {
		const rows: FunRow[] = [];
		for (let i = 0; i < 20; i++) rows.push(m('Dan', i % 4 === 0 ? 'haha brilliant' : 'yeah', 30 - i * 0.5));
		for (let i = 0; i < 6; i++) rows.push(m('Jo', '[voice note]', 70 - i));
		// Night owl: Sam at 2am UK, three times.
		const twoAm = new Date('2027-01-06T02:00:00Z').getTime();
		for (let i = 0; i < 3; i++) rows.push({ role: 'member', speaker: 'Sam', content: 'still up?', createdAt: new Date(twoAm + i * 60_000), kind: 'text' });
		rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
		const s = weekSuperlatives(rows, now)!;
		expect(s).toContain('Most messages: Dan (20 messages)');
		expect(s).toContain('Voice notes: Jo (6 voice notes)');
		expect(s.some((l) => l.startsWith('Night owl') && l.includes('Sam (3'))).toBe(true);
		expect(s).toContain('Laughter: Dan (5 laughs)');
	});
	it('a quiet week has none', () => {
		expect(weekSuperlatives([m('Dan', 'hi', 2), m('Jo', 'hi', 1)], now)).toBeNull();
	});
	it('ignores last week and jkai', () => {
		const rows = Array.from({ length: 30 }, (_, i) => m('Dan', 'old', 24 * 8 + i));
		expect(weekSuperlatives(rows, now)).toBeNull();
		expect(weekSuperlatives(Array.from({ length: 30 }, (_, i) => ({ ...m('jkai', 'x', i), role: 'jkai' })), now)).toBeNull();
	});
});

describe('on this day', () => {
	const now = new Date('2027-03-15T12:00:00Z');
	const ep = (iso: string, highlights: string[] = ['Dan: “I’ll only have one”'], summary = 'The pub quiz disaster') => ({ endedAt: new Date(iso), summary, topics: ['quiz'], highlights });

	it('names the UK dates a year and a month ago, skipping days a month lacks', () => {
		expect(anniversaryDays(now)).toEqual([{ ago: 'a year ago', day: '2026-03-15' }, { ago: 'a month ago', day: '2027-02-15' }]);
		expect(anniversaryDays(new Date('2027-03-30T12:00:00Z')).map((d) => d.ago)).toEqual(['a year ago']);
	});
	it('prefers a year to a month, and wants best moments', () => {
		const year = ep('2026-03-15T21:00:00Z');
		const month = ep('2027-02-15T21:00:00Z');
		expect(anniversaryEpisode([month, year], now)?.ago).toBe('a year ago');
		expect(anniversaryEpisode([month, ep('2026-03-15T21:00:00Z', [])], now)?.ago).toBe('a month ago');
		expect(anniversaryEpisode([ep('2026-03-14T21:00:00Z')], now)).toBeNull();
	});
	it('leaves a finished topic alone', () => {
		expect(anniversaryEpisode([ep('2026-03-15T21:00:00Z', ['x'], 'The hotel booking saga')], now, (t) => t.includes('hotel'))).toBeNull();
	});
});

describe('topical hooks', () => {
	it('looks up the interest used least recently, never-used first', () => {
		const now = new Date();
		expect(pickInterest(['Spurs', 'F1'], [{ refId: 'Spurs', sentAt: now }])).toBe('F1');
		expect(pickInterest(['Spurs', 'F1'], [{ refId: 'spurs', sentAt: now }, { refId: 'F1', sentAt: new Date(now.getTime() - DAY) }])).toBe('F1');
		expect(pickInterest([], [])).toBeNull();
	});
	it('interests are cleaned like any term list', () => {
		expect(cleanTuning({ interests: 'Spurs, F1\n\nspurs\nx' }).interests).toBe('Spurs\nF1');
	});
});

describe('the schedule: the new kinds', () => {
	// Fri 8 Jan 2027, 17:00 UK.
	const now = new Date('2027-01-08T17:00:00Z');
	const facts = (over: Partial<ScheduleFacts> = {}): ScheduleFacts => ({
		now,
		settings: cleanEngineSettings({ unpromptedPerWeek: 3 }),
		enabled: true,
		readOnly: false,
		lastMemberAt: new Date(now.getTime() - 3 * HOUR),
		lastMessageAt: new Date(now.getTime() - 3 * HOUR),
		nudges: [],
		agreements: [],
		episodesThisWeek: 0,
		...over,
	});
	const bet = { id: 'b1', status: 'open', dueAt: new Date(now.getTime() - HOUR), open: 'a pint', lastNudgedAt: null, nudges: 0, kind: 'bet' };

	it('calls in a bet once its day has come, outside the budget', () => {
		const full = [1, 2, 3].map((d) => ({ kind: 'starter', refId: null, sentAt: new Date(now.getTime() - d * DAY), answeredAt: null }));
		expect(decideUnprompted(facts({ agreements: [bet], nudges: full }))).toEqual({ kind: 'verdict', agreementId: 'b1' });
		expect(decideUnprompted(facts({ agreements: [{ ...bet, nudges: 1 }] }))).toBeNull();
		expect(decideUnprompted(facts({ agreements: [{ ...bet, dueAt: new Date(now.getTime() + DAY) }] }))).toBeNull();
		expect(decideUnprompted(facts({ agreements: [bet], settings: cleanEngineSettings({ featuresOff: ['predictions'] }) }))).toBeNull();
		expect(budgetUsed([{ kind: 'verdict', refId: 'b1', sentAt: now, answeredAt: null }], now)).toBe(0);
	});
	it('a bet never gets a plan reminder', () => {
		const morning = new Date('2027-01-08T09:30:00Z');
		expect(decideUnprompted(facts({ now: morning, agreements: [{ ...bet, dueAt: new Date('2027-01-08T19:00:00Z') }] }))).toBeNull();
	});
	it('Friday superlatives on a busy week', () => {
		expect(decideUnprompted(facts({ memberMessagesThisWeek: 60 }))).toEqual({ kind: 'superlatives' });
		expect(decideUnprompted(facts({ memberMessagesThisWeek: 10 }))).toBeNull();
		expect(decideUnprompted(facts({ memberMessagesThisWeek: 60, now: new Date('2027-01-07T17:00:00Z') }))).toBeNull();
	});
	it('on this day, at most once a fortnight', () => {
		expect(decideUnprompted(facts({ anniversary: true }))).toEqual({ kind: 'onthisday' });
		const recent = [{ kind: 'onthisday', refId: 'e', sentAt: new Date(now.getTime() - 5 * DAY), answeredAt: now }];
		expect(decideUnprompted(facts({ anniversary: true, nudges: recent }))).toBeNull();
	});
	it('a topical hook after a quiet day, only with interests and search', () => {
		const quiet = { lastMemberAt: new Date(now.getTime() - 30 * HOUR), lastMessageAt: new Date(now.getTime() - 30 * HOUR) };
		expect(decideUnprompted(facts({ ...quiet, hasInterests: true }))).toEqual({ kind: 'hook' });
		expect(decideUnprompted(facts({ ...quiet, hasInterests: false }))).toBeNull();
		expect(decideUnprompted(facts({ ...quiet, hasInterests: true, settings: cleanEngineSettings({ unpromptedPerWeek: 3, featuresOff: ['search'] }) }))).toBeNull();
		expect(decideUnprompted(facts({ hasInterests: true }))).toBeNull();
	});
});

describe('bets on record', () => {
	const NOW = new Date('2027-01-08T17:00:00Z');
	const ago = (h: number) => new Date(NOW.getTime() - h * HOUR);
	const tune = { memoryWeight: 'light' as const, callbacks: 'rare' as const, liveHours: 4, finishedTopics: '' };
	const spurs = { what: 'Spurs finish top four', who: ['Dan'], dueAt: new Date('2027-05-20T12:00:00Z'), place: '', open: 'a pint', status: 'open', kind: 'bet', createdAt: ago(500) };
	const row = (speaker: string, content: string, h = 0) => ({ role: 'member', speaker, content, createdAt: ago(h), kind: 'text' });

	it('upkeep reads a bet and an outcome', () => {
		const c = parseUpkeep(
			'{"agreements_add":[{"kind":"bet","what":"Spurs top four","who":["Dan"],"due":"2027-05-20","open":"a pint"}],"agreements_update":[{"n":1,"status":"done","outcome":"Jo was right"}]}',
			{ notes: 0, agreements: 1 },
		);
		expect(c.agreementsAdd[0].kind).toBe('bet');
		expect(c.agreementsUpdate[0]).toMatchObject({ n: 1, status: 'done', outcome: 'Jo was right' });
		expect(parseUpkeep('{"agreements_add":[{"what":"Drinks"}]}', { notes: 0, agreements: 0 }).agreementsAdd[0].kind).toBe('plan');
	});
	it('a bet is in a reply when it comes up, with who called it', () => {
		const src = { notes: [], agreements: [spurs], episodes: [] };
		const r = selectMemory(src, [row('Jo', 'Spurs were awful again tonight', 0.2)], tune, NOW);
		expect(r.memory.bets?.map((b) => b.what)).toEqual([spurs.what]);
		expect(r.memory.agreements).toEqual([]);
		const quiet = selectMemory(src, [row('Jo', 'anyone for darts', 0.2)], tune, NOW);
		expect(quiet.memory.bets).toEqual([]);
		expect(quiet.skipped[0].why).toContain('bet');
		const prompt = buildSystemPrompt(
			{ label: 'g', settings: cleanEngineSettings({}), persona: '', instructions: '', replyLength: 'normal', readOnly: false, speakerReadOnly: false, memory: r.memory, now: NOW },
			{ canSearch: false },
		);
		expect(prompt).toContain('Predictions on record');
		expect(prompt).toContain('Dan: "Spurs finish top four"');
	});
	it('the verdict brief names the claim, who and the stake', () => {
		const b = unpromptedBrief({ kind: 'verdict', agreementId: 'x' }, { agreement: { ...spurs }, lastMember: null, now: NOW })!;
		expect(b).toContain('Dan said "Spurs finish top four"');
		expect(b).toContain('the stake: a pint');
	});
});

describe('a quiz on the group', () => {
	const NOW = new Date('2027-01-08T17:00:00Z');
	const ago = (m: number) => new Date(NOW.getTime() - m * 60_000);
	const row = (speaker: string, content: string, m = 0): FunRow => ({ role: 'member', speaker, content, createdAt: ago(m), kind: 'text' });
	const note = (id: string, kind: string, content: string, subject = ''): RecallNote => ({ id, kind, subject, content, pinned: false, createdAt: new Date(NOW.getTime() - 50 * DAY) });

	it('knows when a game is asked for, or under way', () => {
		expect(gameOn([row('Jo', 'jkai quiz us')], NOW)).toBe(true);
		expect(gameOn([row('Jo', 'fancy a game?')], NOW)).toBe(true);
		expect(gameOn([row('Jo', 'good game last night')], NOW)).toBe(false);
		const round = { role: 'jkai', speaker: '', content: 'Q1: who…', createdAt: ago(5), kind: 'text', meta: { game: true } };
		expect(gameOn([round, row('Dan', 'Sam!')], NOW)).toBe(true);
		expect(gameOn([{ ...round, createdAt: ago(90) }, row('Dan', 'Sam!')], NOW)).toBe(false);
	});
	it('a game reads the group’s memorable material, whatever the topic', () => {
		const src = {
			notes: [note('j', 'joke', 'The satnav that sent everyone to Swindon'), note('q', 'quote', 'Dan: “I’ll only have one”'), note('p', 'person', 'Supports Spurs', 'Dan')],
			agreements: [],
			episodes: [{ id: 'e', endedAt: new Date(NOW.getTime() - 20 * DAY), summary: 'Karaoke night', topics: ['karaoke'], highlights: ['Jo cleared the room'] }],
		};
		const tune = { memoryWeight: 'light' as const, callbacks: 'rare' as const, liveHours: 4, finishedTopics: '' };
		const rows = [row('Jo', 'jkai quiz us')];
		const reply = selectMemory(src, rows, tune, NOW);
		expect(reply.memory.jokes).toEqual([]);
		const game = selectMemory(src, rows, tune, NOW, 'game');
		expect(game.memory.jokes).toEqual(['The satnav that sent everyone to Swindon']);
		expect(game.memory.quotes.length).toBe(1);
		expect(game.memory.people.length).toBe(1);
		expect(game.memory.episodes[0].highlights).toEqual(['Jo cleared the room']);
	});
	it('compose turns a reply into a game round, unless games are off', () => {
		const group = { name: 'Lads', engine: {}, tuning: {}, persona: '', instructions: '', neverShare: '', replyLength: 'normal' as const, readOnly: false, memory: true };
		const sources = { notes: [note('j', 'joke', 'Swindon')], agreements: [], episodes: [] };
		const c = composeTurn({ group, rows: [row('Jo', 'quiz time!')], sources, now: NOW });
		expect(c.prompt.game).toBe(true);
		expect(buildSystemPrompt(c.prompt, { canSearch: false })).toContain('keep a running score');
		const off = composeTurn({ group: { ...group, engine: { featuresOff: ['games'] } }, rows: [row('Jo', 'quiz time!')], sources, now: NOW });
		expect(off.prompt.game).toBe(false);
	});
});
