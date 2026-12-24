/**
 * Where every LLM call on the site gets its client.
 *
 * The OpenRouter and Codex half is `./client-shared`, which other applications
 * hold byte for byte and which therefore does not change here. This file adds
 * the providers only SR-Main, SR-Jkai-Core and SR-Workflows have. Import from
 * here, never from `./client-shared`: that one would send an `opencode-go/` id
 * to OpenRouter, which has never heard of it.
 */
import type OpenAI from 'openai';
import { coerceModelContext } from '$lib/constants/default-models';
import type { ModelContext } from '$lib/server/models/types';
import {
  clearLLMClientCache as clearSharedClients,
  getLLMClient as getSharedLLMClient,
} from './client-shared';
import { clearOpencodeGoClient, getOpencodeGoClient } from './opencode-go';

export * from './client-shared';

export function clearLLMClientCache(): void {
  clearSharedClients();
  clearOpencodeGoClient();
}

export async function getLLMClient(ctx: ModelContext): Promise<{ client: OpenAI; model: string }> {
  const { provider, modelId } = coerceModelContext(ctx);
  return provider === 'opencode-go' ? getOpencodeGoClient(modelId) : getSharedLLMClient(ctx);
}
