/**
 * "Chime in when useful" for a WhatsApp group: one cheap, fast call that says
 * whether jkai, unaddressed, has something clearly worth adding.
 *
 * Runs on the chat context router's workload — a fast non-reasoning model,
 * the same shape of yes/no-ish call — and is biased hard towards NO: a group
 * assistant that speaks too often is worse than one that waits to be asked.
 * Any failure is a NO. The bridge also enforces a cooldown after a chime-in.
 * Costs are tagged 'context-router' — the workload whose model it runs on.
 */
import { getLLMClient } from '$lib/llm/client';
import { withActivity } from '$lib/context/activity';
import { resolveContextRouterModel, resolveWhatsAppGroupModel } from '$lib/server/models/workload-settings';
import { thinkingRequestParams } from '$lib/models/thinking';

const TIMEOUT_MS = 8_000;

const FOLLOW_ON_SYSTEM = [
	'jkai, an AI assistant in a WhatsApp group, spoke a moment ago. Someone else has now written.',
	'Is the latest message clearly people talking among themselves, and NOT meant for jkai?',
	'Answer NO if it might be for jkai: a question, a reply or reaction to what jkai said, a follow-up, or anything addressed to the group as a whole.',
	'Answer YES only when it is plainly aimed at another person or is chat jkai has no part in.',
	'Reply with exactly YES or NO.',
].join('\n');

const SYSTEM = [
	'You decide whether jkai, an AI assistant sitting in a WhatsApp group, should reply to the latest message WITHOUT being asked.',
	'Answer YES when the latest message is plainly spoken to jkai even without its name (a greeting to it, "you there?", "you good?").',
	'Answer YES when the latest message asks a factual question nobody has answered, or asks for help jkai could clearly give (looking something up, a quick calculation, a fact check), and a reply would be welcome.',
	'Answer NO for chat, jokes, plans between people, personal or emotional conversation, anything already answered, and whenever in doubt.',
	'Reply with exactly YES or NO.',
].join('\n');

export async function shouldChimeIn(
	recent: ReadonlyArray<{ role: string; content: string }>,
	/**
	 * `groupModel`: run on the group engine's own route (OpenRouter only,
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
