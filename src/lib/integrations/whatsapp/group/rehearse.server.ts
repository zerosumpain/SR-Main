/**
 * What jkai would say to a message, on settings that may not be saved yet.
 * Nothing is sent to WhatsApp and nothing is kept: same composer, same model
 * route and same guard as a real reply, minus the web search.
 */
import { composeTurn, type ComposeGroup } from './compose';
import { parseAction } from './action';
import { buildSystemPrompt, replyUserMessage } from './prompt';
import { checkOutbound, GUARD_REASONS } from './guard';
import { groupCompletion } from './llm.server';
import type { RecallAgreement, RecallEpisode, RecallNote, RecallRow } from './recall';

export interface Rehearsal {
	messages: string[];
	react: string | null;
	poll: string | null;
	/** It would look this up first. */
	search: string | null;
	/** Why the guard would have stopped it, in words. */
	stopped: string[];
}

export async function rehearse(input: {
	group: ComposeGroup;
	rows: readonly (RecallRow & { kind: string })[];
	sources: { notes: readonly RecallNote[]; agreements: readonly RecallAgreement[]; episodes: readonly RecallEpisode[] };
	speaker: string;
	text: string;
}): Promise<Rehearsal> {
	const now = new Date();
	const rows = [...input.rows, { role: 'member', speaker: input.speaker, content: input.text, kind: 'text', createdAt: now }];
	const c = composeTurn({ group: input.group, rows, sources: input.sources, now });
	const user = replyUserMessage(rows, input.speaker, { now, hours: c.tuning.liveHours, prompts: c.tuning.prompts });
	const raw = await groupCompletion(buildSystemPrompt(c.prompt, { canSearch: true }), user, { maxTokens: 1500, thinking: c.tuning.thinking });
	const a = parseAction(raw, c.settings, { canSearch: true });
	const messages = [a.reply, ...(a.more ?? [])].filter((m): m is string => !!m);
	const v = checkOutbound([...messages, a.poll?.question ?? ''].join('\n'), c.guard);
	return { messages, react: a.react, poll: a.poll ? `${a.poll.question} (${a.poll.options.join(' / ')})` : null, search: messages.length ? null : a.search, stopped: v.ok ? [] : v.reasons.map((r) => GUARD_REASONS[r]) };
}
