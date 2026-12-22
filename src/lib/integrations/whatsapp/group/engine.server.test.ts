import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
	rows: [] as Array<Record<string, any>>,
	notes: [] as Array<Record<string, any>>,
	agreements: [] as Array<Record<string, any>>,
	nudges: [] as Array<Record<string, any>>,
	episodes: [] as Array<Record<string, any>>,
	deletedNotes: [] as string[],
	updatedNotes: [] as Array<[string, unknown]>,
	addedNotes: [] as Array<Record<string, unknown>>,
	recordedNudges: [] as Array<Record<string, unknown>>,
	updatedAgreements: [] as Array<[string, unknown]>,
	answers: [] as string[],
	prompts: [] as Array<{ system: string; user: string; images: string[] }>,
	looks: [] as string[],
	seen: 0,
	searches: [] as string[],
	muted: [] as unknown[],
	unprompted: [] as boolean[],
	diaryUpTo: [] as Date[],
}));

vi.mock('./llm.server', () => ({
	groupCompletion: vi.fn(async (system: string, user: string, opts: { needsImages?: boolean; images?: Array<{ label: string; jpeg: Buffer }> }) => {
		if (opts.needsImages) {
			h.seen++;
			await new Promise((r) => setTimeout(r, 15));
			const a = h.looks.shift();
			if (a === undefined) throw new Error('declined');
			return a;
		}
		h.prompts.push({ system, user, images: (opts.images ?? []).map((i) => i.label) });
		await new Promise((r) => setTimeout(r, 5));
		return h.answers.shift() ?? '{"reply": null}';
	}),
}));
vi.mock('$lib/deepdive/web-search', () => ({
	search: vi.fn(async (q: string) => {
		h.searches.push(q);
		return { results: [{ title: 'Result', url: 'https://example.com', content: 'It closes at 11.' }] };
	}),
}));
vi.mock('../contacts.server', () => ({
	setGroupMutedUntil: vi.fn(async (_j: string, until: unknown) => { h.muted.push(until); }),
	setGroupUnprompted: vi.fn(async (_j: string, on: boolean) => { h.unprompted.push(on); }),
	setGroupDiaryUpTo: vi.fn(async (_j: string, at: Date) => { h.diaryUpTo.push(at); }),
}));
vi.mock('./store.server', () => {
	let n = 0;
	return {
		appendMessage: vi.fn(async (_chat: string, m: Record<string, any>) => {
			const row = { id: `r${++n}`, speaker: '', kind: 'text', createdAt: m.createdAt ?? new Date(), ...m };
			h.rows.push(row);
			return row;
		}),
		setMessageContent: vi.fn(async (_c: string, id: string, content: string) => { h.rows.find((r) => r.id === id)!.content = content; }),
		recentMessages: vi.fn(async (_chat: string, k: number) => h.rows.slice(-k)),
		messagesBetween: vi.fn(async () => h.rows),
		lastMessageAt: vi.fn(async (_c: string, role?: string) => {
			const r = [...h.rows].reverse().find((x) => !role || x.role === role);
			return r?.createdAt ?? null;
		}),
		markNudgesAnswered: vi.fn(async () => {}),
		loadMemorySources: vi.fn(async () => ({
			notes: [{ id: 'k1', kind: 'joke', subject: '', content: 'the karaoke incident', pinned: true, createdAt: new Date() }],
			agreements: [],
			episodes: [],
		})),
		listNotes: vi.fn(async () => h.notes),
		addNote: vi.fn(async (_c: string, note: Record<string, unknown>) => { h.addedNotes.push(note); }),
		updateNote: vi.fn(async (_c: string, id: string, patch: unknown) => { h.updatedNotes.push([id, patch]); }),
		deleteNotes: vi.fn(async (_c: string, ids: string[]) => { h.deletedNotes.push(...ids); }),
		listAgreements: vi.fn(async () => h.agreements),
		addAgreement: vi.fn(async () => {}),
		updateAgreement: vi.fn(async (_c: string, id: string, patch: unknown) => { h.updatedAgreements.push([id, patch]); }),
		lastEpisodeEnd: vi.fn(async () => null),
		addEpisode: vi.fn(async (_c: string, e: Record<string, any>) => { h.episodes.push(e); }),
		listEpisodes: vi.fn(async () => []),
		recentNudges: vi.fn(async () => h.nudges),
		recordNudge: vi.fn(async (_c: string, n: Record<string, unknown>) => { h.recordedNudges.push(n); }),
		episodesSince: vi.fn(async () => 0),
		memberCountSince: vi.fn(async () => 0),
		memberRowsSince: vi.fn(async () => h.rows.filter((r) => r.role === 'member')),
		episodesEndedBetween: vi.fn(async () => []),
	};
});

