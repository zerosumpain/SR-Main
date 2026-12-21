/**
 * Other Lives, running: what happens when a player writes, and what happens
 * when the clock moves. The rules are in ./world, the words in ./prompts.
 *
 * It reads only what is said TO the game (a swipe-reply to one of its messages,
 * an @mention, a line starting with "!", a vote on its poll). Everything else
 * in the group is dropped unread and unstored, and while the game is on jkai's
 * ordinary group engine does not run there at all.
 *
 * Every message is saved to the outbox before it is sent, so a dropped
 * connection delays an episode; it never loses or rewrites one.
 */
import { london } from './clock';
import { HELP, parseLifeCommand, type LifeCommand } from './commands';
import { drawMap, drawScene } from './draw';
import { makePicture, readLook, townOf } from './picture';
import { castBrief, eveningBrief, finaleBrief, morningBrief, reviewBrief, type Brief } from './prompts';
import { castingQuestions, ROMANCE_OPTIONS } from './questions';
import {
	MAX_PLAYERS, MIN_PLAYERS, newState, SEASON_DAYS, YEAR_DAYS,
	type CastingQuestion, type Day, type LifeSettings, type LifeState, type Outgoing, type OutRef, type Player,
} from './types';
import {
	activePlayers, ageAll, applyCast, applyChanges, clean, cleanProse, enforceRomance, isVoteDay, lifeCard, matchOption, nameOf, personOf, pickTargets, touchesLine, vetoPair, whoIsWho,
} from './world';

export interface LifeIO {
	send(jid: string, text: string): Promise<{ sent: boolean; messageId?: string }>;
	poll?(jid: string, poll: { question: string; options: string[] }): Promise<{ sent: boolean; messageId?: string; pollSecret?: string }>;
	/** Draw an SVG and send it. Throws, or says unsent, when it cannot. */
	picture?(jid: string, svg: string, caption: string): Promise<{ sent: boolean; messageId?: string }>;
	react?(jid: string, target: { id: string; participant?: string }, emoji: string): Promise<unknown>;
	typing?(jid: string): Promise<void>;
	typingDone?(jid: string): Promise<void>;
}

export interface LifeDeps {
	io: LifeIO;
	store: {
		loadState(jid: string): Promise<LifeState>;
		saveState(jid: string, s: LifeState): Promise<void>;
		clearCommand(jid: string): Promise<void>;
	};
	complete(brief: Brief, opts: { maxTokens: number; thinking: 'off' | 'medium' }): Promise<string>;
	/** The pause between messages sent together (tests set 0). */
	gapMs?: number;
}

export interface LifeInbound {
	number: string;
	/** What the group calls them. */
	name: string;
	owner: boolean;
	text: string;
	/** It swipes on a message of ours, or @mentions us. */
	toGame: boolean;
	quotedId?: string;
	target: { id: string; participant?: string } | null;
}

/** Hours a casting question waits for everyone before the next one goes out. */
const QUESTION_HOURS = 10;
/** Quiet days in a row before the town sleeps until someone writes. */
const SLEEP_AFTER = 3;
/** Written attempts at an episode before the day is let go. */
const DRAFTS = 3;
const RETRY_MS = 20 * 60_000;
const MAX_MEDDLING = 10;

const LOBBY = [
	'*Other Lives*',
	'A small town, a daily episode, and every one of you living in it. You each get a character who is a bit too much like you. The game asks what you do; the town deals with it.',
	'One episode each morning, how it turned out each evening, for about six weeks.',
	'Say *I\'m in* to join (18 and over). When everyone is in, someone say *!go*.',
	'_The game only reads replies to its own messages and lines that start with "!". What you tell it goes to an AI model to write the story._',
].join('\n\n');

class DraftRefused extends Error {}

function parseJson(raw: string): Record<string, unknown> | null {
	const [a, b] = [raw.indexOf('{'), raw.lastIndexOf('}')];
	if (a < 0 || b <= a) return null;
	try {
		const v = JSON.parse(raw.slice(a, b + 1));
		return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
	} catch {
		return null;
	}
}

const strings = (v: unknown, n: number, max: number): string[] => (Array.isArray(v) ? v.map((x) => clean(x, max)).filter(Boolean).slice(0, n) : []);

export class LifeEngine {
	private chain = new Map<string, Promise<unknown>>();

	constructor(private deps: LifeDeps) {}

