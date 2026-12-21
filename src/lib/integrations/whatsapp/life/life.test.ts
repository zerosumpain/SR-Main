import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { aesEncryptGCM, hmacSign, proto } from '@whiskeysockets/baileys';
import { readPollVote } from '../poll-vote';
import { parseLifeCommand } from './commands';
import { drawMap, drawScene } from './draw';
import { LifeEngine, type LifeInbound } from './engine.server';
import { makePicture, readLook, townOf } from './picture';
import type { Brief } from './prompts';
import { townPng } from '../town-png.server';
import { newState, SEASON_DAYS, type LifeSettings, type LifeState } from './types';
import { applyCast, applyChanges, cleanProse, enforceRomance, matchOption, touchesLine, vetoPair } from './world';

const JID = 'g@g.us';

function town(): LifeState {
	const s = newState();
	s.players = [
		{ id: 'p1', number: '1', name: 'Sam', romance: 'any', answers: [] },
		{ id: 'p2', number: '2', name: 'Priya', romance: 'any', answers: [] },
		{ id: 'p3', number: '3', name: 'Tom', romance: 'none', answers: [] },
	];
	expect(applyCast(s, castJson(['p1', 'p2', 'p3']))).toEqual([]);
	return s;
}

function castJson(ids: string[]) {
	return {
		town: 'Nether Wallop End', intro: 'A town with one roundabout and several opinions about it.',
		people: ids.map((id) => ({ id, name: `Char ${id}`, age: 30, job: 'baker', money: 5, mood: 5 })),
		npcs: [{ id: 'n1', name: 'Maureen', age: 61, job: 'postmistress' }],
		ties: ids.map((id, i) => ({ a: id, b: i ? ids[i - 1] : 'n1', kind: 'friend', warmth: 1 })),
	};
}

describe('the rules of the town', () => {
	it('refuses a romance a player opted out of, and one with family', () => {
		const s = town();
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p3', kind: 'partner' }] })[0]).toMatch(/opted out/);
		s.ties = [{ a: 'p1', b: 'p2', kind: 'sibling', warmth: 1 }];
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'partner' }] })[0]).toMatch(/family/);
	});

	it('keeps "npc" romances away from other players', () => {
		const s = town();
		s.players[0].romance = 'npc';
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'partner' }] })[0]).toMatch(/made-up/);
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'n1', kind: 'partner' }] })).toEqual([]);
	});

	it('allows one partner at a time', () => {
		const s = town();
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'spouse' }] })).toEqual([]);
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'n1', kind: 'partner' }] })[0]).toMatch(/already with/);
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'ex' }, { a: 'p1', b: 'n1', kind: 'partner' }] })).toEqual([]);
	});

	it('gives a baby only to a couple, and never a romance to a child', () => {
		const s = town();
		const baby = { arrivals: [{ name: 'Baby Sue', age: 0, parents: ['p1', 'p2'] }] };
		expect(applyChanges(structuredClone(s), baby)[0]).toMatch(/not a couple/);
		applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'spouse' }] });
		expect(applyChanges(s, baby)).toEqual([]);
		const child = s.people.find((p) => p.name === 'Baby Sue')!;
		expect(child.age).toBe(0);
		expect(applyChanges(s, { ties: [{ a: 'n1', b: child.id, kind: 'partner' }] })[0]).toMatch(/adults/);
	});

	it('a veto undoes the tie and holds for good, family included', () => {
		const s = town();
		applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'spouse' }] });
		vetoPair(s, 'p2', 'p1');
		expect(s.ties.find((t) => [t.a, t.b].sort().join() === 'p1,p2')?.kind).toBe('friend');
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'partner' }] })).toHaveLength(1);
		expect(applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'sibling' }] })).toHaveLength(1);
	});

	it('opting out of romance ends the one you are in', () => {
		const s = town();
		applyChanges(s, { ties: [{ a: 'p1', b: 'p2', kind: 'partner' }] });
		s.players[0].romance = 'none';
		enforceRomance(s);
		expect(s.ties.some((t) => t.kind === 'partner')).toBe(false);
	});

	it('limits how far one day can move anyone', () => {
		const s = town();
		applyChanges(s, { people: [{ id: 'p1', money: 99, mood: -99, tend: { chaos: 9 } }] });
		expect(s.people[0]).toMatchObject({ money: 8, mood: 2 });
		expect(s.people[0].tend.chaos).toBe(1);
	});
});

