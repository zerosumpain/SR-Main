/**
 * The town's rules. PURE. The model proposes; these functions decide. A change
 * that breaks a rule is refused with a sentence saying why, which goes back to
 * the model for one more try, so the story never says what is not so.
 */
import {
	MAX_PEOPLE, TENDENCIES, TIE_KINDS,
	type LifeState, type Person, type Player, type Tendency, type Tie, type TieKind,
} from './types';

export const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Prose keeps its paragraphs; Markdown's ** becomes WhatsApp's *. */
export const cleanProse = (v: unknown, max: number): string =>
	typeof v === 'string' ? v.replace(/\*{2,}/g, '*').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '';
const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
	typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : fallback;
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);

export const pairKey = (a: string, b: string): string => [a, b].sort().join('|');
export const activePlayers = (s: LifeState): Player[] => s.players.filter((p) => !p.left);
export const personOf = (s: LifeState, id: string): Person | undefined => s.people.find((p) => p.id === id);
export const nameOf = (s: LifeState, id: string): string => personOf(s, id)?.name ?? s.players.find((p) => p.id === id)?.name ?? 'someone';

const LOVE: readonly TieKind[] = ['partner', 'spouse', 'ex'];
const KIN: readonly TieKind[] = ['sibling', 'parent'];
export const isLove = (k: TieKind): boolean => LOVE.includes(k);
const isKin = (k: TieKind): boolean => KIN.includes(k);
const isCouple = (k: TieKind): boolean => k === 'partner' || k === 'spouse';

export const tiesBetween = (s: LifeState, a: string, b: string): Tie[] => s.ties.filter((t) => pairKey(t.a, t.b) === pairKey(a, b));

/** May these two be, or have been, a couple? Null = yes; otherwise why not. */
export function romanceRefusal(s: LifeState, a: string, b: string): string | null {
	const [pa, pb] = [personOf(s, a), personOf(s, b)];
	if (!pa || !pb || a === b) return 'a romance needs two different people who exist';
	if (s.vetoes.includes(pairKey(a, b))) return `${pa.name} and ${pb.name} must stay no closer than friends (a player asked)`;
	if (tiesBetween(s, a, b).some((t) => isKin(t.kind))) return `${pa.name} and ${pb.name} are family`;
	if (pa.age < 18 || pb.age < 18) return 'only adults have romances';
	for (const [me, other] of [[pa, pb], [pb, pa]]) {
		if (!me.player) continue;
		const r = s.players.find((p) => p.id === me.id)?.romance ?? 'none';
		if (r === 'none') return `${me.name} has no romances (their player opted out)`;
		if (r === 'npc' && other.player) return `${me.name} may only have a romance with a made-up townsperson, not with another player's character`;
	}
	return null;
}

/** Set the kind of a tie, if the rules allow it. Returns why not. */
export function setTie(s: LifeState, a: string, b: string, kind: TieKind, warmth?: number): string | null {
	if (a === b || !personOf(s, a) || !personOf(s, b)) return 'a tie needs two different people who exist';
	const between = tiesBetween(s, a, b);
	const names = `${nameOf(s, a)} and ${nameOf(s, b)}`;
	if (isKin(kind) && !between.some((t) => t.kind === kind)) {
		if (s.vetoes.includes(pairKey(a, b))) return `${names} must not be family (a player asked)`;
		if (between.some((t) => isLove(t.kind))) return `${names} have been a couple and cannot become family`;
		if (between.some((t) => isKin(t.kind))) return `${names} are already family another way`;
	}
	if (isLove(kind)) {
		const no = romanceRefusal(s, a, b);
		if (no) return no;
	}
	if (isCouple(kind)) {
		for (const id of [a, b]) {
			const taken = s.ties.find((t) => isCouple(t.kind) && (t.a === id || t.b === id) && pairKey(t.a, t.b) !== pairKey(a, b));
			if (taken) return `${nameOf(s, id)} is already with ${nameOf(s, taken.a === id ? taken.b : taken.a)}; that has to end (kind "ex") first`;
		}
	}
	// Family is for life and sits beside nothing else; any other tie is replaced.
	if (between.some((t) => isKin(t.kind)) && !isKin(kind)) return `${names} are family; only how warm they are can change`;
	const old = between[0];
	const w = num(warmth, -5, 5, old?.warmth ?? (kind === 'rival' ? -2 : 1));
	s.ties = s.ties.filter((t) => !between.includes(t));
	s.ties.push({ a, b, kind, warmth: w });
	return null;
}