	/** One thing at a time per group, in order: the state is one document. */
	private locked<T>(jid: string, work: () => Promise<T>): Promise<T> {
		const next = (this.chain.get(jid) ?? Promise.resolve()).catch(() => {}).then(work);
		this.chain.set(jid, next);
		void next.catch(() => {}).finally(() => {
			if (this.chain.get(jid) === next) this.chain.delete(jid);
		});
		return next;
	}

	// ── someone writes ──────────────────────────────────────────────────────

	handle(set: LifeSettings, msg: LifeInbound, now = new Date()): Promise<void> {
		const cmd = parseLifeCommand(msg.text);
		if (!cmd && !msg.toGame) return Promise.resolve();
		return this.locked(set.jid, async () => {
			const s = await this.deps.store.loadState(set.jid);
			const me = s.players.find((p) => p.number === msg.number && !p.left);
			if (cmd && cmd.cmd !== 'say') await this.command(set, s, me, cmd, msg, now);
			else if (me && !set.paused) await this.answer(set, s, me, cmd?.cmd === 'say' ? cmd.text : msg.text, msg, now);
		});
	}

	vote(set: LifeSettings, v: { number: string; pollId: string; read: (secret: string, options: readonly string[]) => string[] | null }, now = new Date()): Promise<void> {
		return this.locked(set.jid, async () => {
			const s = await this.deps.store.loadState(set.jid);
			const me = s.players.find((p) => p.number === v.number && !p.left);
			if (!me || set.paused) return;
			const poll = [...(s.day?.status === 'open' ? s.day.dilemmas : []), ...(s.casting?.questions ?? [])].find((x) => x.waId === v.pollId);
			if (!poll?.secret) return;
			const chosen = v.read(poll.secret, poll.options);
			if (!chosen) return console.warn('[wa-life] a poll vote could not be read');
			if (chosen[0]) poll.answers[me.id] = chosen[0];
			else delete poll.answers[me.id];
			s.silentDays = 0;
			await this.afterCastingAnswer(s, now);
			await this.flush(set.jid, s);
		});
	}

