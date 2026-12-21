/**
 * The group engine's only model call. No tools are offered on either route:
 * the engine reads one JSON object back and does the rest itself.
 *
 * Two routes, both plain model APIs and never a Codex agent (group text is
 * written by people outside the household):
 *  - Anthropic direct, when WHATSAPP_GROUP_ANTHROPIC_API_KEY is set: the
 *    Messages API on that key's own account. The site's LLM client speaks
 *    OpenRouter and Codex only, so this is the one call made with Anthropic's
 *    SDK; it is kept here, behind the same function, and nowhere else.
 *  - OpenRouter, through the site's LLM client on the `whatsapp-group`
 *    workload: the route when no key is set, and the fallback when Anthropic
 *    fails or declines, so one key going down never silences the groups.
 */
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_WHATSAPP_GROUP_ANTHROPIC_MODEL_ID } from '$lib/constants/default-models';
import { getLLMClient } from '$lib/llm/client';
import { getModelCapabilities } from '$lib/server/models/capabilities';
import { withActivity } from '$lib/context/activity';
import { resolveWhatsAppGroupModel } from '$lib/server/models/workload-settings';
import { thinkingRequestParams, type ThinkingLevel } from '$lib/models/thinking';

/**
 * Room for the thinking itself. Reasoning tokens are spent out of `max_tokens`,
 * so a thinking call sized for its answer alone comes back cut short or empty.
 */
const THINKING_ROOM: Partial<Record<ThinkingLevel, number>> = { low: 2000, medium: 4000, high: 8000 };

/** A picture for the model to look at, with a line saying which one it is. */
export interface GroupImage {
	label: string;
	jpeg: Buffer;
}

export interface GroupCompletionOptions {
	images?: readonly GroupImage[];
	/** The call is pointless without its pictures: fail rather than drop them. */
	needsImages?: boolean;
	maxTokens: number;
	temperature?: number;
	timeoutMs?: number;
	thinking?: ThinkingLevel;
}

/** The effort Anthropic is asked for at each thinking level. Off still answers at the lowest effort, without thinking. */
const ANTHROPIC_EFFORT: Record<ThinkingLevel, 'low' | 'medium' | 'high'> = {
	off: 'low',
	minimal: 'low',
	low: 'low',
	medium: 'medium',
	high: 'high',
	xhigh: 'high',
	max: 'high',
};

/**
 * One reply from Anthropic. No sampling parameters: the current models refuse
 * anything but the default, so thinking effort and the prompt are the levers.
 * Throws on a declined request so the caller can take the other route.
 */
async function anthropicCompletion(apiKey: string, system: string, user: string, opts: GroupCompletionOptions): Promise<string> {
	const thinking = opts.thinking ?? 'off';
	const room = THINKING_ROOM[thinking] ?? 0;
	const client = new Anthropic({ apiKey, timeout: opts.timeoutMs ?? (room ? 150_000 : 60_000), maxRetries: 1 });
	const model = process.env.WHATSAPP_GROUP_ANTHROPIC_MODEL?.trim() || DEFAULT_WHATSAPP_GROUP_ANTHROPIC_MODEL_ID;
	const res = await withActivity('whatsapp-group', () =>
		client.messages.create({
			model,
			max_tokens: opts.maxTokens + room,
			system,
			messages: [
				{
					role: 'user',
					content: opts.images?.length
						? [
								...opts.images.flatMap((p) => [
									{ type: 'text' as const, text: p.label },
									{ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: p.jpeg.toString('base64') } },
								]),
								{ type: 'text' as const, text: user },
							]
						: user,
				},
			],
			thinking: thinking === 'off' ? { type: 'disabled' } : { type: 'adaptive' },
			output_config: { effort: ANTHROPIC_EFFORT[thinking] },
		}),
	);
	if (res.stop_reason === 'refusal') throw new Error(`${model} declined the request`);
	let text = '';
	for (const block of res.content) if (block.type === 'text') text += block.text;
	return text;
}

export async function groupCompletion(system: string, user: string, opts: GroupCompletionOptions): Promise<string> {
	const anthropicKey = process.env.WHATSAPP_GROUP_ANTHROPIC_API_KEY?.trim();
	if (anthropicKey) {
		try {
			return await anthropicCompletion(anthropicKey, system, user, opts);
		} catch (err) {
			const status = err instanceof Anthropic.APIError ? ` ${err.status ?? ''}` : '';
			console.warn(`[whatsapp-group] Anthropic route failed${status} (${(err as Error).message}); using OpenRouter for this call`);
		}
	}
	try {
		return await openRouterCompletion(system, user, opts);
	} catch (err) {
		// The transcript still says what each picture shows, so answer from that.
		if (!opts.images?.length || opts.needsImages) throw err;
		console.warn(`[whatsapp-group] call with pictures failed (${(err as Error).message}); trying without them`);
		return groupCompletion(system, user, { ...opts, images: undefined });
	}
}

async function openRouterCompletion(system: string, user: string, opts: GroupCompletionOptions): Promise<string> {
	const ctx = await resolveWhatsAppGroupModel();
	if (ctx.provider !== 'openrouter') throw new Error('the group engine runs on OpenRouter models only');
	const images = getModelCapabilities(ctx).image ? (opts.images ?? []) : [];
	if (opts.needsImages && !images.length) throw new Error(`${ctx.modelId} cannot look at pictures`);
	const { client, model } = await getLLMClient(ctx);
	const thinking = opts.thinking ?? 'off';
	const room = THINKING_ROOM[thinking] ?? 0;
	const res = await withActivity('whatsapp-group', () =>
		client.chat.completions.create(
			{
				model,
				messages: [
					{ role: 'system', content: system },
					{
						role: 'user',
						content: images.length
							? [
									...images.flatMap((p) => [
										{ type: 'text', text: p.label },
										{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p.jpeg.toString('base64')}` } },
									]),
									{ type: 'text', text: user },
								]
							: user,
					},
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