/** A player says no to a tie: the pair drops to friends (family to neighbours) and may never be a couple. */
export function vetoPair(s: LifeState, a: string, b: string): void {
	const key = pairKey(a, b);
	if (!s.vetoes.includes(key)) s.vetoes.push(key);
	const had = tiesBetween(s, a, b);
	if (!had.length) return;
	s.ties = s.ties.filter((t) => !had.includes(t));
	s.ties.push({ a, b, kind: had.some((t) => isKin(t.kind)) ? 'neighbour' : 'friend', warmth: 1 });
}

/** A player narrows their romance setting: ties it no longer allows become friendships. */
export function enforceRomance(s: LifeState): void {
	for (const t of s.ties) if (isLove(t.kind) && romanceRefusal(s, t.a, t.b)) t.kind = 'friend';
}

const blankTend = (): Record<Tendency, number> => ({ risk: 0, loyalty: 0, generosity: 0, chaos: 0 });

function readPerson(raw: Record<string, unknown>, id: string, player: boolean, fallbackName: string): Person {
	const t = (raw.tend && typeof raw.tend === 'object' ? raw.tend : {}) as Record<string, unknown>;
	const tend = blankTend();
	for (const k of TENDENCIES) tend[k] = num(t[k], -5, 5, 0);
	return {
		id, player,
		name: clean(raw.name, 40) || fallbackName,
		age: num(raw.age, player ? 21 : 0, 95, 34),
		job: clean(raw.job, 80) || 'between jobs',
		home: clean(raw.home, 80),
		trait: clean(raw.trait, 140),
		want: clean(raw.want, 140),
		secret: clean(raw.secret, 200),
		money: num(raw.money, 0, 10, 4),
		mood: num(raw.mood, 0, 10, 6),
		tend, active: true,
	};
}

/** Build the town from the model's cast. Returns the problems, if any; the state is only good when there are none. */
export function applyCast(s: LifeState, raw: Record<string, unknown>): string[] {
	const problems: string[] = [];
	const people = list(raw.people);
	s.people = [];
	s.ties = [];
	for (const p of activePlayers(s)) {
		const got = people.find((x) => x.id === p.id);
		if (!got) problems.push(`there is no character with id "${p.id}" for ${p.name}`);
		s.people.push(readPerson(got ?? {}, p.id, true, p.name));
	}
	list(raw.npcs).slice(0, 6).forEach((x, i) => {
		s.people.push(readPerson(x, typeof x.id === 'string' && /^n\d+$/.test(x.id) ? x.id : `n${i + 1}`, false, `Townsperson ${i + 1}`));
	});
	const ids = s.people.map((p) => p.id);
	if (new Set(ids).size !== ids.length) problems.push('two townspeople share an id');
	for (const t of list(raw.ties)) {
		const kind = t.kind as TieKind;
		if (!TIE_KINDS.includes(kind)) { problems.push(`"${String(t.kind)}" is not a kind of tie`); continue; }
		const no = setTie(s, String(t.a), String(t.b), kind, t.warmth as number);
		if (no) problems.push(no);
	}
	for (const p of activePlayers(s)) {
		if (!s.ties.some((t) => t.a === p.id || t.b === p.id)) problems.push(`${nameOf(s, p.id)} (${p.id}) has no ties to anyone`);
	}
	s.town = clean(raw.town, 60) || 'Little Wittering';
	return problems;
}