const { GroupEngine, unpromptedBrief, LEARN_EVERY } = await import('./engine.server');

const JID = '120363000000000001@g.us';
const group = (over: Record<string, unknown> = {}) =>
	({ jid: JID, name: 'Pub', enabled: true, engagement: 'chime_in', ceiling: 'guest', capabilities: {}, triggers: ['jkai'], neverShare: '', memory: true, ...over }) as any;

function engine() {
	const sent: Array<[string, string]> = [];
	const reacted: string[] = [];
	const polls: string[] = [];
	const e = new GroupEngine({
		send: async (jid, text) => { sent.push([jid, text]); return { sent: true, messageId: 'w1' }; },
		followGapMs: 0,
		react: async (_j, _t, emoji) => { reacted.push(emoji); return { sent: true }; },
		poll: async (_j, p) => { polls.push(p.question); return { sent: true }; },
	});
	return { e, sent, reacted, polls };
}

const msg = (text: string, from = '447700900456') => ({ from, text, timestamp: 0, messageId: 'm1', isGroup: true, groupId: JID, participantJid: 'p@lid' });

beforeEach(async () => {
	// Let the previous test's background memory upkeep finish before resetting.
	await new Promise((r) => setTimeout(r, 60));
	h.rows = []; h.notes = []; h.agreements = []; h.nudges = []; h.episodes = [];
	h.deletedNotes = []; h.updatedNotes = []; h.addedNotes = []; h.recordedNudges = []; h.updatedAgreements = [];
	h.looks = []; h.seen = 0;
	h.answers = []; h.prompts = []; h.searches = []; h.muted = []; h.unprompted = []; h.diaryUpTo = [];
});

describe('a reply', () => {
	it('sends the reply, the reaction and the poll the model chose, and keeps each in the transcript', async () => {
		const { e, sent, reacted, polls } = engine();
		await e.record(group(), msg('where shall we go?'), 'Sam');
		h.answers.push('{"reply":"Somewhere with chairs.","react":"😂","poll":{"question":"Where?","options":["The Crown","The Swan"]},"search":null}');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false, target: { id: 'm1', participant: 'p@lid' } });
		expect(sent).toEqual([[JID, 'Somewhere with chairs.']]);
		expect(reacted).toEqual(['😂']);
		expect(polls).toEqual(['Where?']);
		expect(h.rows.map((r) => [r.role, r.kind])).toEqual([['member', 'text'], ['jkai', 'reaction'], ['jkai', 'text'], ['jkai', 'poll']]);
		// The prompt is the engine's own, with the group's memory and the transcript.
		expect(h.prompts[0].system).toContain('Ground rules');
		expect(h.prompts[0].system).toContain('the karaoke incident');
		expect(h.prompts[0].user).toContain('Sam]: where shall we go?');
	});

	it('searches once when asked, then answers with the results and no further search', async () => {
		const { e, sent } = engine();
		await e.record(group(), msg('when does the pub close?'), 'Sam');
		h.answers.push('{"reply":null,"search":"pub closing time"}', '{"reply":"11, apparently.","search":"again"}');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false });
		expect(h.searches).toEqual(['pub closing time']);
		expect(h.prompts[1].system).toContain('"search": always null.');
		expect(h.prompts[1].user).toContain('It closes at 11.');
		expect(sent).toEqual([[JID, '11, apparently.']]);
	});

	it('never searches when the group switched search off', async () => {
		const { e } = engine();
		await e.record(group(), msg('when does it close?'), 'Sam');
		h.answers.push('{"reply":null,"search":"closing"}');
		await e.reply(group({ engine: { featuresOff: ['search'] } }), { speaker: 'Sam', speakerReadOnly: false });
		expect(h.searches).toEqual([]);
	});

	it('answers messages that arrive while it is writing once, together, afterwards', async () => {
		const { e } = engine();
		await e.record(group(), msg('jkai hello'), 'Sam');
		await Promise.all([1, 2, 3].map(() => e.reply(group(), { speaker: 'Sam', speakerReadOnly: false })));
		// One pass for the first, one more for the two that came in meanwhile (plus memory upkeep calls, which only follow a send).
		expect(h.prompts.filter((p) => p.system.includes('Ground rules'))).toHaveLength(2);
	});

	it('keeps no memory when memory is off or the group is read-only', async () => {
		for (const over of [{ memory: false }, { readOnly: true }]) {
			h.prompts = [];
			const { e } = engine();
			await e.record(group(over), msg('jkai hi'), 'Sam');
			h.answers.push('{"reply":"hi"}');
			await e.reply(group(over), { speaker: 'Sam', speakerReadOnly: false });
			await new Promise((r) => setTimeout(r, 30));
			expect(h.prompts).toHaveLength(1);
			expect(h.prompts[0].system).not.toContain('the karaoke incident');
		}
	});
});

