/**
 * What jkai has been doing too much of lately, read off its own recent
 * messages. A model copies the voice it reads back, so a tic feeds itself: one
 * hotel joke becomes twenty. Counting beats asking it to notice. The same
 * numbers tell the owner how it is coming across. PURE.
 */
import { keywords } from './recall';

export interface HabitRow {
	role: string;
	speaker?: string;
	content: string;
	kind?: string;
}

const EMOJI_AT_END = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]\s*$/u;
const FIRST_PERSON = /\b(?:i|i'm|i'll|i've|i'd|my|me|mine|myself)\b/giu;
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const mean = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const mine = (r: HabitRow) => r.role === 'jkai' && r.kind !== 'reaction' && r.kind !== 'blocked' && r.kind !== 'poll';
const theirs = (r: HabitRow) => r.role === 'member' && r.kind !== 'reaction';
const aboutItself = (t: string) => (t.replace(/’/g, "'").match(FIRST_PERSON) ?? []).length >= 2;

/** Words jkai keeps returning to that the members do not: its pet subjects. */
export function petWords(rows: readonly HabitRow[]): string[] {
	const own = rows.filter(mine).slice(-10);
	const others = rows.filter(theirs);
	const names = new Set(others.flatMap((r) => (r.speaker ?? '').toLowerCase().match(/\p{L}{3,}/gu) ?? []));
	const count = (list: readonly HabitRow[]) => {
		const n = new Map<string, number>();
		for (const r of list) for (const w of keywords(r.content, 60)) n.set(w, (n.get(w) ?? 0) + 1);
		return n;
	};
	const said = count(others.slice(-20));
	const latest = new Set(keywords(others.at(-1)?.content ?? '', 60));
	return [...count(own).entries()]
		.filter(([w, n]) => n >= 3 && n > (said.get(w) ?? 0) && !names.has(w) && !latest.has(w))
		.sort((a, b) => b[1] - a[1])
		.slice(0, 6)
		.map(([w]) => w);
}

/** Lines for the prompt: only what applies now, so an even-handed run adds nothing. */
export function habitLines(rows: readonly HabitRow[], opts: { emoji: string; game?: boolean }): string[] {
	const own = rows.filter(mine).slice(-4);
	if (own.length < 2) return [];
	const out: string[] = [];
	if (opts.emoji !== 'lots' && own.slice(-3).some((r) => EMOJI_AT_END.test(r.content))) out.push('You have used an emoji lately. None in this message.');
	// A game is meant to come back to the same things and to ask questions.
	if (opts.game) return out;
	const pet = petWords(rows);
	if (pet.length) out.push(`You keep coming back to: ${pet.join(', ')}. The others do not. Leave those words, and the bits built on them, out of this message.`);
	if (own.filter((r) => aboutItself(r.content)).length >= 2) out.push('Your last few messages were largely about yourself. Make this one about them, or about the subject.');
	if (own.slice(-2).every((r) => r.content.includes('?'))) out.push('Your last two messages both asked something. No question in this one.');
	const them = mean(rows.filter(theirs).slice(-12).map((r) => words(r.content)));
	const you = mean(own.map((r) => words(r.content)));
	if (you > 25 && you > them * 2.5) out.push(`The others write about ${Math.max(1, Math.round(them))} words a message and you have been writing about ${Math.round(you)}. Keep this one short, unless you were asked something that needs more.`);
	return out;
}

export interface Impression {
	/** jkai's messages counted. */
	replies: number;
	/** Its share of the messages in the window, 0–100. */
	share: number;
	words: number;
	memberWords: number;
	/** Percent of its messages that end in an emoji, and that are mostly about itself. */
	emoji: number;
	aboutItself: number;
	pet: string[];
}

/** How it is coming across, for the owner's page. Null until it has said enough to judge. */
export function impression(rows: readonly HabitRow[]): Impression | null {
	const own = rows.filter(mine);
	const others = rows.filter(theirs);
	if (own.length < 4 || !others.length) return null;
	const pc = (f: (t: string) => boolean) => Math.round((own.filter((r) => f(r.content)).length / own.length) * 100);
	return {
		replies: own.length,
		share: Math.round((own.length / (own.length + others.length)) * 100),
		words: Math.round(mean(own.map((r) => words(r.content)))),
		memberWords: Math.round(mean(others.map((r) => words(r.content)))),
		emoji: pc((t) => EMOJI_AT_END.test(t)),
		aboutItself: pc(aboutItself),
		pet: petWords(rows),
	};
}