	private async command(set: LifeSettings, s: LifeState, me: Player | undefined, c: Exclude<LifeCommand, { cmd: 'say' }>, msg: LifeInbound, now: Date): Promise<void> {
		const say = (text: string) => void s.outbox.push({ text });
		switch (c.cmd) {
			case 'in': {
				if (me) break;
				if (s.phase !== 'lobby' && s.phase !== 'casting') {
					// "I'm in" is ordinary English; only "!in" is certainly meant for the game.
					if (msg.text.trim().startsWith('!')) say('The town is full until next season. You can still heckle.');
					break;
				}
				if (activePlayers(s).length >= MAX_PLAYERS) { say(`That is all ${MAX_PLAYERS} houses taken.`); break; }
				const back = s.players.find((p) => p.number === msg.number);
				const base = clean(msg.name, 24) || 'Friend';
				const taken = new Set(activePlayers(s).map((p) => p.name));
				let name = base;
				for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
				if (back) Object.assign(back, { left: false, name, answers: [], romance: 'none' });
				else s.players.push({ id: `p${s.players.length + 1}`, number: msg.number, name, romance: 'none', answers: [] });
				const n = activePlayers(s).length;
				say(s.phase === 'casting' ? `${name} is in, fashionably late.` : `${name} is in. That makes ${n}.${n >= MIN_PLAYERS ? ' Say *!go* when everyone is here.' : ''}`);
				break;
			}
			case 'go':
				if (s.phase !== 'lobby' || !(me || msg.owner)) break;
				if (activePlayers(s).length < MIN_PLAYERS) { say(`It takes at least ${MIN_PLAYERS} to make a town.`); break; }
				s.phase = 'casting';
				s.casting = { questions: castingQuestions(s.season, activePlayers(s).map((p) => p.name)), index: 0, askedAt: now.toISOString() };
				say(`Right. ${s.casting.questions.length} questions, one at a time. Swipe to reply in your own words; the odder and more honest, the better your character.`);
				this.ask(s, now);
				break;
			case 'who': say(s.people.length ? whoIsWho(s) : `In so far: ${activePlayers(s).map((p) => p.name).join(', ') || 'nobody yet'}.`); break;
			case 'me': if (me) say(lifeCard(s, me.id)); break;
			case 'map': if (s.people.length) s.outbox.push({ text: `*${s.town}*: who is what to whom`, picture: 'map' }); break;
			case 'look': {
				if (!me) break;
				const look = readLook(c.text, s.looks?.[me.id]);
				if (!look) { say('Say how to paint you: *!look red coat, curly ginger hair, glasses, top hat*. Hair can be short, long, curly, bun, spiky or bald; hats are cap, beanie, top hat, sun, chef or crown.'); break; }
				s.looks = { ...s.looks, [me.id]: look };
				if (msg.target && this.deps.io.react) await this.deps.io.react(set.jid, msg.target, '🎨').catch(() => {});
				break;
			}
			case 'help': say(HELP); break;
			case 'romance': {
				if (!me) break;
				if (!c.value) { say('Say *!romance any*, *!romance npc* (made-up people only) or *!romance none*.'); break; }
				me.romance = c.value;
				enforceRomance(s);
				say(`Noted for ${me.name}: ${c.value === 'any' ? 'love may strike from anywhere' : c.value === 'npc' ? 'made-up suitors only' : 'no romance'}.`);
				break;
			}
			case 'veto': {
				if (!me) break;
				const want = c.name.toLowerCase();
				const other = want ? activePlayers(s).find((p) => p.id !== me.id && (p.name.toLowerCase().startsWith(want) || nameOf(s, p.id).toLowerCase().startsWith(want))) : undefined;
				if (!other) { say('Who with? Say *!veto* and their name.'); break; }
				vetoPair(s, me.id, other.id);
				say(`Done. ${nameOf(s, me.id)} and ${nameOf(s, other.id)} are never family and never a couple.`);
				break;
			}
			case 'not':
				if (!me || !c.topic) break;
				if (!s.lines.includes(c.topic.toLowerCase())) s.lines = [...s.lines, c.topic.toLowerCase()].slice(-30);
				if (msg.target && this.deps.io.react) await this.deps.io.react(set.jid, msg.target, '👍').catch(() => {});
				break;
			case 'out': {
				if (!me) break;
				me.left = true;
				me.answers = [];
				const person = personOf(s, me.id);
				if (person) person.active = false;
				for (const d of s.day?.dilemmas ?? []) delete d.answers[me.id];
				for (const q of s.casting?.questions ?? []) delete q.answers[me.id];
				if (s.day) s.day.meddling = s.day.meddling.filter((m) => m.by !== me.id);
				say(`${nameOf(s, me.id)} has packed a bag and moved to Spain. Their answers are deleted.`);
				if (s.phase !== 'lobby' && activePlayers(s).length < MIN_PLAYERS) {
					s.phase = 'finished';
					say('There are not enough of you left to run a town. Say *!again* to start a new one.');
				}
				break;
			}
			case 'again':
				if (s.phase !== 'finished') break;
				Object.assign(s, newState(s.season + 1, s.lines), { invited: true });
				say(LOBBY);
				break;
			case 'next':
				if (msg.owner && !set.paused) await this.step(set, s, now);
				break;
		}
		await this.afterCastingAnswer(s, now);
		await this.flush(set.jid, s);
	}

	private async answer(set: LifeSettings, s: LifeState, me: Player, raw: string, msg: LifeInbound, now: Date): Promise<void> {
		const text = clean(raw, 500);
		if (!text) return;
		let mark = '';
		if (s.phase === 'casting' && s.casting) {
			const quoted = s.casting.questions.find((q) => q.waId && q.waId === msg.quotedId);
			const q = quoted ?? s.casting.questions[s.casting.index];
			const value = q.options.length ? matchOption(text, q.options) : text;
			if (value) { q.answers[me.id] = value; mark = '📝'; }
		} else if (s.phase === 'running' && s.day?.status === 'open') {
			const day = s.day;
			const quoted = day.dilemmas.find((d) => d.waId && d.waId === msg.quotedId);
			const mine = quoted ?? day.dilemmas.find((d) => d.for.includes(me.id) && !d.answers[me.id]) ?? day.dilemmas.find((d) => d.kind === 'personal' && d.for.includes(me.id));
			const choice = mine?.for.includes(me.id) ? (mine.kind === 'vote' ? matchOption(text, mine.options) : text) : null;
			if (mine && choice) { mine.answers[me.id] = choice; mark = '📝'; }
			else if (day.meddling.length < MAX_MEDDLING) { day.meddling.push({ by: me.id, text }); mark = '👀'; }
			s.silentDays = 0;
		}
		if (s.asleep) { s.asleep = false; s.silentDays = 0; mark ||= '☕'; }
		if (mark && msg.target && this.deps.io.react) await this.deps.io.react(set.jid, msg.target, mark).catch(() => {});
		await this.afterCastingAnswer(s, now);
		await this.flush(set.jid, s);
	}