describe('the picture', () => {
	const at = { n: 3, when: 'morning' as const, title: 'The <Hedge> & Co', text: 'Maureen parks the van by the church in the rain. A dog has the loaves.', spot: ['p1'] };

	it('works the scene out from the words when the model says nothing useful', () => {
		const pic = makePicture(town(), at, { place: 'the moon', there: ['p99', 7], props: 'lots', weather: null });
		expect(pic).toMatchObject({ place: 'church', weather: 'rain', there: ['p1', 'n1'], spot: ['p1'], props: ['van', 'dog', 'bread'] });
	});
	it('takes the model\'s word from the fixed lists, and always shows whose move it is', () => {
		const pic = makePicture(town(), at, { place: 'pub', there: ['p2', 'nobody'], props: ['cake', 'rocket'], weather: 'snow' });
		expect(pic).toMatchObject({ place: 'pub', weather: 'snow', there: ['p1', 'p2'], props: ['cake'] });
	});
	it('never carries a secret, and escapes what it prints', () => {
		const s = town();
		s.people[0].secret = 'BURIED IT';
		s.people[0].name = '<script>';
		const svg = drawScene(townOf(s), makePicture(s, at)) + drawMap(townOf(s));
		expect(JSON.stringify(townOf(s))).not.toContain('BURIED IT');
		expect(svg).not.toMatch(/BURIED IT|<script|<Hedge/);
		expect(svg).not.toMatch(/NaN|undefined/);
	});
	it('draws a full town, and leaves out anyone who has gone', () => {
		const s = town();
		for (let i = 2; i <= 23; i++) s.people.push({ ...s.people[3], id: `n${i}`, name: `Extra ${i}`, home: `${i} High Street`, age: i * 3 });
		const pic = makePicture(s, { ...at, text: s.people.map((p) => p.name).join(' ') });
		s.people[0].active = false;
		const svg = drawScene(townOf(s), pic);
		expect(svg).not.toMatch(/NaN|undefined/);
		expect(townOf(s).people.some((p) => p.id === 'p1')).toBe(false);
	});
	it('becomes a real PNG', async () => {
		const png = await townPng(drawMap(townOf(town())));
		expect(png.subarray(1, 4).toString()).toBe('PNG');
		expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 900]);
	});
	it('reads how someone wants to be painted', () => {
		expect(readLook('red coat, curly ginger hair, glasses and a top hat')).toEqual({ coat: 'red', hair: 'curly', hairColour: 'ginger', glasses: true, hat: 'top' });
		expect(readLook('no glasses, no hat', { glasses: true, hat: 'cap', beard: true })).toEqual({ glasses: false, hat: 'none', beard: true });
		expect(readLook('blue')).toEqual({ coat: 'blue' });
		expect(readLook('something nice')).toBeNull();
	});
});

