/**
 * Reading what the model asked to do, and the group's own commands. PURE.
 */
import { hasFeature, type GroupEngineSettings } from './settings';
import { isNeedId, type NeedId } from './tuning';
import { templateDefault } from './templates';

export interface EngineAction {
	reply: string | null;
	/** Further messages sent straight after the reply, each its own WhatsApp message (at most two). */
	more?: string[];
	react: string | null;
	poll: { question: string; options: string[]; multi: boolean } | null;
	search: string | null;
	/** The need the model read in the conversation (voice by need), when it named a known one. */
	need?: NeedId | null;
}

/** How many messages may follow a reply in one turn. */
export const MAX_FOLLOW_UPS = 2;

const NONE: EngineAction = { reply: null, react: null, poll: null, search: null, need: null };

/** One emoji (a grapheme with an emoji in it), else null. */
export function cleanEmoji(v: unknown): string | null {
	if (typeof v !== 'string') return null;
	const t = v.trim();
	if (!t || t.length > 16) return null;
	const seg = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(t)];
	if (seg.length !== 1) return null;
	return /\p{Extended_Pictographic}/u.test(t) ? t : null;
}

function str(v: unknown, max: number): string | null {
	return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
}

/**
 * The model's JSON, read leniently and cut to what this group allows. Text
 * that is not JSON at all is taken as the reply (a model that forgot the
 * format still speaks, rather than going silent).
 */
export function parseAction(raw: string, s: Pick<GroupEngineSettings, 'featuresOff'>, opts: { canSearch: boolean }): EngineAction {
	const text = (raw ?? '').trim();
	if (!text) return NONE;
	const m = text.match(/\{[\s\S]*\}/);
	let j: Record<string, unknown> | null = null;
	if (m) {
		try {
			j = JSON.parse(m[0]) as Record<string, unknown>;
		} catch {
			j = null;
		}
	}
	if (!j) {
		// Not JSON: a bare reply, unless it looks like broken JSON (never send that).
		return text.startsWith('{') || text.startsWith('```') ? NONE : { ...NONE, reply: text.slice(0, 4000) };
	}
	const reply = str(j.reply, 4000);
	// Follow-ups only ever trail a reply; a model that put them first still speaks.
	const extra = (Array.isArray(j.more) ? j.more : []).map((m) => str(m, 2000)).filter((m): m is string => !!m).slice(0, MAX_FOLLOW_UPS);
	const more = reply ? extra : extra.slice(1);
	const react = hasFeature(s, 'reactions') ? cleanEmoji(j.react) : null;
	let poll: EngineAction['poll'] = null;
	if (hasFeature(s, 'polls') && j.poll && typeof j.poll === 'object') {
		const p = j.poll as Record<string, unknown>;
		const question = str(p.question, 255);
		const options = Array.isArray(p.options)
			? [...new Set(p.options.map((o) => str(o, 100)).filter((o): o is string => !!o))].slice(0, 12)
			: [];
		if (question && options.length >= 2) poll = { question, options, multi: p.multi === true };
	}
	const search = opts.canSearch && hasFeature(s, 'search') ? str(j.search, 200) : null;
	const need = isNeedId(j.need) ? j.need : null;
	return { reply: reply ?? extra[0] ?? null, ...(more.length ? { more } : {}), react, poll, search, need };
}

export type GroupCommand = 'mute' | 'unmute' | 'stop-unprompted' | 'start-unprompted';

/**
 * The group's own controls, said in the chat: "jkai quiet" (a day's silence
 * unless addressed), "jkai you can talk", "jkai stop nudging", "jkai nudge
 * again". Only when the message starts by naming jkai — never a guess.
 */
export function parseCommand(text: string, names: readonly string[] = ['jkai']): GroupCommand | null {
	const t = (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
	const name = names.map((n) => n.toLowerCase()).find((n) => t === n || t.startsWith(`${n} `));
	if (!name) return null;
	const rest = t.slice(name.length).trim();
	if (/^(be |go |stay )?(quiet|shush|shut up|pipe down|hush|zip it)( for (a|the) day| today)?$/.test(rest)) return 'mute';
	if (/^(you can talk( again)?|unmute|you can speak( again)?|come back)$/.test(rest)) return 'unmute';
	if (/^(stop|no more) (nudging|nudges|reminders|reminding us|prompting)( us)?$/.test(rest)) return 'stop-unprompted';
	if (/^(start|you can) (nudging|nudge|remind)( us)?( again)?$/.test(rest) || /^nudge (us )?again$/.test(rest)) return 'start-unprompted';
	return null;
}

/** Which template answers each command (./templates; a group may reword them). */
export const COMMAND_TEMPLATE: Record<GroupCommand, string> = {
	mute: 'cmd_mute',
	unmute: 'cmd_unmute',
	'stop-unprompted': 'cmd_stop',
	'start-unprompted': 'cmd_start',
};

/** The default answers. */
export const COMMAND_REPLY: Record<GroupCommand, string> = {
	mute: templateDefault('cmd_mute'),
	unmute: templateDefault('cmd_unmute'),
	'stop-unprompted': templateDefault('cmd_stop'),
	'start-unprompted': templateDefault('cmd_start'),
};
