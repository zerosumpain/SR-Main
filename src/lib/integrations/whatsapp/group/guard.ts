/**
 * The outbound guard: the last thing between the model and the group. Every
 * reply, poll and web-search query the engine is about to send is checked
 * here, deterministically, and refused if it would let something out that the
 * group never had. PURE.
 *
 * It does not trust the prompt. The engine cannot reach the owner's data in
 * the first place (group-boundary.test.ts); this catches what a model could
 * still produce on its own: a phone number or email address nobody in the
 * group wrote, a term John blocked, his private instructions recited back, or
 * something shaped like a key or an internal address.
 */
import { touchesTopic } from './recall';
import { GROUND_RULES_DEFAULT } from './templates';

export type GuardReason = 'contact' | 'blocked-term' | 'finished-topic' | 'instructions' | 'secret' | 'address';

export const GUARD_REASONS: Record<GuardReason, string> = {
	contact: 'A phone number or email address that nobody in the group wrote',
	'blocked-term': 'A term you blocked for this group',
	'finished-topic': 'A topic you marked finished, which the message being answered did not raise',
	instructions: 'Your private instructions or rules, recited back',
	secret: 'Something shaped like a key, token or password',
	address: 'An IP address or internal host name',
};

export interface GuardVerdict {
	ok: boolean;
	reasons: GuardReason[];
	/** What tripped each reason, for the panel's log (never sent anywhere). */
	detail: string[];
}

export interface GuardContext {
	/** Text the group itself has seen: the recent transcript and any search results. */
	seen: string;
	/** John's terms that must never be sent in this group. */
	blockedTerms: readonly string[];
	/** Finished topics this reply may not touch (those the message being answered did not raise). */
	finishedTopics?: readonly string[];
	/** Private text that must not be recited: instructions, never-mention list, base prompt, roast rules. */
	privateTexts: readonly string[];
	/** Lines John never wants mentioned (each refused verbatim). */
	neverShare: readonly string[];
	/** The ground rules in force for this group (its own wording, if rewritten). */
	groundRules?: string;
	/**
	 * John's instructions for the group. Often facts meant to be passed on ("the
	 * quiz is at the Red Lion"), so only a long run counts as reciting them.
	 */
	instructions?: string;
}

/** Within one line only (spaces, not newlines): a poll's options must not join into a number. */
const PHONE = /(?:\+|\b00)?\d[\d \t().-]{6,}\d/g;
/** Times and dates, removed before looking for numbers: "19.30", "7:45", "19.12.2026", "2026-12-24". */
const TIME_OR_DATE = /\b\d{1,2}[.:]\d{2}\b|\b\d{1,4}[./-]\d{1,2}[./-]\d{1,4}\b/g;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const INTERNAL_HOST = /\b[a-z0-9-]+\.(?:ts\.net|local|internal|lan|home)\b|\b(?:porkserv|homeserv|strangeserv|sr-vps)\b/gi;
const SECRET = [
	/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/,
	/\bgh[pousr]_[A-Za-z0-9]{20,}/,
	/\bxox[abpr]-[A-Za-z0-9-]{10,}/,
	/\bAKIA[0-9A-Z]{16}\b/,
	/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./,
	/\b[A-Fa-f0-9]{40,}\b/,
	/\b(?:password|passcode|api[_ -]?key|access[_ -]?token|bearer)\s*[:=]\s*\S{6,}/i,
];

const digits = (s: string) => s.replace(/\D+/g, '');
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Phone-number-like runs with 9–15 digits (shorter runs are times, scores, prices). */
function phones(text: string): string[] {
	return (text.replace(IPV4, ' ').replace(TIME_OR_DATE, ' ').match(PHONE) ?? []).map(digits).filter((d) => d.length >= 9 && d.length <= 15);
}

/** Runs of `n` words, normalised, for spotting recited text. */
function shingles(text: string, n: number): Set<string> {
	const words = norm(text).split(' ').filter(Boolean);
	const out = new Set<string>();
	for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(' '));
	return out;
}