describe('reading what players type', () => {
	it('knows a command from an answer', () => {
		expect(parseLifeCommand("I'm in")).toEqual({ cmd: 'in' });
		expect(parseLifeCommand("I'm in the pub")).toBeNull();
		expect(parseLifeCommand('!me')).toEqual({ cmd: 'me' });
		expect(parseLifeCommand('!me and Dave go halves')).toEqual({ cmd: 'say', text: 'me and Dave go halves' });
		expect(parseLifeCommand('see you at 7')).toBeNull();
	});
	it('matches an option by letter, number or words', () => {
		const o = ['Sell the hall', 'Burn it down'];
		expect([matchOption('b', o), matchOption('1', o), matchOption('burn', o), matchOption('neither', o)]).toEqual(['Burn it down', 'Sell the hall', 'Burn it down', null]);
	});
	it('turns Markdown bold into WhatsApp bold', () => {
		expect(cleanProse('**Sam** left.', 50)).toBe('*Sam* left.');
	});
	it('matches ruled-out subjects on whole words', () => {
		expect(touchesLine('A next door neighbour', ['ex'])).toBeNull();
		expect(touchesLine('Spiders, everywhere.', ['spiders'])).toBe('spiders');
	});
});

describe('reading a poll vote', () => {
	it('decrypts a vote whichever JID form was used, and nothing with the wrong secret', () => {
		const secret = randomBytes(32);
		const [pollId, creator, voter] = ['POLL1', '111@lid', '222@lid'];
		const sign = Buffer.concat([Buffer.from(pollId), Buffer.from(creator), Buffer.from(voter), Buffer.from('Poll Vote'), Buffer.from([1])]);
		const key = hmacSign(sign, hmacSign(secret, new Uint8Array(32) as Buffer, 'sha256'), 'sha256');
		const iv = randomBytes(12);
		const plain = proto.Message.PollVoteMessage.encode({ selectedOptions: [createHash('sha256').update('Yes').digest()] }).finish();
		const vote = { encPayload: aesEncryptGCM(Buffer.from(plain), key, iv, Buffer.from(`${pollId}\u0000${voter}`)), encIv: iv };
		const ctx = { pollId, options: ['Yes', 'No'], creators: ['999@s.whatsapp.net', '111:7@lid'], voters: ['888@s.whatsapp.net', '222:3@lid'] };
		expect(readPollVote(vote, { ...ctx, secret: secret.toString('base64') })).toEqual(['Yes']);
		expect(readPollVote(vote, { ...ctx, secret: randomBytes(32).toString('base64') })).toBeNull();
	});
});

// ── a whole game, with a scripted storyteller ───────────────────────────────

function game(over: (b: Brief) => string | undefined = () => undefined) {
	let state = newState();
	const sent: { id: string; text: string; options?: string[] }[] = [];
	const net = { up: true };
	const complete = vi.fn(async (b: Brief): Promise<string> => {
		const special = over(b);
		if (special !== undefined) return special;
		if (b.system.includes('You check one draft')) return '{"checked": "all", "fails": false, "problem": ""}';
		if (b.system.includes('you cast the town')) return JSON.stringify(castJson(state.players.filter((p) => !p.left).map((p) => p.id)));
		if (b.system.includes('Write the opening')) {
			const vote = b.system.includes('put to the whole town');
			return JSON.stringify({
				title: 'The Hedge', scene: 'The hedge outside the post office has been cut into a shape. '.repeat(3),
				dilemmas: vote ? [{ text: 'Keep the hedge?', options: ['Keep it', 'Burn it'] }] : state.players.map((p) => ({ for: p.id, text: `What do you do, ${p.name}?` })),
			});
		}
		if (b.system.includes('The season is over')) return JSON.stringify({ lives: state.players.map((p) => ({ id: p.id, text: 'Lived long and complained.' })), closing: 'The hedge grew back.' });
		return JSON.stringify({ outcome: 'It went about as well as anyone could have expected, given the hedge. '.repeat(2), cliffhanger: 'Then the phone rang.', changes: {}, chronicle: ['The hedge was discussed.'], threads: ['Who cut it?'] });
	});
	const io = {
		send: vi.fn(async (_: string, text: string) => (net.up ? (sent.push({ id: `m${sent.length}`, text }), { sent: true, messageId: `m${sent.length - 1}` }) : { sent: false })),
		poll: vi.fn(async (_: string, p: { question: string; options: string[] }) => (sent.push({ id: `m${sent.length}`, text: p.question, options: p.options }), { sent: true, messageId: `m${sent.length - 1}`, pollSecret: 's' })),
		react: vi.fn(async () => ({ sent: true })),
	};
	const engine = new LifeEngine({
		io, complete, gapMs: 0,
		store: { loadState: async () => structuredClone(state), saveState: async (_, s) => void (state = structuredClone(s)), clearCommand: async () => {} },
	});
	const set: LifeSettings = { jid: JID, enabled: true, paused: false, openHour: 9, settleHour: 19, command: null };
	const say = (n: number, text: string, at: string, more: Partial<LifeInbound> = {}) =>
		engine.handle(set, { number: String(n), name: `Friend${n}`, owner: n === 1, text, toGame: false, target: { id: 'x' }, ...more }, new Date(at));
	const tick = (at: string) => engine.tick(set, new Date(at));
	return { engine, set, say, tick, sent, io, net, complete, get state() { return state; }, set state(s) { state = s; } };
}

