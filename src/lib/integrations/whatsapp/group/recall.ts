/**
 * Which of a group's memories a reply sees. PURE, and safe in the browser: the
 * contacts panel runs the same selection to preview the next reply.
 *
 * The live conversation leads, and it is short: only what members said in the
 * last few hours (the group's live window, 4 by default). A topic that has not
 * come up in that time is finished, so memory about it stays out unless
 * someone raises it again. Topics John has marked finished stay out for good,
 * whoever mentions them (the outbound guard holds jkai to that). Pinned notes are
 * always in. Lately notes (what is going on in people's lives) are what a
 * quiet group's conversation starters draw on.
 */
import type { PromptMemory } from './prompt';
import { cleanTermList, type GroupTuning } from './tuning';

export interface RecallNote {
	id: string;
	kind: string;
	subject: string;
	content: string;
	pinned: boolean;
	createdAt: Date;
}
export interface RecallEpisode {
	id: string;
	endedAt: Date;
	summary: string;
	topics: string[];
	/** The best lines or moments (games and "on this day" use them). */
	highlights?: string[];
}
export interface RecallAgreement {
	what: string;
	who: string[];
	dueAt: Date | null;
	place: string;
	open: string;
	status: string;
	/** 'plan' (default) or 'bet': a prediction on record, `what` the claim and `open` the stake. */
	kind?: string;
	createdAt?: Date;
}
export interface RecallRow {
	role: string;
	speaker: string;
	content: string;
	createdAt: Date;
	kind?: string;
	/** How a jkai row was made (a game round is marked). */
	meta?: unknown;
}

/** One item the reply will see, and why — for the panel's preview. */
export interface Picked {
	section: 'pinned' | 'person' | 'news' | 'joke' | 'quote' | 'fact' | 'episode' | 'agreement' | 'bet';
	text: string;
	why: string;
}

/** One item kept out, and why — so the panel can show what "finished" is doing. */
export interface Skipped {
	text: string;
	why: string;
}

export interface Recall {
	memory: PromptMemory;
	/** What the group is talking about now (the live window), most prominent first. Empty when nobody has. */
	topics: string[];
	/** The topics John marked finished: their memory stays out, whoever mentions them. */
	finished: string[];
	picked: Picked[];
	skipped: Skipped[];
	counts: { notes: number; notesUsed: number; episodes: number; episodesUsed: number };
}

/**
 * What a turn is for: a reply reads the live chat; an unprompted message
 * starts something new; a game (a quiz on the group) wants the group's
 * memorable material whatever the topic.
 */
export type RecallPurpose = 'reply' | 'unprompted' | 'game';

/** At least `n` items for a game, unless the weight allows none (memory off). */
const forGame = (lim: number, n: number) => (lim === 0 ? 0 : Math.max(lim, n));

/** How long a "lately" note stays news. */
export const LATELY_DAYS = 21;

const STOP = new Set([
	'that', 'this', 'with', 'what', 'when', 'have', 'from', 'your', 'about', 'there', 'would', 'could', 'should', 'jkai',
	'just', 'like', 'they', 'them', 'were', 'will', 'been', 'into', 'than', 'then', 'some', 'more', 'know', 'think',
	'yeah', 'haha', 'really', 'going', 'good', 'well', 'still', 'want', 'make', 'sure', 'right', 'here', 'only', 'also',
	'very', 'much', 'didn', 'doesn', 'dont', 'thats', 'it’s', 'that’s', 'okay', 'which', 'where', 'their', 'these',
	'those', 'being', 'doing', 'getting', 'something', 'anything', 'nothing', 'everyone', 'someone', 'because', 'though',
	'today', 'tomorrow', 'tonight', 'time', 'thing', 'things', 'people', 'replying', 'voice', 'note', 'image', 'video',
	'fine', 'find', 'myself', 'yourself', 'again', 'right', 'talking', 'night', 'last', 'anyone', 'next', 'week', 'come',
	'coming', 'said', 'says', 'tell', 'told', 'look', 'looks', 'need', 'needs', 'maybe', 'probably', 'actually', 'basically',
	'literally', 'honestly', 'pretty', 'always', 'never', 'every', 'other', 'another', 'thanks', 'thank', 'please', 'sorry',
	'lol', 'lmao', 'mate', 'mates', 'guys', 'yes', 'nope', 'cool', 'nice', 'great', 'love', 'hope', 'feel', 'take', 'give',
	'went', 'gone', 'back', 'away', 'over', 'even', 'first', 'after', 'before', 'while', 'once', 'later', 'soon', 'already',
	'getting', 'having', 'saying', 'doing', 'seen', 'done', 'made', 'better', 'best', 'worse', 'kind', 'sort', 'stuff',
]);

