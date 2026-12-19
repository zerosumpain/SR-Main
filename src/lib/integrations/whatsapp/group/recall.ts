/**
 * Which of a group's memories a reply sees. PURE, and safe in the browser: the
 * contacts panel runs the same selection to preview the next reply.
 *
 * The conversation leads; memory follows it. What is being talked about now
 * comes from the recent messages and the latest diary entries. Notes and
 * older diary entries come in only when they bear on that topic or on someone
 * who is speaking, and the group's memory weight sets how many. Pinned notes
 * are always in.
 */
import type { PromptMemory } from './prompt';
import type { GroupTuning } from './tuning';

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
}
export interface RecallAgreement {
	what: string;
	who: string[];
	dueAt: Date | null;
	place: string;
	open: string;
	status: string;
}
export interface RecallRow {
	role: string;
	speaker: string;
	content: string;
	createdAt: Date;
	kind?: string;
}

/** One item the reply will see, and why — for the panel's preview. */
export interface Picked {
	section: 'pinned' | 'person' | 'joke' | 'quote' | 'fact' | 'episode' | 'agreement';
	text: string;
	why: string;
}

export interface Recall {
	memory: PromptMemory;
	/** What the group is talking about now, most prominent first. */
	topics: string[];
	picked: Picked[];
	counts: { notes: number; notesUsed: number; episodes: number; episodesUsed: number };
}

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

/**
 * What the group is talking about now: words from the recent messages, the
 * latest weighing most, then the topics of diary entries within the window.
 */
export function currentTopics(rows: readonly RecallRow[], episodes: readonly RecallEpisode[], opts: { now: Date; topicDays: number; max?: number }): string[] {
	const max = opts.max ?? 10;
	const since = opts.now.getTime() - opts.topicDays * 86_400_000;
	const diary = episodes
		.filter((e) => e.endedAt.getTime() >= since)
		.sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime())
		.flatMap((e) => e.topics.map((t) => t.trim().toLowerCase()).filter(Boolean));
	const diaryStems = new Set(diary.flatMap((t) => keywords(t, 6)).map(stem));
	// The latest messages weigh most; a word said in several messages, or already a
	// topic of the recent diary, is what the chat is about rather than a passing word.
	const members = rows.filter((r) => r.role === 'member' && r.kind !== 'reaction').slice(-16).reverse();
	const score = new Map<string, number>();
	const seenIn = new Map<string, number>();
	members.forEach((r, i) => {
		const weight = 1 / (1 + i * 0.15);
		for (const w of keywords(r.content, 12)) {
			score.set(w, (score.get(w) ?? 0) + weight);
			seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
		}
	});
	for (const [w, n] of score) score.set(w, n + ((seenIn.get(w) ?? 0) > 1 ? 0.5 : 0) + (diaryStems.has(stem(w)) ? 1 : 0));
	const words = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, max);
	return [...new Set([...words, ...diary])].slice(0, max);
}

/** How strongly a piece of text bears on the current topic: words from the chat itself count double the diary's. */
function relevance(text: string, topicStems: ReadonlyMap<string, number>): number {
	if (!topicStems.size) return 0;
	let n = 0;
	for (const w of new Set(keywords(text, 30).map(stem))) n += topicStems.get(w) ?? 0;
	return n;
}

/** Topic stems and their weight: 2 for words in the recent chat, 1 for the recent diary's topics. */
function topicWeights(rows: readonly RecallRow[], topics: readonly string[]): Map<string, number> {
	const chat = new Set(rows.filter((r) => r.role === 'member').slice(-16).flatMap((r) => keywords(r.content, 12)).map(stem));
	const out = new Map<string, number>();
	for (const w of topics.flatMap((t) => keywords(t, 6)).map(stem)) out.set(w, chat.has(w) ? 2 : 1);
	return out;
}

