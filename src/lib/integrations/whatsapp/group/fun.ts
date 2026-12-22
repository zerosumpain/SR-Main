/**
 * The group engine's lighter material, worked out from the group's own chat
 * and diary. PURE: the engine gathers the rows, these decide.
 *
 * - Weekly superlatives: counted from the week's messages, so the numbers are
 *   real before the model writes them up.
 * - On this day: a diary entry from exactly a month or a year ago.
 * - Topical hooks: which of the group's interests to look up next.
 * - Games: whether someone asked for one, or one is under way.
 */

const DAY = 86_400_000;

export interface FunRow {
	role: string;
	speaker: string;
	content: string;
	createdAt: Date;
	kind?: string;
	meta?: unknown;
}

function londonDay(d: Date): string {
	return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
}

function londonHour(d: Date): number {
	return Number(d.toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false })) % 24;
}

// ── weekly superlatives ─────────────────────────────────────────────────

const LAUGH = /\b(ha(ha)+|lol|lmao|rofl)\b|😂|🤣/i;
/** Silence before a message that makes it the one that got the chat going again. */
const REVIVE_GAP = 3 * 3_600_000;

function tally(rows: readonly FunRow[], test: (r: FunRow) => boolean): Array<[string, number]> {
	const n = new Map<string, number>();
	for (const r of rows) if (test(r)) n.set(r.speaker, (n.get(r.speaker) ?? 0) + 1);
	return [...n.entries()].sort((a, b) => b[1] - a[1]);
}

/** The leader, when there is a clear one with at least `min`. */
function leader(t: Array<[string, number]>, min: number): [string, number] | null {
	const [first, second] = t;
	if (!first || first[1] < min || (second && second[1] === first[1])) return null;
	return first;
}

/**
 * This week's superlatives, one line each, from members' messages in the last
 * seven days. Null when the week was too quiet to make anything of (fewer than
 * three categories with a clear winner).
 */
export function weekSuperlatives(rows: readonly FunRow[], now: Date): string[] | null {
	const since = now.getTime() - 7 * DAY;
	const week = rows.filter((r) => r.role === 'member' && r.kind !== 'reaction' && r.speaker && r.createdAt.getTime() >= since && r.createdAt.getTime() <= now.getTime());
	if (week.length < 20 || new Set(week.map((r) => r.speaker)).size < 2) return null;
	const out: string[] = [];
	const add = (label: string, l: [string, number] | null, unit: string) => {
		if (l) out.push(`${label}: ${l[0]} (${l[1]} ${unit})`);
	};
	const most = tally(week, () => true);
	add('Most messages', leader(most, 5), 'messages');
	add('Night owl, messages between midnight and 5am', leader(tally(week, (r) => londonHour(r.createdAt) < 5), 2), 'late-night messages');
	add('Voice notes', leader(tally(week, (r) => r.content.includes('[voice note]')), 2), 'voice notes');
	add('Photos and videos', leader(tally(week, (r) => /^(?:\(replying to .*\) )?\[(?:image|video)[\]:]/.test(r.content)), 3), 'photos and videos');
	add('Questions asked', leader(tally(week, (r) => r.content.trim().endsWith('?')), 4), 'questions');
	add('Laughter', leader(tally(week, (r) => LAUGH.test(r.content)), 4), 'laughs');
	const revived = new Set(week.filter((r, i) => i > 0 && r.createdAt.getTime() - week[i - 1].createdAt.getTime() >= REVIVE_GAP));
	add('Got the chat going again after a quiet spell', leader(tally(week, (r) => revived.has(r)), 2), 'times');
	const longest = [...week].filter((r) => !r.content.startsWith('[')).sort((a, b) => b.content.length - a.content.length)[0];
	if (longest && longest.content.length >= 280) out.push(`Longest message: ${longest.speaker} (${longest.content.split(/\s+/).length} words in one go)`);
	if (most.length >= 3) {
		const quiet = most[most.length - 1];
		if (quiet[1] <= 2 && most[most.length - 2][1] > quiet[1]) out.push(`Fewest words, most mystery: ${quiet[0]} (${quiet[1]} message${quiet[1] === 1 ? '' : 's'})`);
	}
	return out.length >= 3 ? out : null;
}

// ── on this day ─────────────────────────────────────────────────────────

export interface FunEpisode {
	endedAt: Date;
	summary: string;
	topics: string[];
	highlights?: string[];
}

/** The UK dates exactly a year and a month before `now` (a month that lacks the day is skipped). */
export function anniversaryDays(now: Date): Array<{ ago: 'a year ago' | 'a month ago'; day: string }> {
	const [y, m, d] = londonDay(now).split('-').map(Number);
	const out: Array<{ ago: 'a year ago' | 'a month ago'; day: string }> = [];
	const fmt = (yy: number, mm: number, dd: number) => `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
	const exists = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).getUTCDate() === dd;
	if (exists(y - 1, m, d)) out.push({ ago: 'a year ago', day: fmt(y - 1, m, d) });
	const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
	if (exists(py, pm, d)) out.push({ ago: 'a month ago', day: fmt(py, pm, d) });
	return out;
}

/**
 * A diary entry from this day a year or a month ago worth bringing back: a year
 * beats a month, an entry with best moments beats one without, and anything
 * the `skip` test refuses (a finished topic) is left alone.
 */
export function anniversaryEpisode<E extends FunEpisode>(
	episodes: readonly E[],
	now: Date,
	skip: (text: string) => boolean = () => false,
): { episode: E; ago: string } | null {
	for (const { ago, day } of anniversaryDays(now)) {
		const that = episodes
			.filter((e) => londonDay(e.endedAt) === day && !skip(`${e.summary} ${e.topics.join(' ')}`))
			.sort((a, b) => (b.highlights?.length ?? 0) - (a.highlights?.length ?? 0));
		if (that[0] && that[0].highlights?.length) return { episode: that[0], ago };
	}
	return null;
}

// ── topical hooks ───────────────────────────────────────────────────────

/** The interest looked up least recently (never first), or null when there are none. */
export function pickInterest(interests: readonly string[], used: ReadonlyArray<{ refId: string | null; sentAt: Date }>): string | null {
	if (!interests.length) return null;
	const last = (i: string) => Math.max(0, ...used.filter((u) => u.refId?.toLowerCase() === i.toLowerCase()).map((u) => u.sentAt.getTime()));
	return [...interests].sort((a, b) => last(a) - last(b))[0];
}

// ── games ───────────────────────────────────────────────────────────────

const GAME_ASK =
	/\b(quiz|trivia)\b|\bwould you rather\b|\btwo truths\b|\b(play|start|run|do|fancy|want|another)\b[^.?!\n]{0,25}\bgames?\b|\bgame (time|night)\b|\b(next|another) question\b/i;
/** A game that jkai was running this recently is still on. */
const GAME_LIVE_MS = 45 * 60_000;

/** Did the latest member message ask for a game, or is one under way (jkai ran a round in the last 45 minutes)? */
export function gameOn(rows: readonly FunRow[], now: Date): boolean {
	const lastMember = [...rows].reverse().find((r) => r.role === 'member' && r.kind !== 'reaction');
	if (lastMember && GAME_ASK.test(lastMember.content)) return true;
	return rows
		.slice(-8)
		.some((r) => r.role === 'jkai' && now.getTime() - r.createdAt.getTime() <= GAME_LIVE_MS && !!r.meta && (r.meta as { game?: unknown }).game === true);
}