/** Words worth matching on (4+ letters, not filler), in order of appearance, de-duplicated. */
export function keywords(text: string, max = 8): string[] {
	return [...new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !STOP.has(w)))].slice(0, max);
}

/** A crude stem, so "drinks" finds "drink" and "planning" finds "plans". */
function stem(w: string): string {
	return w.length > 5 ? w.slice(0, 5) : w;
}

/** Member messages inside the live window. */
export function liveRows<T extends RecallRow>(rows: readonly T[], now: Date, liveHours: number): T[] {
	const since = now.getTime() - liveHours * 3_600_000;
	return rows.filter((r) => r.role === 'member' && r.kind !== 'reaction' && r.createdAt.getTime() >= since);
}

/**
 * What the group is talking about now: words from the members' messages in the
 * live window, the latest weighing most, words said in several messages more.
 * Empty when nobody has said anything in the window: nothing is "current".
 */
export function currentTopics(rows: readonly RecallRow[], opts: { now: Date; liveHours: number; max?: number }): string[] {
	const max = opts.max ?? 10;
	const members = liveRows(rows, opts.now, opts.liveHours).slice(-16).reverse();
	const score = new Map<string, number>();
	const seenIn = new Map<string, number>();
	members.forEach((r, i) => {
		const weight = 1 / (1 + i * 0.15);
		for (const w of keywords(r.content, 12)) {
			score.set(w, (score.get(w) ?? 0) + weight);
			seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
		}
	});
	for (const [w, n] of score) score.set(w, n + ((seenIn.get(w) ?? 0) > 1 ? 0.5 : 0));
	return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, max);
}

/** How strongly a piece of text bears on the live topics (shared word stems). */
function relevance(text: string, topicStems: ReadonlySet<string>): number {
	if (!topicStems.size) return 0;
	let n = 0;
	for (const w of new Set(keywords(text, 30).map(stem))) if (topicStems.has(w)) n++;
	return n;
}

/** Four-letter prefixes, so "booking", "booked" and "book" all match a finished "hotel booking". */
function prefixes(text: string): Set<string> {
	return new Set((text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 4)));
}

/**
 * Does a text touch a finished topic? A one-word topic needs that word; a longer
 * one needs two of its words, so "hotel booking" does not catch every booking.
 */
export function touchesTopic(text: string, topic: string): boolean {
	const want = [...prefixes(topic)];
	if (!want.length) return false;
	const have = prefixes(text);
	const hits = want.filter((w) => have.has(w)).length;
	return hits >= Math.min(2, want.length);
}

/**
 * The member messages a reply is answering: everything said since jkai last
 * spoke (the latest member message when that is nothing).
 */
export function beingAnswered<T extends RecallRow>(rows: readonly T[]): T[] {
	const said = rows.filter((r) => r.kind !== 'reaction' && r.kind !== 'blocked');
	const lastJkai = said.map((r) => r.role).lastIndexOf('jkai');
	const after = said.slice(lastJkai + 1).filter((r) => r.role === 'member');
	return after.length ? after : said.filter((r) => r.role === 'member').slice(-1);
}