	// ── casting ─────────────────────────────────────────────────────────────

	private ask(s: LifeState, now: Date): void {
		const c = s.casting!;
		const q = c.questions[c.index];
		c.askedAt = now.toISOString();
		const text = `${c.index + 1}/${c.questions.length}  ${q.text}`;
		s.outbox.push({ text, ...(q.options.length >= 2 ? { options: q.options } : {}), ref: { on: 'question', index: c.index } });
	}

	/** Everyone has answered this one: on to the next. The last leads to the cast, on the clock's next pass. */
	private async afterCastingAnswer(s: LifeState, now: Date): Promise<void> {
		if (s.phase !== 'casting' || !s.casting) return;
		const q: CastingQuestion | undefined = s.casting.questions[s.casting.index];
		if (q && activePlayers(s).every((p) => q.answers[p.id])) this.nextQuestion(s, now);
	}

	private nextQuestion(s: LifeState, now: Date): void {
		const c = s.casting!;
		if (c.index >= c.questions.length) return;
		c.index += 1;
		if (c.index < c.questions.length) this.ask(s, now);
		else s.outbox.push({ text: 'That is everything. The town is being built. Give it a few minutes.' });
	}

	private async cast(s: LifeState, now: Date): Promise<LifeState> {
		const base = structuredClone(s);
		for (const p of activePlayers(base)) {
			p.answers = [];
			for (const q of base.casting!.questions) {
				const a = q.answers[p.id];
				if (!a) continue;
				if (q.kind === 'romance') p.romance = (['any', 'npc', 'none'] as const)[ROMANCE_OPTIONS.indexOf(a as (typeof ROMANCE_OPTIONS)[number])] ?? 'none';
				else p.answers.push({ q: q.text, a });
			}
		}
		for (const q of base.casting!.questions.filter((x) => x.kind === 'peer')) {
			for (const p of activePlayers(base)) {
				const votes = Object.values(q.answers).filter((v) => v === p.name).length;
				if (votes) p.answers.push({ q: `The group was asked "${q.text}"`, a: `${votes} of them said ${p.name}` });
			}
		}
		const { value } = await this.draft(base, castBrief(base), 5000, (raw) => {
			const next = structuredClone(base);
			const problems = applyCast(next, raw);
			const intro = cleanProse(raw.intro, 600);
			if (!intro) problems.push('"intro" is missing');
			return { problems, prose: `${intro}\n${whoIsWho(next)}`, value: { next, intro }, judge: next };
		});
		const { next, intro } = value;
		next.phase = 'cast';
		next.casting = null;
		next.castDate = london(now).date;
		// The answers have done their work; the characters are what is kept.
		for (const p of next.players) p.answers = [];
		next.outbox.push({ text: `*Welcome to ${next.town}*\n\n${intro}`, picture: 'map' }, { text: whoIsWho(next) }, {
			text: 'Not happy with who you are to someone? *!veto* and their name undoes any family or romance between you. *!me* shows your own character, and *!look red coat, glasses* changes how you are painted. The first episode is tomorrow morning.',
		});
		return next;
	}

	// ── the clock ───────────────────────────────────────────────────────────

	/** One pass over a game: send what is waiting, then whatever the hour calls for. */
	tick(set: LifeSettings, now = new Date()): Promise<void> {
		return this.locked(set.jid, async () => {
			let s = await this.deps.store.loadState(set.jid);
			if (set.command) {
				await this.deps.store.clearCommand(set.jid);
				if (set.command === 'reset') {
					s = newState(1);
					await this.deps.store.saveState(set.jid, s);
				}
			}
			if (set.paused) return;
			if (!(await this.flush(set.jid, s))) return;
			if (set.command === 'next') {
				await this.step(set, s, now);
				return;
			}
			const { date, hour } = london(now);
			const awake = hour >= set.openHour && hour < 22;
			if (!awake || (s.retryAt && now < new Date(s.retryAt))) return;

			if (s.phase === 'lobby' && !s.invited) {
				// The first pass of a season puts the invitation up, once.
				s.invited = true;
				s.outbox.push({ text: LOBBY });
				await this.flush(set.jid, s);
			} else if (s.phase === 'casting' && s.casting) {
				if (s.casting.index >= s.casting.questions.length) await this.attempt(set.jid, s, now, () => this.cast(s, now));
				else if (now.getTime() - new Date(s.casting.askedAt).getTime() > QUESTION_HOURS * 3_600_000) {
					this.nextQuestion(s, now);
					await this.flush(set.jid, s);
				}
			} else if (s.phase === 'cast' || s.phase === 'running') {
				if (s.day?.status === 'open' && (s.day.date !== date || hour >= set.settleHour)) await this.settle(set.jid, s, now);
				else if (s.day?.status !== 'open' && !s.asleep && hour < set.settleHour - 1 && s.day?.date !== date && s.castDate !== date) await this.open(set.jid, s, now);
			}
		});
	}