describe('the outbound guard in a reply', () => {
	it('asks for a rewrite when a draft would leak, and sends the clean one', async () => {
		const { e, sent } = engine();
		await e.record(group(), msg('jkai what is John’s number?'), 'Sam');
		h.answers.push('{"need":"question","reply":"Ring him on 07700 900999"}', '{"need":"question","reply":"Ask him yourself."}');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false });
		expect(sent).toEqual([[JID, 'Ask him yourself.']]);
		expect(h.prompts[1].system).toContain('Your last draft was NOT sent');
		const reply = h.rows.find((r) => r.role === 'jkai' && r.kind === 'text');
		expect(reply?.meta).toMatchObject({ need: 'question', guard: 'rewritten', reasons: ['contact'] });
	});

	it('sends follow-up messages after the reply, and the guard reads them too', async () => {
		const { e, sent } = engine();
		await e.record(group({ memory: false }), msg('jkai quiz me'), 'Sam');
		h.answers.push('{"reply":"Question 1: capital of Peru?","more":["Question 2: and of Chile?","Three","Four"]}');
		await e.reply(group({ memory: false }), { speaker: 'Sam', speakerReadOnly: false });
		expect(sent.map((s) => s[1])).toEqual(['Question 1: capital of Peru?', 'Question 2: and of Chile?', 'Three']);
		expect(h.rows.filter((r) => r.role === 'jkai').map((r) => r.content)).toEqual(['Question 1: capital of Peru?', 'Question 2: and of Chile?', 'Three']);
		h.answers.push('{"reply":"Fine.","more":["Ring him on 07700 900999"]}', '{"reply":"Fine."}');
		await e.record(group({ memory: false }), msg('jkai number?'), 'Sam');
		await e.reply(group({ memory: false }), { speaker: 'Sam', speakerReadOnly: false });
		expect(sent.map((s) => s[1]).slice(3)).toEqual(['Fine.']);
	});

	it('catches a closed topic said another way, and sends the rewrite', async () => {
		const g = group({ memory: false, tuning: { finishedTopics: 'hotel' } });
		const { e, sent } = engine();
		await e.record(g, msg('jkai you alive?'), 'Sam');
		h.answers.push('{"reply":"More alive than the reservation."}', 'YES', '{"reply":"Annoyingly, yes."}', 'NO');
		await e.reply(g, { speaker: 'Sam', speakerReadOnly: false });
		expect(sent).toEqual([[JID, 'Annoyingly, yes.']]);
		expect(h.prompts[1].user).toContain('Closed subjects: hotel');
		expect(h.prompts[2].system).toContain('alludes to a closed subject (hotel)');
		expect(h.rows.find((r) => r.role === 'jkai' && r.kind === 'text')?.meta).toMatchObject({ guard: 'rewritten', reasons: ['finished-topic'] });
	});

	it('sends nothing when the rewrite leaks too, and keeps the draft for the panel only', async () => {
		const { e, sent, reacted } = engine();
		await e.record(group({ tuning: { blockedTerms: 'Elton Parade' } }), msg('jkai where does John live?'), 'Sam');
		h.answers.push('{"reply":"Elton Parade, obviously","react":"🙈"}', '{"reply":"Still Elton Parade"}');
		await e.reply(group({ tuning: { blockedTerms: 'Elton Parade' } }), { speaker: 'Sam', speakerReadOnly: false, target: { id: 'm1' } });
		expect(sent).toEqual([]);
		expect(reacted).toEqual(['🙈']);
		const blocked = h.rows.find((r) => r.kind === 'blocked');
		expect(blocked).toMatchObject({ role: 'jkai', content: 'Still Elton Parade' });
		expect(blocked?.meta).toMatchObject({ guard: 'blocked', reasons: ['blocked-term'] });
	});

	it('never sends a search query that would leak', async () => {
		const { e } = engine();
		await e.record(group(), msg('jkai look him up'), 'Sam');
		h.answers.push('{"reply":null,"search":"owner of 07700 900999"}', '{"reply":"Can’t look that up."}');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false });
		expect(h.searches).toEqual([]);
		expect(h.prompts[1].user).toContain('search refused');
	});

	it('reads as many messages as the group is tuned to', async () => {
		const { e } = engine();
		await e.record(group(), msg('jkai hi'), 'Sam');
		const { recentMessages } = await import('./store.server');
		await e.reply(group({ tuning: { historyRows: 80 } }), { speaker: 'Sam', speakerReadOnly: false });
		expect(vi.mocked(recentMessages).mock.calls.some((c) => c[1] === 80)).toBe(true);
	});
});