/** Apply a settled day's changes. Returns the problems; run it on a copy and keep the copy only when there are none. */
export function applyChanges(s: LifeState, raw: Record<string, unknown>): string[] {
	const problems: string[] = [];
	const step = (v: unknown, max: number) => num(v, -max, max, 0);
	for (const c of list(raw.people)) {
		const p = personOf(s, String(c.id));
		if (!p) { problems.push(`there is nobody with id "${String(c.id)}"`); continue; }
		p.money = Math.max(0, Math.min(10, p.money + step(c.money, 3)));
		p.mood = Math.max(0, Math.min(10, p.mood + step(c.mood, 3)));
		if (clean(c.job, 80)) p.job = clean(c.job, 80);
		if (clean(c.home, 80)) p.home = clean(c.home, 80);
		if (clean(c.want, 140)) p.want = clean(c.want, 140);
		if (clean(c.secret, 200)) p.secret = clean(c.secret, 200);
		const t = (c.tend && typeof c.tend === 'object' ? c.tend : {}) as Record<string, unknown>;
		for (const k of TENDENCIES) p.tend[k] = Math.max(-5, Math.min(5, p.tend[k] + step(t[k], 1)));
	}
	// New arrivals before ties, so a tie can name them.
	for (const n of list(raw.arrivals).slice(0, 2)) {
		if (s.people.length >= MAX_PEOPLE) { problems.push('the town is full; use someone who already lives there'); break; }
		const id = `n${Math.max(0, ...s.people.filter((p) => !p.player).map((p) => Number(p.id.slice(1)) || 0)) + 1}`;
		const parents = (Array.isArray(n.parents) ? n.parents.map(String) : []).filter((x) => personOf(s, x)).slice(0, 2);
		if (parents.length === 2 && !tiesBetween(s, parents[0], parents[1]).some((t) => isLove(t.kind))) {
			problems.push(`${nameOf(s, parents[0])} and ${nameOf(s, parents[1])} are not a couple, so cannot have a child together`);
			continue;
		}
		s.people.push(readPerson(n, id, false, 'A newcomer'));
		for (const parent of parents) setTie(s, parent, id, 'parent', 4);
		const to = n.tie && typeof n.tie === 'object' ? (n.tie as Record<string, unknown>) : null;
		if (to && TIE_KINDS.includes(to.kind as TieKind)) {
			const no = setTie(s, String(to.to), id, to.kind as TieKind, to.warmth as number);
			if (no) problems.push(no);
		}
	}
	for (const t of list(raw.ties)) {
		const [a, b] = [String(t.a), String(t.b)];
		const between = tiesBetween(s, a, b);
		const kind = t.kind as TieKind | undefined;
		if (kind && !between.some((x) => x.kind === kind)) {
			if (!TIE_KINDS.includes(kind)) { problems.push(`"${String(kind)}" is not a kind of tie`); continue; }
			const no = setTie(s, a, b, kind);
			if (no) { problems.push(no); continue; }
		}
		for (const x of tiesBetween(s, a, b)) x.warmth = Math.max(-5, Math.min(5, x.warmth + step(t.warmth, 3)));
	}
	return problems;
}

/** Everyone is a year older. */
export function ageAll(s: LifeState): void {
	for (const p of s.people) p.age += 1;
}

/** Who the day puts on the spot: those who have waited longest, one or two of them. */
export function pickTargets(s: LifeState, n: number): string[] {
	const ps = activePlayers(s);
	const count = ps.length >= 4 ? 2 : 1;
	return [...ps].sort((x, y) => (s.featured[x.id] ?? 0) - (s.featured[y.id] ?? 0) || (x.id < y.id ? -1 : 1)).slice(0, count).map((p) => ((s.featured[p.id] = n), p.id));
}

/** Every third day is put to the whole group as a vote. */
export const isVoteDay = (n: number): boolean => n % 3 === 0;