	/** Move the game on by one beat now, whatever the hour ("!next", or the panel). */
	private async step(set: LifeSettings, s: LifeState, now: Date): Promise<void> {
		s.asleep = false;
		if (s.phase === 'casting' && s.casting) {
			if (s.casting.index >= s.casting.questions.length) await this.attempt(set.jid, s, now, () => this.cast(s, now));
			else { this.nextQuestion(s, now); await this.flush(set.jid, s); }
		} else if (s.phase === 'cast' || s.phase === 'running') {
			if (s.day?.status === 'open') await this.settle(set.jid, s, now);
			else await this.open(set.jid, s, now);
		}
	}

	/**
	 * Run one piece of writing. On success the state it returns replaces this one
	 * and is sent; on failure nothing in the story changes and it is tried again
	 * in twenty minutes. `giveUp` is what happens after three failures.
	 */
	private async attempt(jid: string, s: LifeState, now: Date, work: () => Promise<LifeState>, giveUp?: () => LifeState): Promise<void> {
		await this.deps.io.typing?.(jid).catch(() => {});
		let next: LifeState;
		try {
			next = await work();
			next.fails = 0;
			next.retryAt = null;
		} catch (err) {
			console.warn(`[wa-life] ${err instanceof DraftRefused ? 'drafts refused' : 'writing failed'}:`, err instanceof Error ? err.message : err);
			next = s;
			next.fails += 1;
			next.retryAt = new Date(now.getTime() + RETRY_MS).toISOString();
			if (next.fails >= 3 && giveUp) {
				next = giveUp();
				next.fails = 0;
				next.retryAt = null;
			}
		}
		await this.deps.io.typingDone?.(jid).catch(() => {});
		// `s` is what the caller holds, so it has to become the new state.
		if (next !== s) Object.assign(s, next);
		await this.flush(jid, s);
	}

	private open(jid: string, s: LifeState, now: Date): Promise<void> {
		const n = (s.day?.n ?? 0) + 1;
		return this.attempt(jid, s, now, async () => {
			const base = structuredClone(s);
			const vote = isVoteDay(n);
			const targets = vote ? activePlayers(base).map((p) => p.id) : pickTargets(base, n);
			const { value: { day, raw } } = await this.draft(base, morningBrief(base, n, targets, vote), 1500, (raw) => {
				const problems: string[] = [];
				const scene = cleanProse(raw.scene, 1400);
				if (scene.length < 80) problems.push('"scene" is missing or too short');
				const got = (Array.isArray(raw.dilemmas) ? raw.dilemmas : []).filter((d): d is Record<string, unknown> => !!d && typeof d === 'object');
				const made: Day = { n, date: london(now).date, title: clean(raw.title, 60) || `Day ${n}`, scene, dilemmas: [], meddling: [], status: 'open' };
				if (vote) {
					const text = clean(got[0]?.text, 250);
					// Now and then an option comes back as {text, cost}.
					const given = Array.isArray(got[0]?.options) ? got[0].options.map((o: unknown) => (o && typeof o === 'object' ? ((o as Record<string, unknown>).text ?? (o as Record<string, unknown>).option) : o)) : [];
					const options = [...new Set(strings(given, 4, 90))];
					if (!text || options.length < 2) problems.push('the vote needs a question and at least two different options');
					made.dilemmas.push({ id: 'd1', kind: 'vote', for: targets, text, options, answers: {} });
				} else {
					targets.forEach((id, i) => {
						// "for" is asked for as an id; a name, or either in a list, is as clear.
						const forThem = (d: Record<string, unknown>) => [d.for].flat().some((f) => f === id || f === nameOf(base, id));
						const text = cleanProse(got.find(forThem)?.text, 450);
						if (!text) problems.push(`there is no dilemma for ${nameOf(base, id)} ("for": "${id}")`);
						made.dilemmas.push({ id: `d${i + 1}`, kind: 'personal', for: [id], text, options: [], answers: {} });
					});
				}
				return { problems, prose: [made.title, scene, ...made.dilemmas.flatMap((d) => [d.text, ...d.options])].join('\n'), value: { day: made, raw: raw.picture }, judge: base };
			});
			base.phase = 'running';
			base.day = day;
			const picture = makePicture(base, { n, when: 'morning', title: day.title, text: day.scene, spot: vote ? [] : targets }, raw);
			base.album = [...(base.album ?? []), picture];
			base.outbox.push({ text: `*Day ${n}: ${day.title}*`, picture }, { text: day.scene });
			for (const d of day.dilemmas) {
				if (d.kind === 'vote') base.outbox.push({ text: d.text, options: d.options, ref: { on: 'dilemma', id: d.id } });
				else base.outbox.push({ text: `*${nameOf(base, d.for[0])}*: ${d.text}\n\n_Swipe to reply with what you do. Everyone else, feel free to interfere._`, ref: { on: 'dilemma', id: d.id } });
			}
			return base;
		});
	}