async function cast(g: ReturnType<typeof game>) {
	await g.tick('2027-01-04T10:00:00Z');
	await g.say(1, "I'm in", '2027-01-04T10:01:00Z');
	await g.say(2, "I'm in", '2027-01-04T10:02:00Z');
	await g.say(1, '!go', '2027-01-04T10:03:00Z');
	while (g.state.casting && g.state.casting.index < g.state.casting.questions.length) {
		const q = g.state.casting.questions[g.state.casting.index];
		for (const n of [1, 2]) await g.say(n, q.options.length ? 'a' : 'I would keep it', '2027-01-04T10:05:00Z', { toGame: true, quotedId: q.waId });
	}
	await g.tick('2027-01-04T10:10:00Z');
	expect(g.state.phase).toBe('cast');
}

const dayAt = (n: number, hour: number) => new Date(Date.UTC(2027, 0, 4 + n, hour)).toISOString();

describe('playing it', () => {
	it('runs a season from the invitation to the endings', async () => {
		const g = game();
		await cast(g);
		expect(g.state.players.every((p) => p.romance === 'any' && !p.answers.length)).toBe(true);
		await g.tick('2027-01-04T15:00:00Z');
		expect(g.state.day).toBeNull(); // not until tomorrow
		for (let n = 1; n <= SEASON_DAYS; n++) {
			await g.tick(dayAt(n, 7));
			await g.tick(dayAt(n, 10));
			expect(g.state.day).toMatchObject({ n, status: 'open' });
			await g.say(1, '! I trim it back', dayAt(n, 12));
			await g.tick(dayAt(n, 20));
			await g.tick(dayAt(n, 21));
			expect(g.state.day).toMatchObject({ n, status: 'done' });
		}
		expect(g.state.phase).toBe('finished');
		expect(g.state.people.find((p) => p.id === 'p1')!.age).toBe(36);
		expect(g.sent.some((m) => m.text.includes('Lived long and complained'))).toBe(true);
		expect(g.sent.filter((m) => m.text.startsWith('*Day 1:'))).toHaveLength(1);
	});

	it('does not read ordinary chat', async () => {
		const g = game();
		await cast(g);
		await g.tick(dayAt(1, 10));
		await g.say(2, 'Anyone up for the pub? My boss is a nightmare', dayAt(1, 11));
		expect(JSON.stringify(g.state)).not.toContain('nightmare');
		expect(g.io.react).not.toHaveBeenCalledWith(JID, { id: 'x' }, '👀');
	});

	it('keeps an unsent episode and sends the same words later', async () => {
		const g = game();
		await cast(g);
		g.net.up = false;
		await g.tick(dayAt(1, 10));
		const calls = g.complete.mock.calls.length;
		const before = g.sent.length;
		g.net.up = true;
		await g.tick(dayAt(1, 11));
		expect(g.complete.mock.calls.length).toBe(calls);
		expect(g.sent.slice(before)[0].text).toContain('*Day 1: The Hedge*');
		expect(g.state.day!.dilemmas[0].waId).toBeTruthy();
	});

	it('never sends a draft that breaks a rule, however often the writer insists', async () => {
		const g = game((b) => (b.system.includes('Write how day') ? JSON.stringify({ outcome: 'They wed. '.repeat(20), chronicle: ['Wed.'], changes: { ties: [{ a: 'p1', b: 'p2', kind: 'spouse' }] } }) : undefined));
		await cast(g);
		await g.say(2, '!romance none', dayAt(0, 16));
		await g.tick(dayAt(1, 10));
		await g.say(1, '! propose', dayAt(1, 12));
		for (const m of [0, 25, 50]) await g.tick(new Date(Date.UTC(2027, 0, 5, 19, m)).toISOString());
		expect(g.sent.some((m) => m.text.includes('They wed'))).toBe(false);
		expect(g.state.ties.some((t) => t.kind === 'spouse')).toBe(false);
		expect(g.state.day).toMatchObject({ status: 'done' });
		expect(g.sent.at(-1)!.text).toContain('went to bed early');
	});

	it('holds a draft the reviewer refuses, and one nobody could review', async () => {
		for (const verdict of ['{"fails": true, "problem": "It hints at a crush."}', 'OK', '']) {
			const g = game((b) => (b.system.includes('You check one draft') && g.state.phase === 'cast' ? verdict : undefined));
			await cast(g);
			const before = g.sent.length;
			await g.tick(dayAt(1, 10));
			expect(g.sent.length).toBe(before);
			expect(g.state.retryAt).toBeTruthy();
		}
	});

	it('goes to sleep after three silent days and wakes on a reply', async () => {
		const g = game();
		await cast(g);
		for (let n = 1; n <= 3; n++) { await g.tick(dayAt(n, 10)); await g.tick(dayAt(n, 20)); }
		expect(g.state.asleep).toBe(true);
		await g.tick(dayAt(4, 10));
		expect(g.state.day!.n).toBe(3);
		await g.say(2, 'go on then', dayAt(4, 11), { toGame: true });
		await g.tick(dayAt(4, 12));
		expect(g.state.day!.n).toBe(4);
	});

	it('counts a poll vote', async () => {
		const g = game();
		await cast(g);
		for (let n = 1; n <= 2; n++) { await g.tick(dayAt(n, 10)); await g.say(1, '! yes', dayAt(n, 12)); await g.tick(dayAt(n, 20)); }
		await g.tick(dayAt(3, 10));
		const poll = g.sent.at(-1)!;
		expect(poll.options).toEqual(['Keep it', 'Burn it']);
		await g.engine.vote(g.set, { number: '2', pollId: poll.id, read: () => ['Burn it'] }, new Date(dayAt(3, 11)));
		expect(g.state.day!.dilemmas[0].answers).toEqual({ p2: 'Burn it' });
	});

	it('deletes what someone said when they leave, and stops below two players', async () => {
		const g = game();
		await cast(g);
		await g.tick(dayAt(1, 10));
		await g.say(1, '! something private', dayAt(1, 11));
		await g.say(1, '!out', dayAt(1, 12));
		expect(JSON.stringify(g.state)).not.toContain('something private');
		expect(g.state.phase).toBe('finished');
	});
});

describe('the game boundary', () => {
	it('imports nothing of jkai: only its own table', () => {
		const dir = join(process.cwd(), 'src/lib/integrations/whatsapp/life');
		const allowed = new Set(['$lib/db', '$lib/db/schema', 'drizzle-orm']);
		for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) {
			const out = [...readFileSync(join(dir, f), 'utf8').matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
			expect(out.filter((i) => !i.startsWith('./') && !allowed.has(i)), f).toEqual([]);
		}
	});
});
