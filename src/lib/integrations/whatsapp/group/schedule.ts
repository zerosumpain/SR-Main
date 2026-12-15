/**
 * When the group engine may speak unprompted, and about what. PURE: the
 * scheduler gathers the facts, this decides.
 *
 * - Agreement reminders: an unsettled agreement about a week out (once), and
 *   on the morning of the day (once). They do not count against the budget,
 *   but respect quiet hours, mute and the group's `nudges` switch.
 * - Everything else (starters, awards, recaps) spends from the weekly budget,
 *   `unpromptedPerWeek`, and backs off: two unanswered in a row double the
 *   minimum gap between them.
 */
import { hasFeature, type GroupEngineSettings } from './settings';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface NudgeRecord {
	kind: string;
	refId: string | null;
	sentAt: Date;
	answeredAt: Date | null;
}

export interface AgreementFact {
	id: string;
	status: string;
	dueAt: Date | null;
	open: string;
	lastNudgedAt: Date | null;
	nudges: number;
}

export interface ScheduleFacts {
	now: Date;
	settings: GroupEngineSettings;
	enabled: boolean;
	readOnly: boolean;
	/** Last message from a member (not jkai). */
	lastMemberAt: Date | null;
	/** Last message of any kind. */
	lastMessageAt: Date | null;
	/** Unprompted messages in the last 30 days, newest first. */
	nudges: readonly NudgeRecord[];
	agreements: readonly AgreementFact[];
	/** Episodes written in the last 7 days. */
	episodesThisWeek: number;
}

export type Unprompted =
	| { kind: 'agreement'; agreementId: string; when: 'week' | 'day' }
	| { kind: 'starter' }
	| { kind: 'awards' }
	| { kind: 'recap' };

/** The hour in the UK, 0–23. */
export function londonHour(d: Date): number {
	return Number(d.toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false })) % 24;
}

function londonDay(d: Date): string {
	return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
}

function londonWeekday(d: Date): number {
	const w = d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short' });
	return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w);
}

/** Inside the quiet hours (start inclusive, end exclusive; may wrap midnight). */
export function inQuietHours(now: Date, start: number, end: number): boolean {
	if (start === end) return false;
	const h = londonHour(now);
	return start < end ? h >= start && h < end : h >= start || h < end;
}

/** Budgeted messages sent in the last 7 days. */
export function budgetUsed(nudges: readonly NudgeRecord[], now: Date): number {
	return nudges.filter((n) => n.kind !== 'agreement' && now.getTime() - n.sentAt.getTime() < 7 * DAY).length;
}

/**
 * The minimum gap before the next budgeted message: the week spread over the
 * budget, doubled for each unanswered message in a row beyond the first.
 */
export function minGapMs(nudges: readonly NudgeRecord[], perWeek: number): number {
	const base = perWeek > 0 ? (7 * DAY) / perWeek : Infinity;
	let unanswered = 0;
	for (const n of nudges.filter((x) => x.kind !== 'agreement')) {
		if (n.answeredAt) break;
		unanswered++;
	}
	return unanswered >= 2 ? base * 2 ** (unanswered - 1) : base;
}

/** What, if anything, to send now. At most one thing per tick. */
export function decideUnprompted(f: ScheduleFacts): Unprompted | null {
	const s = f.settings;
	const now = f.now.getTime();
	if (!f.enabled || f.readOnly || s.unpromptedPaused) return null;
	if (s.mutedUntil && s.mutedUntil.getTime() > now) return null;
	if (inQuietHours(f.now, s.quietStart, s.quietEnd)) return null;
	// Never talk over a live conversation.
	if (f.lastMessageAt && now - f.lastMessageAt.getTime() < 2 * HOUR) return null;

	// 1. Agreement reminders (not budgeted).
	if (s.nudges) {
		for (const a of f.agreements) {
			if (!a.dueAt || (a.status !== 'open' && a.status !== 'settled')) continue;
			const until = a.dueAt.getTime() - now;
			if (until <= 0) continue;
			const sameDay = londonDay(a.dueAt) === londonDay(f.now);
			const nudgedToday = a.lastNudgedAt && londonDay(a.lastNudgedAt) === londonDay(f.now);
			if (sameDay && !nudgedToday && londonHour(f.now) < 12) return { kind: 'agreement', agreementId: a.id, when: 'day' };
			// A week out, only while something is still open, once.
			if (a.status === 'open' && a.open && until <= 7 * DAY && until > 2 * DAY && a.nudges === 0) {
				return { kind: 'agreement', agreementId: a.id, when: 'week' };
			}
		}
	}

	// 2. Budgeted messages.
	if (s.unpromptedPerWeek <= 0) return null;
	if (budgetUsed(f.nudges, f.now) >= s.unpromptedPerWeek) return null;
	const lastBudgeted = f.nudges.find((n) => n.kind !== 'agreement');
	if (lastBudgeted && now - lastBudgeted.sentAt.getTime() < minGapMs(f.nudges, s.unpromptedPerWeek)) return null;
	const hour = londonHour(f.now);
	// Daytime only for these: late morning to early evening.
	if (hour < 10 || hour >= 20) return null;

	const sentThisMonth = (kind: string) =>
		f.nudges.some((n) => n.kind === kind && londonDay(n.sentAt).slice(0, 7) === londonDay(f.now).slice(0, 7));
	const sentThisWeek = (kind: string) => f.nudges.some((n) => n.kind === kind && now - n.sentAt.getTime() < 6 * DAY);

	const dayOfMonth = Number(londonDay(f.now).slice(8, 10));
	if (hasFeature(s, 'awards') && londonWeekday(f.now) === 0 && dayOfMonth <= 7 && !sentThisMonth('awards') && f.lastMemberAt) {
		return { kind: 'awards' };
	}
	if (hasFeature(s, 'recaps') && londonWeekday(f.now) === 0 && f.episodesThisWeek >= 2 && !sentThisWeek('recap')) {
		return { kind: 'recap' };
	}
	if (hasFeature(s, 'starters') && f.lastMemberAt && now - f.lastMemberAt.getTime() >= 3 * DAY) {
		return { kind: 'starter' };
	}
	return null;
}

const LULL_MS = 45 * 60_000;
const MIN_STRETCH_MEMBER_MESSAGES = 6;

/**
 * Split the messages since the last diary entry into finished stretches of
 * conversation: each ends at a lull (45 minutes quiet) once it holds at least
 * six members' messages. Short bursts are carried into the next stretch rather
 * than lost. The stretch still going (no lull yet) is not returned.
 */
export function splitStretches<T extends { role: string; createdAt: Date }>(rows: readonly T[], now: Date): T[][] {
	const out: T[][] = [];
	let cur: T[] = [];
	for (let i = 0; i < rows.length; i++) {
		cur.push(rows[i]);
		const nextAt = i + 1 < rows.length ? rows[i + 1].createdAt.getTime() : now.getTime();
		const lull = nextAt - rows[i].createdAt.getTime() >= LULL_MS;
		if (lull && cur.filter((r) => r.role === 'member').length >= MIN_STRETCH_MEMBER_MESSAGES) {
			out.push(cur);
			cur = [];
		}
	}
	return out;
}
