/**
 * "Chime in when useful" for a WhatsApp group: one cheap, fast call that says
 * whether jkai, unaddressed, has something clearly worth adding.
 *
 * For a group it runs on the group engine's own model route and leans YES:
 * a message that could be meant for jkai, or is about it, gets a reply without
 * its name; only people plainly talking to each other are left alone.
 * Any failure is a NO. The bridge also enforces a cooldown after a chime-in.
 */
import { getLLMClient } from '$lib/llm/client';
import { withActivity } from '$lib/context/activity';
import { resolveContextRouterModel, resolveWhatsAppGroupModel } from '$lib/server/models/workload-settings';
import { thinkingRequestParams } from '$lib/models/thinking';
import { groupCompletion } from './group/llm.server';

const TIMEOUT_MS = 8_000;

const FOLLOW_ON_SYSTEM = [
	'jkai, an AI assistant in a WhatsApp group, spoke a moment ago. Someone else has now written.',
	'Is the latest message clearly people talking among themselves, and NOT meant for jkai?',
	'Answer NO if it might be for jkai: a question, a reply or reaction to what jkai said, a follow-up, more on the subject it was just talking about, or anything addressed to the group as a whole.',
	'Answer YES only when it is plainly aimed at another person or is chat jkai has no part in.',
	'Reply with exactly YES or NO.',
].join('\n');

const SYSTEM = [
	'You decide whether jkai, an AI assistant who is a member of a WhatsApp group, should reply to the latest message even though nobody used its name.',
	'Answer YES when the latest message is, or could reasonably be, meant for jkai or about jkai: speaking to it without its name ("you there?", "go on then", a dare or a challenge), talking about it ("he\'s gone quiet", "the bot is broken", "I\'ve killed him"), reacting to something it said or to its silence, or carrying on a thread it was part of.',
	'Answer YES when the latest message asks the group a question, asks for a fact, an opinion or help, or shares something with the group that a friend would respond to: news, a photo, a plan, a memory, an opinion.',
	'Answer NO only when the message is plainly one person talking to another person (named, or clearly answering them) about something jkai has no part in, or is a bare acknowledgement that needs no answer ("ok", "lol", "night").',
	'Reply with exactly YES or NO.',
].join('\n');

export async function shouldChimeIn(
	recent: ReadonlyArray<{ role: string; content: string }>,
	/**
	 * `groupModel`: run on the group engine's own route (./group/llm.server,
	 * booked to 'whatsapp-group'), so a group's words never reach a Codex agent
	 * even if the context router is pinned to one.
	 */
	opts: { followOn?: boolean; groupModel?: boolean } = {},
): Promise<boolean> {
	if (!recent.length) return false;
	const transcript = recent
		.map((m) => (m.role === 'assistant' ? `[jkai]: ${m.content}` : m.content))
		.join('\n')
		.slice(-4000);
	const system = opts.followOn ? FOLLOW_ON_SYSTEM : SYSTEM;
	const user = `Recent messages, oldest first. The last one is the latest.\n\n${transcript}`;
	if (opts.groupModel) {
		// The group engine's own route (Haiku through Anthropic when keyed, else OpenRouter): never a Codex agent.
		try {
			const content = await groupCompletion(system, user, { maxTokens: 8, temperature: 0, timeoutMs: TIMEOUT_MS, thinking: 'off' });
			return opts.followOn ? !/^\s*yes\b/i.test(content) : /^\s*yes\b/i.test(content);
		} catch (err) {
			console.warn('[whatsapp] chime-in check failed, staying quiet:', err instanceof Error ? err.message : err);
			return false;
		}
	}
	try {
		const ctx = opts.groupModel ? await resolveWhatsAppGroupModel() : await resolveContextRouterModel();
		if (opts.groupModel && ctx.provider !== 'openrouter') return false;
		const { client, model } = await getLLMClient(ctx);
		const call = () =>
			client.chat.completions.create(
				{
					model,
					messages: [
						{ role: 'system', content: opts.followOn ? FOLLOW_ON_SYSTEM : SYSTEM },
						{ role: 'user', content: `Recent messages, oldest first. The last one is the latest.\n\n${transcript}` },
					],
					temperature: 0,
					max_tokens: 5,
					...thinkingRequestParams(ctx.provider, 'off', ctx.modelId),
				} as Parameters<typeof client.chat.completions.create>[0],
				{ signal: AbortSignal.timeout(TIMEOUT_MS) },
			);
		// Booked to the workload whose model ran it (literal tags, as the registry test requires).
		const res = opts.groupModel ? await withActivity('whatsapp-group', call) : await withActivity('context-router', call);
		const content = (res as { choices?: Array<{ message?: { content?: string | null } }> }).choices?.[0]?.message?.content ?? '';
		// Follow-on asks the inverse ("clearly not for jkai?"): reply unless YES.
		if (opts.followOn) return !/^\s*yes\b/i.test(content);
		return /^\s*yes\b/i.test(content);
	} catch (err) {
		console.warn('[whatsapp] chime-in check failed, staying quiet:', err instanceof Error ? err.message : err);
		return false;
	}
}