/** An answer to a list of options: a letter, a number, or the option's own words. */
export function matchOption(text: string, options: readonly string[]): string | null {
	const t = text.trim().toLowerCase().replace(/[.!)]+$/, '');
	if (/^[a-z]$/.test(t)) return options[t.charCodeAt(0) - 97] ?? null;
	if (/^\d{1,2}$/.test(t)) return options[Number(t) - 1] ?? null;
	if (t.length < 2) return null;
	return options.find((o) => o.toLowerCase() === t) ?? options.find((o) => o.toLowerCase().startsWith(t)) ?? null;
}

/** Whole words only: "ex" ruled out does not catch "next". */
export function touchesLine(text: string, lines: readonly string[]): string | null {
	const words = (x: string) => ` ${x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
	const t = words(text);
	return lines.find((l) => words(l).trim() && t.includes(words(l))) ?? null;
}

const WARMTH = (w: number): string => (w <= -4 ? 'not speaking' : w <= -1 ? 'frosty' : w <= 1 ? 'so-so' : w <= 3 ? 'warm' : 'thick as thieves');

export function tieLine(s: LifeState, t: Tie): string {
	const [a, b] = [nameOf(s, t.a), nameOf(s, t.b)];
	switch (t.kind) {
		case 'parent': return `${a} is ${b}'s parent`;
		case 'landlord': return `${a} is ${b}'s landlord`;
		case 'sibling': return `${a} and ${b} are siblings`;
		case 'spouse': return `${a} and ${b} are married`;
		case 'partner': return `${a} and ${b} are together`;
		case 'ex': return `${a} and ${b} used to be together`;
		case 'friend': return `${a} and ${b} are friends`;
		case 'rival': return `${a} and ${b} are rivals`;
		case 'colleague': return `${a} and ${b} work together`;
		case 'neighbour': return `${a} and ${b} are neighbours`;
	}
}

/** "Who's who", for the group: nobody's secret is in it. */
export function whoIsWho(s: LifeState): string {
	const players = s.people.filter((p) => p.player && p.active);
	const others = s.people.filter((p) => !p.player && p.active);
	const live = s.ties.filter((t) => personOf(s, t.a)?.active && personOf(s, t.b)?.active);
	return [
		`*${s.town}: who's who*`,
		players.map((p) => `*${p.name}*, ${p.age}, ${p.job}`).join('\n'),
		others.length ? `_Also in town:_ ${others.map((p) => `${p.name} (${p.age < 16 ? `aged ${p.age}` : p.job})`).join(', ')}` : '',
		live.map((t) => `• ${tieLine(s, t)} (${WARMTH(t.warmth)})`).join('\n'),
	].filter(Boolean).join('\n\n');
}

export function lifeCard(s: LifeState, id: string): string {
	const p = personOf(s, id);
	if (!p) return 'You are not in town yet.';
	const bar = (n: number) => '▓'.repeat(Math.round(n / 2)) + '░'.repeat(5 - Math.round(n / 2));
	const leans: string[] = [];
	const say: Record<Tendency, [string, string]> = { risk: ['careful', 'a gambler'], loyalty: ['out for yourself', 'loyal'], generosity: ['tight', 'generous'], chaos: ['steady', 'chaos'] };
	for (const k of TENDENCIES) if (Math.abs(p.tend[k]) >= 2) leans.push(say[k][p.tend[k] > 0 ? 1 : 0]);
	const mine = s.ties.filter((t) => (t.a === id || t.b === id) && personOf(s, t.a)?.active && personOf(s, t.b)?.active);
	return [
		`*${p.name}*, ${p.age}, ${p.job}`,
		p.home ? `Lives: ${p.home}` : '',
		`Money ${bar(p.money)}  Mood ${bar(p.mood)}`,
		p.want ? `Wants: ${p.want}` : '',
		leans.length ? `The town thinks you are: ${leans.join(', ')}` : '',
		mine.length ? mine.map((t) => `• ${tieLine(s, t)} (${WARMTH(t.warmth)})`).join('\n') : '',
	].filter(Boolean).join('\n');
}