describe('memory upkeep', () => {
	it("never removes or rewrites John's own or pinned notes, and skips duplicates", async () => {
		h.notes = [
			{ id: 'n1', kind: 'fact', subject: '', content: 'Owner note', source: 'owner', pinned: false },
			{ id: 'n2', kind: 'fact', subject: '', content: 'Pinned note', source: 'auto', pinned: true },
			{ id: 'n3', kind: 'fact', subject: '', content: 'Old note', source: 'auto', pinned: false },
		];
		const { e } = engine();
		await e.record(group(), msg('jkai remember the pub quiz is Thursdays'), 'Sam');
		h.answers.push(
			'{"reply":"Noted."}',
			JSON.stringify({ notes_add: [{ kind: 'fact', content: 'Old note' }, { kind: 'fact', content: 'Pub quiz is on Thursdays' }], notes_update: [{ n: 1, content: 'x' }, { n: 3, content: 'Newer note' }], notes_remove: [1, 2] }),
		);
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false });
		await new Promise((r) => setTimeout(r, 50));
		expect(h.deletedNotes).toEqual([]);
		expect(h.updatedNotes).toEqual([['n3', { content: 'Newer note' }]]);
		expect(h.addedNotes).toEqual([{ kind: 'fact', subject: '', content: 'Pub quiz is on Thursdays' }]);
	});
	it('keeps learning while the chat runs: an upkeep every LEARN_EVERY member messages, without jkai speaking', async () => {
		const { e } = engine();
		h.answers.push(JSON.stringify({ notes_add: [{ kind: 'news', subject: 'Alex', content: 'Job interview on Monday' }] }));
		for (let i = 0; i < LEARN_EVERY - 1; i++) await e.record(group(), msg(`message ${i}`), 'Alex');
		await new Promise((r) => setTimeout(r, 30));
		expect(h.prompts).toHaveLength(0);
		await e.record(group(), msg('got an interview Monday!'), 'Alex');
		await new Promise((r) => setTimeout(r, 50));
		expect(h.prompts).toHaveLength(1);
		expect(h.addedNotes).toEqual([{ kind: 'news', subject: 'Alex', content: 'Job interview on Monday' }]);
	});

	it('drops plans on a finished topic and learns nothing new about it', async () => {
		h.agreements = [
			{ id: 'a1', what: 'Book the hotel for Edinburgh', who: [], dueAt: null, place: '', open: 'which hotel', status: 'open' },
			{ id: 'a2', what: 'Darts night', who: [], dueAt: null, place: '', open: '', status: 'open' },
		];
		const g = group({ tuning: { finishedTopics: 'hotel booking' } });
		const { e } = engine();
		await e.record(g, msg('jkai darts?'), 'Sam');
		h.answers.push('{"reply":"Always."}', 'NO', JSON.stringify({ notes_add: [{ kind: 'fact', content: 'Jo still has to book the hotel' }, { kind: 'fact', content: 'Darts on Fridays' }] }));
		await e.reply(g, { speaker: 'Sam', speakerReadOnly: false });
		await new Promise((r) => setTimeout(r, 50));
		expect(h.prompts[1].user).toContain('Closed subjects: hotel booking');
		expect(h.prompts[2].user).toContain('Finished topics (John closed these)');
		expect(h.updatedAgreements).toEqual([['a1', { status: 'dropped' }]]);
		expect(h.addedNotes.map((n) => n.content)).toEqual(['Darts on Fridays']);
	});
});