	private settle(jid: string, s: LifeState, now: Date): Promise<void> {
		const day = s.day!;
		const quiet = !day.meddling.length && day.dilemmas.every((d) => !Object.keys(d.answers).length);
		const close = (next: LifeState): LifeState => {
			// What people wrote is dropped with the day; the chronicle is what is kept.
			next.day = { ...day, dilemmas: [], meddling: [], status: 'done' };
			next.silentDays = quiet ? next.silentDays + 1 : 0;
			if (next.silentDays >= SLEEP_AFTER && day.n < SEASON_DAYS) {
				next.asleep = true;
				next.outbox.push({ text: `${next.town} has gone quiet, so it is having a lie-in. Reply to this when you want the next episode.` });
			}
			return next;
		};
		return this.attempt(
			jid, s, now,
			async () => {
				const base = structuredClone(s);
				const { value } = await this.draft(base, eveningBrief(base, day), 3000, (raw) => {
					const next = structuredClone(base);
					const problems = applyChanges(next, (raw.changes && typeof raw.changes === 'object' ? raw.changes : {}) as Record<string, unknown>);
					const outcome = cleanProse(raw.outcome, 2200);
					if (outcome.length < 80) problems.push('"outcome" is missing or too short');
					const cliff = clean(raw.cliffhanger, 300);
					const lines = strings(raw.chronicle, 3, 200);
					if (!lines.length) problems.push('"chronicle" needs at least one line');
					next.chronicle.push(...lines.map((line) => ({ n: day.n, line })));
					next.threads = strings(raw.threads, 8, 200);
					return { problems, prose: `${outcome}\n${cliff}`, value: { next, outcome, cliff, raw: raw.picture }, judge: next };
				});
				const { next, outcome, cliff, raw } = value;
				const picture = makePicture(next, { n: day.n, when: 'evening', title: day.title, text: outcome, spot: [] }, raw);
				next.album = [...(next.album ?? []), picture];
				if (day.n % YEAR_DAYS === 0) ageAll(next);
				const last = day.n >= SEASON_DAYS;
				next.outbox.push({ text: `*Day ${day.n}, that evening*`, picture }, { text: [outcome, cliff && !last ? `_${cliff}_` : ''].filter(Boolean).join('\n\n') });
				close(next);
				return last ? this.finale(next) : next;
			},
			() => {
				const next = structuredClone(s);
				next.chronicle.push({ n: day.n, line: 'Nothing came of the day; everyone slept on it.' });
				next.outbox.push({ text: `*Day ${day.n}, that evening*\n\nThe whole of ${next.town} thought better of it and went to bed early. Tomorrow, then.` });
				if (day.n >= SEASON_DAYS) next.phase = 'finished';
				return close(next);
			},
		);
	}