/** The first word of a speaker's name, for matching a person note ("Sam (the owner)" → "sam"). */
function firstName(s: string): string {
	return (s.toLowerCase().replace(/["“”()]/g, ' ').match(/\p{L}+/u)?.[0] ?? '').trim();
}

const LIMITS = {
	off: { people: 0, perPerson: 0, otherPeople: 0, facts: 0, recentEpisodes: 0, olderEpisodes: 0, agreementDays: 14 },
	light: { people: 6, perPerson: 2, otherPeople: 0, facts: 3, recentEpisodes: 2, olderEpisodes: 1, agreementDays: 30 },
	balanced: { people: 10, perPerson: 3, otherPeople: 2, facts: 6, recentEpisodes: 3, olderEpisodes: 2, agreementDays: Infinity },
	rich: { people: Infinity, perPerson: Infinity, otherPeople: Infinity, facts: Infinity, recentEpisodes: 3, olderEpisodes: 2, agreementDays: Infinity },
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

/** The memory one reply sees, chosen by what is being talked about now. */
export function selectMemory(
	src: { notes: readonly RecallNote[]; agreements: readonly RecallAgreement[]; episodes: readonly RecallEpisode[] },
	rows: readonly RecallRow[],
	tuning: Pick<GroupTuning, 'memoryWeight' | 'callbacks' | 'topicDays'>,
	now: Date,
): Recall {
	const lim = LIMITS[tuning.memoryWeight];
	const topics = currentTopics(rows, src.episodes, { now, topicDays: tuning.topicDays });
	const stems = topicWeights(rows, topics);
	const picked: Picked[] = [];
	const at = (d: Date) => d.getTime();

	// Pinned: always, whatever the weight.
	const pinned = src.notes.filter((n) => n.pinned);
	for (const n of pinned) picked.push({ section: 'pinned', text: noteText(n), why: 'pinned' });

	const loose = src.notes.filter((n) => !n.pinned);
	const rich = tuning.memoryWeight === 'rich';

	// People: notes on whoever is in the recent chat first; others only if they bear on the topic.
	const speaking = new Set(rows.filter((r) => r.role === 'member').map((r) => firstName(r.speaker)).filter(Boolean));
	const personNotes = loose.filter((n) => n.kind === 'person');
	const people: Array<{ subject: string; content: string }> = [];
	const perPerson = new Map<string, number>();
	const byScore = ranked(personNotes, (n) => relevance(`${n.subject} ${n.content}`, stems), (n) => at(n.createdAt));
	let others = 0;
	for (const { item: n, score } of byScore) {
		if (people.length >= lim.people) break;
		const who = firstName(n.subject);
		const active = !!who && speaking.has(who);
		if (!rich) {
			if (active) {
				if ((perPerson.get(who) ?? 0) >= lim.perPerson) continue;
			} else if (score === 0 || others >= lim.otherPeople) continue;
		}
		if (active) perPerson.set(who, (perPerson.get(who) ?? 0) + 1);
		else others++;
		people.push({ subject: n.subject || 'someone', content: n.content });
		picked.push({ section: 'person', text: noteText(n), why: rich ? 'everything (rich)' : active ? `${n.subject} is in the chat` : 'fits the topic' });
	}

	// Facts: only those that bear on the topic (all of them at rich).
	const facts: string[] = [];
	for (const { item: n, score } of ranked(loose.filter((n) => n.kind === 'fact'), (n) => relevance(n.content, stems), (n) => at(n.createdAt))) {
		if (facts.length >= lim.facts) break;
		if (!rich && score === 0) continue;
		facts.push(n.content);
		picked.push({ section: 'fact', text: n.content, why: rich ? 'everything (rich)' : 'fits the topic' });
	}

	// Running jokes and quotes: callbacks are rare by default and must fit, except at "often".
	const cb = tuning.memoryWeight === 'off' ? 0 : CALLBACK_LIMIT[tuning.callbacks];
	const pickCallbacks = (kind: 'joke' | 'quote') => {
		const out: string[] = [];
		for (const { item: n, score } of ranked(loose.filter((x) => x.kind === kind), (x) => relevance(x.content, stems), (x) => at(x.createdAt))) {
			if (out.length >= cb) break;
			if (score === 0 && tuning.callbacks !== 'often') continue;
			out.push(n.content);
			picked.push({ section: kind, text: n.content, why: score ? 'fits the topic' : 'recent (callbacks: often)' });
		}
		return out;
	};
	const jokes = pickCallbacks('joke');
	const quotes = pickCallbacks('quote');

	// Diary: the latest entries inside the topic window, then older ones that bear on the topic.
	const since = at(now) - tuning.topicDays * 86_400_000;
	const newestFirst = [...src.episodes].sort((a, b) => at(b.endedAt) - at(a.endedAt));
	const recent = newestFirst.filter((e) => at(e.endedAt) >= since).slice(0, lim.recentEpisodes);
	const older = ranked(
		newestFirst.filter((e) => !recent.includes(e)),
		(e) => relevance(`${e.summary} ${e.topics.join(' ')}`, stems),
		(e) => at(e.endedAt),
	)
		.filter((x) => x.score > 0)
		.slice(0, lim.olderEpisodes)
		.map((x) => x.item);
	for (const e of recent) picked.push({ section: 'episode', text: e.summary, why: `in the last ${tuning.topicDays} day${tuning.topicDays === 1 ? '' : 's'}` });
	for (const e of older) picked.push({ section: 'episode', text: e.summary, why: 'fits the topic' });
	const episodes = [...older, ...recent].sort((a, b) => at(a.endedAt) - at(b.endedAt));

	// Agreements: commitments, so kept unless far off (or undated).
	const horizon = lim.agreementDays === Infinity ? Infinity : at(now) + lim.agreementDays * 86_400_000;
	const agreements = src.agreements.filter((a) => !a.dueAt || at(a.dueAt) <= horizon);
	for (const a of agreements) picked.push({ section: 'agreement', text: a.what, why: a.dueAt ? 'coming up' : 'no date yet' });

	const notesUsed = pinned.length + people.length + facts.length + jokes.length + quotes.length;
	return {
		memory: {
			pinned: pinned.map(noteText),
			people,
			jokes,
			quotes,
			facts,
			agreements: agreements.map((a) => ({ what: a.what, who: a.who, dueAt: a.dueAt, place: a.place, open: a.open, status: a.status })),
			episodes: episodes.map((e) => ({ endedAt: e.endedAt, summary: e.summary, topics: e.topics })),
		},
		topics,
		picked,
		counts: { notes: src.notes.length, notesUsed, episodes: src.episodes.length, episodesUsed: episodes.length },
	};
}