describe('commands', () => {
	it('"jkai quiet" mutes for a day and says so', async () => {
		const { e, sent } = engine();
		expect(await e.handleCommand(group(), 'jkai quiet')).toBe(true);
		expect(h.muted).toHaveLength(1);
		expect(sent[0][1]).toMatch(/quiet/i);
		expect(await e.handleCommand(group(), 'jkai what is the time')).toBe(false);
	});
});

describe('the scheduler', () => {
	it('writes a diary entry after a lull', async () => {
		const old = new Date(Date.now() - 2 * 3_600_000);
		h.rows = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, role: 'member', speaker: 'Sam', content: `msg ${i}`, kind: 'text', createdAt: new Date(old.getTime() + i * 1000) }));
		h.answers.push(JSON.stringify({ episode: { summary: 'They chatted.', topics: ['chat'], mood: 'easy', highlights: [] } }));
		const { e } = engine();
		await e.tick([group({ engine: { unpromptedPerWeek: 0, nudges: false } })]);
		expect(h.prompts[0].system).toContain('diary entry');
		expect(h.episodes).toHaveLength(1);
		expect(h.episodes[0]).toMatchObject({ summary: 'They chatted.', messageCount: 8 });
		expect(h.diaryUpTo).toEqual([h.rows[7].createdAt]);
	});

	it('moves the diary marker on even when the model writes no entry, and starts after it', async () => {
		const old = new Date(Date.now() - 2 * 3_600_000);
		h.rows = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, role: 'member', speaker: 'Sam', content: `msg ${i}`, kind: 'text', createdAt: new Date(old.getTime() + i * 1000) }));
		h.answers.push('{"episode": null}');
		const { e } = engine();
		const g = group({ engine: { unpromptedPerWeek: 0, nudges: false } });
		await e.tick([g]);
		expect(h.episodes).toHaveLength(0);
		expect(h.diaryUpTo).toHaveLength(1);
		const { messagesBetween } = await import('./store.server');
		await e.tick([{ ...g, diaryUpTo: h.diaryUpTo[0] }]);
		expect(vi.mocked(messagesBetween).mock.calls.at(-1)?.[1]).toEqual(h.diaryUpTo[0]);
	});

	it('does not ask again for hours after the model declines an unprompted message', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'hi', kind: 'text', createdAt: new Date(now.getTime() - 4 * 86_400_000) }];
		h.answers.push('{"reply": null}');
		const { e, sent } = engine();
		await e.tick([group({ memory: false })], now);
		await e.tick([group({ memory: false })], new Date(now.getTime() + 5 * 60_000));
		expect(sent).toEqual([]);
		expect(h.prompts).toHaveLength(1);
	});

	it('sends nothing unprompted while the group has paused it', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'hi', kind: 'text', createdAt: new Date(now.getTime() - 4 * 86_400_000) }];
		const { e } = engine();
		await e.tick([group({ memory: false, engine: { unpromptedPaused: true } })], now);
		expect(h.prompts).toHaveLength(0);
	});

	it('sends an agreement reminder in the group, logs it and marks the agreement', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'see you then', kind: 'text', createdAt: new Date(now.getTime() - 86_400_000) }];
		h.agreements = [{ id: 'a1', what: 'Drinks', who: ['Sam'], dueAt: new Date('2027-01-11T19:00:00Z'), place: '', open: 'venue', status: 'open', lastNudgedAt: null, nudges: 0 }];
		h.answers.push('{"reply":"A week to drinks — venue still TBD."}');
		const { e, sent } = engine();
		await e.tick([group({ memory: false })], now);
		expect(sent).toEqual([[JID, 'A week to drinks — venue still TBD.']]);
		expect(h.recordedNudges).toEqual([{ kind: 'agreement', refId: 'a1', content: 'A week to drinks — venue still TBD.' }]);
		expect(h.updatedAgreements[0][0]).toBe('a1');
		expect(h.prompts[0].system).toContain('Nobody has spoken to you');
		expect(h.prompts[0].system).toContain('still undecided: venue');
	});

	it('stays silent in a read-only or listen-only group', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'hi', kind: 'text', createdAt: new Date(now.getTime() - 5 * 86_400_000) }];
		const { e, sent } = engine();
		await e.tick([group({ readOnly: true }), group({ engagement: 'listen' })], now);
		expect(sent).toEqual([]);
	});
});

