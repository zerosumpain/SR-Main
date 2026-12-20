/**
 * The group engine's only model call. Through the site's LLM client (the
 * house rule), on the `whatsapp-group` workload, which resolves to OpenRouter
 * models only — never a Codex agent. No tools are offered: the engine reads
 * one JSON object back and does the rest itself.
 */
import { getLLMClient } from '$lib/llm/client';
import { withActivity } from '$lib/context/activity';
import { resolveWhatsAppGroupModel } from '$lib/server/models/workload-settings';
import { thinkingRequestParams, type ThinkingLevel } from '$lib/models/thinking';

/**
 * Room for the thinking itself. Reasoning tokens are spent out of `max_tokens`,
 * so a thinking call sized for its answer alone comes back cut short or empty.
 */
const THINKING_ROOM: Partial<Record<ThinkingLevel, number>> = { low: 2000, medium: 4000, high: 8000 };

export async function groupCompletion(
	system: string,
	user: string,
	opts: { maxTokens: number; temperature?: number; timeoutMs?: number; thinking?: ThinkingLevel },
): Promise<string> {
	const ctx = await resolveWhatsAppGroupModel();
	if (ctx.provider !== 'openrouter') throw new Error('the group engine runs on OpenRouter models only');
	const { client, model } = await getLLMClient(ctx);
	const thinking = opts.thinking ?? 'off';
	const room = THINKING_ROOM[thinking] ?? 0;
	const res = await withActivity('whatsapp-group', () =>
		client.chat.completions.create(
			{
				model,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user },
				],
				temperature: opts.temperature ?? 0.8,
				max_tokens: opts.maxTokens + room,
				...thinkingRequestParams(ctx.provider, thinking, ctx.modelId),
			} as Parameters<typeof client.chat.completions.create>[0],
			{ signal: AbortSignal.timeout(opts.timeoutMs ?? (room ? 150_000 : 60_000)) },
		),
	);
	return (res as { choices?: Array<{ message?: { content?: string | null } }> }).choices?.[0]?.message?.content ?? '';
}