/**
 * The finished topics jkai may not touch in this reply: every one, except a
 * topic the message being answered raises itself (then jkai may follow briefly).
 * A mention hours ago, or jkai's own, opens nothing.
 */
export function finishedInForce(finishedTopics: string, answering: readonly RecallRow[]): string[] {
	const text = answering.map((r) => r.content).join('\n');
	return cleanTermList(finishedTopics).filter((t) => !touchesTopic(text, t));
}

/** The first word of a speaker's name, for matching a person note ("Sam (the owner)" → "sam"). */
function firstName(s: string): string {
	return (s.toLowerCase().replace(/["“”()]/g, ' ').match(/\p{L}+/u)?.[0] ?? '').trim();
}

/**
 * Per memory weight. `agreementHours`: a plan nobody is talking about is in a
 * reply only when it is this close (it has its own reminders otherwise).
 */
const LIMITS = {
	off: { people: 0, perPerson: 0, otherPeople: 0, facts: 0, lately: 0, liveEpisodes: 0, olderEpisodes: 0, agreementHours: 24 },
	light: { people: 6, perPerson: 2, otherPeople: 0, facts: 3, lately: 3, liveEpisodes: 1, olderEpisodes: 1, agreementHours: 48 },
	balanced: { people: 10, perPerson: 3, otherPeople: 2, facts: 6, lately: 5, liveEpisodes: 2, olderEpisodes: 2, agreementHours: 72 },
	rich: { people: Infinity, perPerson: Infinity, otherPeople: Infinity, facts: Infinity, lately: 8, liveEpisodes: 3, olderEpisodes: 3, agreementHours: 7 * 24 },
} as const;

const CALLBACK_LIMIT = { never: 0, rare: 1, often: 3 } as const;

function noteText(n: RecallNote): string {
	return n.subject ? `${n.subject}: ${n.content}` : n.content;
}

function ranked<T>(items: readonly T[], score: (t: T) => number, recency: (t: T) => number): Array<{ item: T; score: number }> {
	return items
		.map((item) => ({ item, score: score(item) }))
		.sort((a, b) => b.score - a.score || recency(b.item) - recency(a.item));
}

/** The memory one turn sees, chosen by the live conversation. */
export function selectMemory(
	src: { notes: readonly RecallNote[]; agreements: readonly RecallAgreement[]; episodes: readonly RecallEpisode[] },
	rows: readonly RecallRow[],
	tuning: Pick<GroupTuning, 'memoryWeight' | 'callbacks' | 'liveHours' | 'finishedTopics'>,
	now: Date,
	purpose: RecallPurpose = 'reply',
): Recall {
	const lim = LIMITS[tuning.memoryWeight];
	const live = liveRows(rows, now, tuning.liveHours);
	const topics = currentTopics(rows, { now, liveHours: tuning.liveHours });
	const stems = new Set(topics.map(stem));
	const finished = cleanTermList(tuning.finishedTopics);
	const picked: Picked[] = [];
	const skipped: Skipped[] = [];
	const at = (d: Date) => d.getTime();
	const rich = tuning.memoryWeight === 'rich';
	const game = purpose === 'game';
	/** Everything of a kind, up to the weight's limit: rich always, a game too. */
	const broad = rich || game;

	/** Items about a finished topic stay out (and are listed, so the panel can show it working). */
	const dead = (text: string): boolean => {
		const t = finished.find((f) => touchesTopic(text, f));
		if (t) skipped.push({ text: text.slice(0, 160), why: `finished: ${t}` });
		return !!t;
	};

	// Pinned: always, whatever the weight.
	const pinned = src.notes.filter((n) => n.pinned);
	for (const n of pinned) picked.push({ section: 'pinned', text: noteText(n), why: 'pinned' });
	const loose = src.notes.filter((n) => !n.pinned && !dead(noteText(n)));

	// People: notes on whoever is in the live chat first; others only if they bear on the topic.
	const speaking = new Set(live.map((r) => firstName(r.speaker)).filter(Boolean));
	const people: Array<{ subject: string; content: string }> = [];
	const perPerson = new Map<string, number>();
	let others = 0;
	for (const { item: n, score } of ranked(loose.filter((n) => n.kind === 'person'), (n) => relevance(`${n.subject} ${n.content}`, stems), (n) => at(n.createdAt))) {
		if (people.length >= (game ? forGame(lim.people, 12) : lim.people)) break;
		const who = firstName(n.subject);
		const active = !!who && speaking.has(who);
		if (!broad) {
			if (active) {
				if ((perPerson.get(who) ?? 0) >= lim.perPerson) continue;
			} else if (score === 0 || others >= lim.otherPeople) continue;
		}
		if (active) perPerson.set(who, (perPerson.get(who) ?? 0) + 1);
		else others++;
		people.push({ subject: n.subject || 'someone', content: n.content });
		picked.push({ section: 'person', text: noteText(n), why: game ? 'quiz material' : rich ? 'everything (rich)' : active ? `${n.subject} is in the chat` : 'fits the topic' });
	}

	// Lately: what is going on in people's lives. A reply sees it for whoever is
	// talking or when it fits; a conversation starter sees the freshest of it.
	const lately: Array<{ subject: string; content: string; at: Date }> = [];
	const fresh = loose.filter((n) => n.kind === 'news' && at(now) - at(n.createdAt) <= LATELY_DAYS * 86_400_000);
	for (const { item: n, score } of ranked(fresh, (n) => relevance(`${n.subject} ${n.content}`, stems), (n) => at(n.createdAt))) {
		if (lately.length >= (game ? forGame(lim.lately, 8) : lim.lately)) break;
		const active = speaking.has(firstName(n.subject));
		if (purpose === 'reply' && !rich && !active && score === 0) continue;
		lately.push({ subject: n.subject, content: n.content, at: n.createdAt });
		picked.push({ section: 'news', text: noteText(n), why: game ? 'quiz material' : purpose === 'unprompted' ? 'something to ask about' : active ? `${n.subject} is in the chat` : score ? 'fits the topic' : 'everything (rich)' });
	}

	// Facts: only those that bear on the live topic (all of them at rich).
	const facts: string[] = [];
	for (const { item: n, score } of ranked(loose.filter((n) => n.kind === 'fact'), (n) => relevance(n.content, stems), (n) => at(n.createdAt))) {
		if (facts.length >= (game ? forGame(lim.facts, 6) : lim.facts)) break;
		if (!broad && score === 0) continue;
		facts.push(n.content);
		picked.push({ section: 'fact', text: n.content, why: game ? 'quiz material' : rich ? 'everything (rich)' : 'fits the topic' });
	}

	// Running jokes and quotes: callbacks are rare by default and must fit, except at "often".
	const cb = tuning.memoryWeight === 'off' ? 0 : game ? forGame(CALLBACK_LIMIT[tuning.callbacks], 5) : CALLBACK_LIMIT[tuning.callbacks];
	const pickCallbacks = (kind: 'joke' | 'quote') => {
		const out: string[] = [];
		for (const { item: n, score } of ranked(loose.filter((x) => x.kind === kind), (x) => relevance(x.content, stems), (x) => at(x.createdAt))) {
			if (out.length >= cb) break;
			if (score === 0 && tuning.callbacks !== 'often' && !game) continue;
			out.push(n.content);
			picked.push({ section: kind, text: n.content, why: game ? 'quiz material' : score ? 'fits the topic' : 'recent (callbacks: often)' });
		}
		return out;
	};
	const jokes = pickCallbacks('joke');
	const quotes = pickCallbacks('quote');

	// Diary: entries that ended inside the live window are this same conversation;
	// older ones only when the live chat is about the same thing. A starter may
	// see the latest one, to follow up on.
	const liveSince = at(now) - tuning.liveHours * 3_600_000;
	const newestFirst = [...src.episodes].sort((a, b) => at(b.endedAt) - at(a.endedAt)).filter((e) => !dead(`${e.summary} ${e.topics.join(' ')}`));
	const recent = newestFirst.filter((e) => at(e.endedAt) >= liveSince).slice(0, lim.liveEpisodes);
	if (purpose === 'unprompted' && !recent.length && newestFirst[0] && lim.liveEpisodes) recent.push(newestFirst[0]);
	const older = game
		? // A game draws on the diary's best moments, newest first.
			newestFirst.filter((e) => !recent.includes(e) && e.highlights?.length).slice(0, forGame(lim.olderEpisodes, 5))
		: ranked(
				newestFirst.filter((e) => !recent.includes(e)),
				(e) => relevance(`${e.summary} ${e.topics.join(' ')}`, stems),
				(e) => at(e.endedAt),
			)
				.filter((x) => x.score > 0)
				.slice(0, lim.olderEpisodes)
				.map((x) => x.item);
	for (const e of recent) picked.push({ section: 'episode', text: e.summary, why: at(e.endedAt) >= liveSince ? `in the last ${tuning.liveHours}h` : 'the latest, to follow up on' });
	for (const e of older) picked.push({ section: 'episode', text: e.summary, why: game ? 'best moments, for the game' : 'fits the topic' });
	const episodes = [...older, ...recent].sort((a, b) => at(a.endedAt) - at(b.endedAt));

	// Plans: one is in a reply when the live chat is about it, or it is close.
	// Otherwise it waits for its own reminders, rather than being dragged in.
	const soon = at(now) + lim.agreementHours * 3_600_000;
	const agreements: RecallAgreement[] = [];
	const bets: RecallAgreement[] = [];
	for (const a of src.agreements) {
		const text = `${a.what} ${a.place} ${a.open}`;
		if (dead(text)) continue;
		if (a.kind === 'bet') {
			// A bet is in when it is being talked about, nearly due, or for a game.
			const due = !!a.dueAt && at(a.dueAt) <= at(now) + 7 * 86_400_000;
			const fits = relevance(text, stems) > 0;
			if (!fits && !due && !game) {
				skipped.push({ text: a.what, why: `bet, not raised in the last ${tuning.liveHours}h` });
				continue;
			}
			bets.push(a);
			picked.push({ section: 'bet', text: a.what, why: fits ? 'being talked about' : game ? 'quiz material' : 'due soon' });
			continue;
		}
		const close = !!a.dueAt && at(a.dueAt) <= soon && at(a.dueAt) >= at(now) - 12 * 3_600_000;
		const fits = relevance(text, stems) > 0;
		if (!close && !fits) {
			skipped.push({ text: a.what, why: `not raised in the last ${tuning.liveHours}h` });
			continue;
		}
		agreements.push(a);
		picked.push({ section: 'agreement', text: a.what, why: fits ? 'being talked about' : 'coming up' });
	}

	const notesUsed = pinned.length + people.length + lately.length + facts.length + jokes.length + quotes.length;
	return {
		memory: {
			pinned: pinned.map(noteText),
			people,
			lately,
			jokes,
			quotes,
			facts,
			agreements: agreements.map((a) => ({ what: a.what, who: a.who, dueAt: a.dueAt, place: a.place, open: a.open, status: a.status })),
			bets: bets.map((a) => ({ what: a.what, who: a.who, dueAt: a.dueAt, stake: a.open, made: a.createdAt ?? null })),
			episodes: episodes.map((e) => ({ endedAt: e.endedAt, summary: e.summary, topics: e.topics, ...(game && e.highlights?.length ? { highlights: e.highlights } : {}) })),
		},
		topics,
		finished,
		picked,
		skipped,
		counts: { notes: src.notes.length, notesUsed, episodes: src.episodes.length, episodesUsed: episodes.length },
	};
}