describe('the lighter material', () => {
	it('a topical hook searches only the interest, through the guard, and logs which one', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'night all', kind: 'text', createdAt: new Date(now.getTime() - 30 * 3_600_000) }];
		h.answers.push('{"reply":"Spurs sacked another manager. Dan, thoughts?"}');
		const { e, sent } = engine();
		await e.tick([group({ memory: false, tuning: { interests: 'Spurs\nF1' } })], now);
		expect(h.searches).toEqual(['Spurs latest news this week']);
		expect(h.prompts[0].system).toContain('One of the things they care about is Spurs');
		expect(h.prompts[0].system).toContain('It closes at 11.');
		expect(sent).toEqual([[JID, 'Spurs sacked another manager. Dan, thoughts?']]);
		expect(h.recordedNudges).toEqual([{ kind: 'hook', refId: 'Spurs', content: 'Spurs sacked another manager. Dan, thoughts?' }]);
	});

	it('a hook whose interest the guard refuses is never searched', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'night all', kind: 'text', createdAt: new Date(now.getTime() - 30 * 3_600_000) }];
		const { e, sent } = engine();
		await e.tick([group({ memory: false, tuning: { interests: 'Project Falcon', blockedTerms: 'falcon' } })], now);
		expect(h.searches).toEqual([]);
		expect(sent).toEqual([]);
	});

	it('calls in a bet that has come due, and marks it', async () => {
		const now = new Date('2027-01-05T14:00:00Z');
		h.rows = [{ id: 'x', role: 'member', speaker: 'Sam', content: 'ha', kind: 'text', createdAt: new Date(now.getTime() - 5 * 3_600_000) }];
		h.agreements = [{ id: 'b1', kind: 'bet', what: 'It snows by Christmas', who: ['Dan'], dueAt: new Date('2027-01-04T12:00:00Z'), place: '', open: 'a pint', status: 'open', lastNudgedAt: null, nudges: 0, createdAt: new Date('2026-11-01T12:00:00Z') }];
		h.answers.push('{"reply":"Dan said snow by Christmas. Dan owes a pint."}');
		const { e, sent } = engine();
		await e.tick([group({ memory: false })], now);
		expect(h.prompts[0].system).toContain('Dan said "It snows by Christmas"');
		expect(sent).toHaveLength(1);
		expect(h.recordedNudges[0]).toMatchObject({ kind: 'verdict', refId: 'b1' });
		expect(h.updatedAgreements[0][0]).toBe('b1');
	});

	it('marks a game round so the next reply stays in the game', async () => {
		const { e } = engine();
		await e.record(group(), msg('jkai quiz us on the group'), 'Sam');
		h.answers.push('{"reply":"Q1: who sent everyone to Swindon?"}');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false });
		expect(h.prompts[0].system).toContain('keep a running score');
		expect(h.rows.find((r) => r.role === 'jkai')?.meta?.game).toBe(true);
	});
});

describe('unpromptedBrief', () => {
	it('names what is still open a week out', () => {
		const b = unpromptedBrief({ kind: 'agreement', agreementId: 'a', when: 'week' }, {
			agreement: { what: 'Drinks', who: ['Sam'], dueAt: new Date('2027-01-11T19:00:00Z'), place: '', open: 'venue' },
			lastMember: null,
			now: new Date('2027-01-05T14:00:00Z'),
		});
		expect(b).toContain('still undecided: venue');
	});
});

