// src/lib/mail-review/model.server.ts
//
// The review's two questions to a model: reading six emails (many times, so a
// fast cheap model with thinking off) and writing findings (a few dozen times,
// so the site's main model). Each is a role of its own in the model picker. No
// tools on either: what they read was written by strangers.

import type OpenAI from 'openai';
import { withActivity } from '$lib/context/activity';
import { isReasoningMandatoryError, noteReasoningMandatory, reasoningIsMandatory, thinkingRequestParams } from '$lib/models/thinking';
import { getWorkload } from '$lib/models/workloads';
import type { ModelContext } from '$lib/server/models/types';
import { TOKENS_IN, TOKENS_OUT } from './review';

export type Question = 'mail-review' | 'mail-review-findings';
export interface Answer { text: string; usd: number }

/** Room to think, for a model that refuses to stop. */
const ROOM = 4000;

async function modelFor(q: Question): Promise<ModelContext> {
  const { resolveWorkloadModel } = await import('$lib/server/models/workload-settings');
  return resolveWorkloadModel(getWorkload(q)!);
}

/** What one reading question costs in cash: null when it comes out of a subscription or has no price. */
export async function priceOfReading(): Promise<{ model: string; perCallUsd: number | null }> {
  const { snapshotPrice } = await import('$lib/server/models/price-snapshot');
  const ctx = await modelFor('mail-review');
  const price = await snapshotPrice(ctx);
  return { model: ctx.modelId, perCallUsd: price ? price.promptPrice * TOKENS_IN + price.completionPrice * TOKENS_OUT : null };
}

export async function ask(q: Question, system: string, prompt: string): Promise<Answer> {
  const [{ getLLMClient }, { snapshotPrice }, ctx] = await Promise.all([import('$lib/llm/client'), import('$lib/server/models/price-snapshot'), modelFor(q)]);
  const { client, model } = await getLLMClient(ctx);
  const finding = q === 'mail-review-findings';
  const call = (extra: number) =>
    client.chat.completions.create(
      {
        model,
        temperature: 0,
        max_tokens: (finding ? 6000 : 2400) + extra,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        ...thinkingRequestParams(ctx.provider, finding ? 'low' : 'off', ctx.modelId),
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
      { signal: AbortSignal.timeout(finding ? 180_000 : 75_000), maxRetries: 1 },
    );
  // Each tag in full: the spend page's roles are checked against these words.
  const request = (extra: number) =>
    finding ? withActivity('mail-review-findings', () => call(extra)) : withActivity('mail-review', () => call(extra));
  let res: OpenAI.Chat.Completions.ChatCompletion;
  try {
    res = await request(finding || reasoningIsMandatory(ctx.modelId) ? ROOM : 0);
  } catch (err) {
    if (!isReasoningMandatoryError(err)) throw err;
    noteReasoningMandatory(ctx.modelId);
    res = await request(ROOM);
  }
  const choice = res.choices[0];
  const text = choice?.message?.content ?? '';
  if (!text.trim() || choice?.finish_reason === 'length') throw new Error('the model ran out of room before it answered');
  const usage = res.usage as { cost?: number; prompt_tokens?: number; completion_tokens?: number } | undefined;
  let usd = typeof usage?.cost === 'number' ? usage.cost : 0;
  if (!usd && usage) {
    const price = await snapshotPrice(ctx);
    if (price) usd = price.promptPrice * (usage.prompt_tokens ?? 0) + price.completionPrice * (usage.completion_tokens ?? 0);
  }
  return { text, usd };
}