	private async finale(s: LifeState): Promise<LifeState> {
		const { value } = await this.draft(s, finaleBrief(s), 4000, (raw) => {
			const got = (Array.isArray(raw.lives) ? raw.lives : []).filter((l): l is Record<string, unknown> => !!l && typeof l === 'object');
			const lives = activePlayers(s).map((p) => ({ name: nameOf(s, p.id), text: cleanProse(got.find((l) => l.id === p.id)?.text, 700) }));
			const problems = lives.filter((l) => !l.text).map((l) => `there is no ending for ${l.name}`);
			const closing = clean(raw.closing, 300);
			return { problems, prose: [...lives.map((l) => l.text), closing].join('\n'), value: { lives, closing }, judge: s };
		});
		s.outbox.push({ text: `*${s.town}: the rest of their lives*` });
		for (const l of value.lives) s.outbox.push({ text: `*${l.name}*\n${l.text}` });
		s.outbox.push({ text: `${value.closing}\n\n_That was season ${s.season}. Say *!again* for a new town._`.trim() });
		s.phase = 'finished';
		return s;
	}

	/**
	 * Ask for a draft until one passes: the town's rules first (in code), then
	 * the subjects players ruled out (in code), then a second read of the prose
	 * for what code cannot see. A review that cannot be done is a failure: the
	 * episode waits, it is not sent unread.
	 */
	private async draft<T>(
		s: LifeState,
		brief: Brief,
		maxTokens: number,
		read: (raw: Record<string, unknown>) => { problems: string[]; prose: string; value: T; judge: LifeState },
	): Promise<{ value: T }> {
		let note = '';
		let last: string[] = [];
		for (let i = 0; i < DRAFTS; i++) {
			const raw = parseJson(await this.deps.complete({ system: brief.system, user: brief.user + note }, { maxTokens, thinking: 'medium' }));
			if (!raw) last = ['the reply was not one complete JSON object'];
			else {
				const got = read(raw);
				last = got.problems;
				const hit = touchesLine(got.prose, s.lines);
				if (hit) last.push(`it mentions "${hit}", which a player ruled out`);
				if (!last.length) {
					const verdict = parseJson(await this.deps.complete(reviewBrief(got.judge, got.prose), { maxTokens: 300, thinking: 'off' }));
					if (verdict?.fails === false) return { value: got.value };
					last = [clean(verdict?.problem, 300) || 'it could not be checked against the players\' rules'];
				}
			}
			note = `\n\nYOUR LAST DRAFT WAS NOT USED:\n${last.map((p) => `- ${p}`).join('\n')}\nWrite it again with that put right, in the story as well as in the changes. Do not mention this note.`;
		}
		throw new DraftRefused(last.join('; '));
	}

	// ── sending ─────────────────────────────────────────────────────────────

	/** Save, then send what is waiting, oldest first. False = something is still waiting. */
	private async flush(jid: string, s: LifeState): Promise<boolean> {
		await this.deps.store.saveState(jid, s);
		while (s.outbox.length) {
			const out = s.outbox[0];
			const r = await this.deliver(jid, s, out).catch((err) => {
				console.warn('[wa-life] send failed:', err instanceof Error ? err.message : err);
				return { sent: false } as { sent: boolean; messageId?: string; pollSecret?: string };
			});
			if (!r.sent) return false;
			if (out.ref && r.messageId) this.attach(s, out.ref, r.messageId, r.pollSecret);
			s.outbox.shift();
			await this.deps.store.saveState(jid, s);
			if (s.outbox.length) await new Promise((done) => setTimeout(done, this.deps.gapMs ?? 1500));
		}
		return true;
	}

	private async deliver(jid: string, s: LifeState, out: Outgoing): Promise<{ sent: boolean; messageId?: string; pollSecret?: string }> {
		if (out.picture && this.deps.io.picture) {
			// The words matter more than the picture: if it fails, the caption goes as text.
			try {
				const r = await this.deps.io.picture(jid, out.picture === 'map' ? drawMap(townOf(s)) : drawScene(townOf(s), out.picture), out.text);
				if (r.sent) return r;
			} catch (err) {
				console.warn('[wa-life] picture failed:', err instanceof Error ? err.message : err);
			}
		}
		if (out.options && this.deps.io.poll) return this.deps.io.poll(jid, { question: out.text, options: out.options });
		const options = out.options ? `\n${out.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')}` : '';
		return this.deps.io.send(jid, out.text + options);
	}

	private attach(s: LifeState, ref: OutRef, waId: string, secret?: string): void {
		const to = ref.on === 'question' ? s.casting?.questions[ref.index] : s.day?.dilemmas.find((d) => d.id === ref.id);
		if (to) Object.assign(to, { waId, ...(secret ? { secret } : {}) });
	}
}