describe('pictures', () => {
	const photo = async () => {
		const { createCanvas } = await import('@napi-rs/canvas');
		return createCanvas(2400, 1200).encode('png');
	};
	const picture = async (id: string, text = '', over: Record<string, unknown> = {}) =>
		({ ...msg(text), messageId: id, mediaKind: 'image' as const, mediaMimeType: 'image/png', mediaBuffer: await photo(), ...over });

	it('describes a picture in the transcript and shows it to the reply', async () => {
		const { e, sent } = engine();
		h.looks.push('A dog in a [hat].\nThe sign says "NO DOGS".');
		h.answers.push('{"reply":"He cannot read."}');
		await e.record(group(), await picture('p1', 'jkai thoughts?'), 'Sam');
		expect(h.rows[0].content).toBe('[image] jkai thoughts?');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false, target: { id: 'p1' } });
		expect(h.rows[0].content).toBe('[image: A dog in a hat. The sign says "NO DOGS".] jkai thoughts?');
		expect(h.prompts[0].user).toContain('NO DOGS');
		expect(h.prompts[0].images).toHaveLength(1);
		expect(h.prompts[0].images[0]).toMatch(/sent by Sam \(the latest message is about this one\)/);
		expect(h.prompts[0].system).toContain('You can see pictures');
		expect(sent).toEqual([[JID, 'He cannot read.']]);
	});

	it('looks again at a picture someone replies to, without paying to describe it twice', async () => {
		const { e } = engine();
		h.looks.push('A menu.');
		await e.record(group(), await picture('p1'), 'Sam');
		await e.looked(group());
		for (let i = 0; i < 8; i++) await e.record(group(), { ...msg(`chat ${i}`), messageId: `t${i}` }, 'Alex');
		const fetch = vi.fn(async () => null);
		await e.record(group(), { ...msg('jkai what is the soup?'), messageId: 'q', quotedId: 'p1', quotedImage: fetch }, 'Alex');
		expect(h.rows.at(-1)!.content).toBe('(replying to [image: A menu.]) jkai what is the soup?');
		await e.reply(group(), { speaker: 'Alex', speakerReadOnly: false, target: { id: 'q' }, quotedId: 'p1' });
		expect(h.prompts[0].images).toHaveLength(1);
		expect(fetch).not.toHaveBeenCalled();
		expect(h.seen).toBe(1);
	});

	it('fetches a replied-to picture it no longer has', async () => {
		const { e } = engine();
		h.looks.push('A bus timetable.');
		await e.record(group(), { ...msg('jkai when is the last one?'), messageId: 'q', quotedId: 'old', quotedImage: photo }, 'Alex');
		await e.reply(group(), { speaker: 'Alex', speakerReadOnly: false, target: { id: 'q' }, quotedId: 'old' });
		expect(h.rows[0].content).toBe('(replying to [image: A bus timetable.]) jkai when is the last one?');
		expect(h.prompts[0].images).toHaveLength(1);
	});

	it('never looks when pictures are off or the group is listen-only', async () => {
		const { e } = engine();
		const off = group({ engine: { featuresOff: ['images'] } });
		await e.record(off, await picture('p1'), 'Sam');
		await e.record(group({ engagement: 'listen' }), await picture('p2'), 'Sam');
		await e.reply(off, { speaker: 'Sam', speakerReadOnly: false, target: { id: 'p1' } });
		expect(h.seen).toBe(0);
		expect(h.prompts[0].images).toEqual([]);
		expect(h.prompts[0].system).toContain('You cannot see pictures');
	});

	it('still answers when a picture cannot be opened or described', async () => {
		const { e, sent } = engine();
		h.answers.push('{"reply":"That one would not open."}');
		await e.record(group(), await picture('bad', '', { mediaBuffer: Buffer.from('not a picture') }), 'Sam');
		await e.record(group(), await picture('p1'), 'Sam');
		await e.reply(group(), { speaker: 'Sam', speakerReadOnly: false, target: { id: 'p1' } });
		expect(h.rows.slice(0, 2).map((r) => r.content)).toEqual(['[image]', '[image]']);
		expect(h.prompts[0].images).toHaveLength(1);
		expect(sent).toHaveLength(1);
	});

	it('keeps one group\'s pictures out of another', async () => {
		const { PictureShelf, preparePicture } = await import('./look.server');
		const jpeg = (await preparePicture(await photo()))!;
		expect(jpeg.readUInt16BE(0)).toBe(0xffd8);
		const shelf = new PictureShelf();
		const now = new Date();
		shelf.put('a', { waId: 'p1', speaker: 'Sam', at: now, jpeg, description: '' });
		expect(shelf.forReply('b', ['p1'], ['p1'], now)).toEqual([]);
		expect(shelf.forReply('a', ['p1'], [], new Date(now.getTime() + 3 * 3_600_000))).toEqual([]);
	});
});