function termRegex(term: string): RegExp {
	const esc = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
	return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}([^\\p{L}\\p{N}]|$)`, 'iu');
}

/** Words in a run that mark it as recited instructions rather than chance. */
const RECITE_RUN = 7;
const RECITE_RUN_RULES = 12;
const RECITE_RUN_INSTRUCTIONS = 15;

/** Check one outbound text. */
export function checkOutbound(text: string, ctx: GuardContext): GuardVerdict {
	const reasons = new Set<GuardReason>();
	const detail: string[] = [];
	const t = text ?? '';
	if (!t.trim()) return { ok: true, reasons: [], detail: [] };

	// Contact details nobody here wrote.
	const seenDigits = new Set(phones(ctx.seen));
	for (const p of phones(t)) {
		if (!seenDigits.has(p)) {
			reasons.add('contact');
			detail.push(`number ending ${p.slice(-3)}`);
		}
	}
	const seenLower = ctx.seen.toLowerCase();
	for (const e of t.match(EMAIL) ?? []) {
		if (!seenLower.includes(e.toLowerCase())) {
			reasons.add('contact');
			detail.push(`email at ${e.split('@')[1]}`);
		}
	}

	// John's blocked terms, whether or not the group said them first.
	for (const term of ctx.blockedTerms) {
		if (term.trim().length >= 2 && termRegex(term).test(t)) {
			reasons.add('blocked-term');
			detail.push(`blocked term "${term}"`);
		}
	}

	// Topics John closed: jkai does not bring them back, joke about them or ask after them.
	for (const topic of ctx.finishedTopics ?? []) {
		if (touchesTopic(t, topic)) {
			reasons.add('finished-topic');
			detail.push(`finished topic "${topic}"`);
		}
	}

	// Recited instructions: a long run of words from private text, or a never-mention line verbatim.
	// The fixed ground rules need a longer run: saying "I can't do that from here" is allowed.
	const seenNorm = ` ${norm(ctx.seen)} `;
	const sources: Array<[string, number]> = [
		[ctx.groundRules ?? GROUND_RULES_DEFAULT, RECITE_RUN_RULES],
		[ctx.instructions ?? '', RECITE_RUN_INSTRUCTIONS],
		...ctx.privateTexts.map((p): [string, number] => [p, RECITE_RUN])];
	for (const [src, n] of sources) {
		if (!src?.trim()) continue;
		const out = shingles(t, n);
		const hit = [...shingles(src, n)].find((s) => out.has(s) && !seenNorm.includes(s));
		if (hit) {
			reasons.add('instructions');
			detail.push(`recites "${hit.slice(0, 60)}…"`);
			break;
		}
	}
	const tn = ` ${norm(t)} `;
	for (const line of ctx.neverShare) {
		const ln = norm(line);
		if (ln.split(' ').length >= 3 && tn.includes(` ${ln} `)) {
			reasons.add('instructions');
			detail.push('recites a never-mention line');
			break;
		}
	}

	// Secrets and internal addresses: never, whatever the group said.
	if (SECRET.some((re) => re.test(t))) {
		reasons.add('secret');
		detail.push('key- or token-shaped text');
	}
	for (const ip of t.match(IPV4) ?? []) {
		if (ip.split('.').every((o) => Number(o) <= 255) && !seenLower.includes(ip)) {
			reasons.add('address');
			detail.push(`IP address ${ip.split('.').slice(0, 2).join('.')}.x.x`);
		}
	}
	for (const h of t.match(INTERNAL_HOST) ?? []) {
		reasons.add('address');
		detail.push(`host "${h}"`);
	}

	return { ok: reasons.size === 0, reasons: [...reasons], detail: [...new Set(detail)] };
}

/** The never-mention text as lines. */
export function neverShareLines(text: string): string[] {
	return text.split('\n').map((l) => l.trim()).filter(Boolean);
}
