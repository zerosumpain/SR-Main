// src/lib/spend/extract.server.ts
//
// One short call to the extraction workload, for reading an email about money
// and for sorting payee names. Thinking is off: the work is copying and
// choosing from a list, and the extraction model thinks by default. Left to it,
// twelve shop names took 6,000 tokens of thought, 94 seconds and no answer
// (22 December 2026). Same shape as the trip planner's `jsonCall`.

import type OpenAI from 'openai';
import { withActivity } from '$lib/context/activity';
import { isReasoningMandatoryError, noteReasoningMandatory, reasoningIsMandatory, thinkingRequestParams } from '$lib/models/thinking';

/** Room to think, for a model that refuses to stop. */
const ROOM = 4000;

export async function extractText(system: string, prompt: string, opts: { maxTokens: number; timeoutMs?: number }): Promise<string> {
  const [{ getLLMClient }, { resolveExtractionModel }] = await Promise.all([import('$lib/llm/client'), import('$lib/server/models/workload-settings')]);
  const ctx = await resolveExtractionModel();
  const { client, model } = await getLLMClient(ctx);
  const request = (extra: number) =>
    withActivity('extraction', () =>
      client.chat.completions.create(
        {
          model,
          temperature: 0,
          max_tokens: opts.maxTokens + extra,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          ...thinkingRequestParams(ctx.provider, 'off', ctx.modelId),
        } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
        { signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000), maxRetries: 1 },
      ),
    );
  let res: OpenAI.Chat.Completions.ChatCompletion;
  try {
    res = await request(reasoningIsMandatory(ctx.modelId) ? ROOM : 0);
  } catch (err) {
    if (!isReasoningMandatoryError(err)) throw err;
    noteReasoningMandatory(ctx.modelId);
    res = await request(ROOM);
  }
  const choice = res.choices[0];
  const text = choice?.message?.content ?? '';
  // Out of room is a failure. Read as an answer, it says there was nothing to find.
  if (!text.trim() || choice?.finish_reason === 'length') throw new Error('the model ran out of room before it answered');
  return text;
}
