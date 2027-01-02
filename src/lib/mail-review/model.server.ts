// src/lib/mail-review/model.server.ts
//
// The review's two questions to a model: reading six emails (many times, little
// thinking) and writing findings (a few dozen times). He picks the model on the
// review's page. No tools on either: what they read was written by strangers.
//
// Haiku goes straight to Anthropic on a key of its own, as the WhatsApp groups'
// engine does. Everything else goes through the site's LLM client.

import Anthropic from '@anthropic-ai/sdk';
import type OpenAI from 'openai';
import { withActivity } from '$lib/context/activity';
import { coerceModelContext } from '$lib/constants/default-models';
import { isReasoningMandatoryError, noteReasoningMandatory, reasoningIsMandatory, thinkingRequestParams } from '$lib/models/thinking';
import { getWorkload } from '$lib/models/workloads';
import { getAnthropicApiKey } from '$lib/server/models/anthropic-key';
import type { ModelContext } from '$lib/server/models/types';
import { HAIKU, SITE_MODEL, TOKENS_IN, TOKENS_OUT, type ModelChoice } from './review';

export type Question = 'mail-review' | 'mail-review-findings';
export interface Answer { text: string; usd: number }

/** Room to think, for a model that refuses to stop. */
const ROOM = 4000;
/** DeepSeek on OpenCode Go cannot stop thinking: about 12,000 tokens and over a minute at its least, measured in Wildmind. */
const GO_ROOM = 16_000;
const GO_TIMEOUT_MS = 240_000;
const HAIKU_MODEL = 'claude-haiku-5-5';
/** US dollars a token, for prompts under 100,000 tokens. Ours are about six thousand. */
const HAIKU_PRICE = { in: 0.1e-6, out: 0.5e-6 };
/** It waits when this much of the plan's five hours or week is gone, so chat and the other apps keep some. */
export const PLAN_LIMIT_PCT = 70;

async function modelFor(q: Question, choice: string): Promise<ModelContext> {
  if (choice !== SITE_MODEL) return coerceModelContext({ modelId: choice });
  const { resolveWorkloadModel } = await import('$lib/server/models/workload-settings');
  return resolveWorkloadModel(getWorkload(q)!);
}

/** Everything he can pick, the plans first. One that cannot be used yet says why. */
export async function modelChoices(): Promise<ModelChoice[]> {
  const [{ listCodexModels }, { toCodexModelId }, { isCodexEnabled }, { describeOpencodeGo }, { snapshotPrice }] = await Promise.all([
    import('$lib/server/models/codex-discovery'), import('$lib/server/models/codex-catalogue'), import('$lib/server/models/settings'),
    import('$lib/server/models/opencode-go-status'), import('$lib/server/models/price-snapshot'),
  ]);
  const [codex, codexOn, key, go, site] = await Promise.all([
    listCodexModels(), isCodexEnabled(), getAnthropicApiKey(), describeOpencodeGo().catch(() => null), modelFor('mail-review', SITE_MODEL),
  ]);
  const sitePrice = await snapshotPrice(site);
  const plan: ModelChoice[] = codex.map((m) => ({
    id: toCodexModelId(m.slug), name: m.name, group: 'ChatGPT plan', perCallUsd: null, off: codexOn ? null : 'the ChatGPT plan is switched off at Models',
  }));
  return [
    ...(go?.rows ?? []).map((m) => ({ id: m.id, name: m.name, group: 'OpenCode Go plan', perCallUsd: null, off: go?.configured ? null : 'needs a key, saved at Credentials' })),
    ...plan,
    { id: HAIKU, name: 'Claude Haiku 5.5', group: 'Anthropic API', perCallUsd: HAIKU_PRICE.in * TOKENS_IN + HAIKU_PRICE.out * TOKENS_OUT, off: key ? null : 'needs a key, saved at Credentials' },
    {
      id: SITE_MODEL, name: `As set at Models (${site.modelId})`, group: 'The site’s own', off: null,
      perCallUsd: sitePrice ? sitePrice.promptPrice * TOKENS_IN + sitePrice.completionPrice * TOKENS_OUT : null,
    },
  ];
}

/** Why it should wait before asking more of the ChatGPT plan, or null to carry on. Cash has its own limit. */
export async function planIsShort(choice: string): Promise<string | null> {
  const used = await Promise.all((['mail-review', 'mail-review-findings'] as const).map((q) => (choice === HAIKU ? null : modelFor(q, choice))));
  if (!used.some((ctx) => ctx?.provider === 'codex')) return null;
  const { getCodexUsage } = await import('$lib/server/models/codex-usage');
  const usage = await getCodexUsage();
  // Not knowing is not the same as having room.
  if (!usage) return 'It cannot see how much of the ChatGPT plan is left, so it is waiting. It tries again every minute.';
  const full = usage.windows.filter((w) => w.usedPercent >= PLAN_LIMIT_PCT).sort((a, b) => b.windowSeconds - a.windowSeconds)[0];
  if (!full && !usage.limitReached) return null;
  const what = !full ? 'limit' : full.windowSeconds > 86_400 ? 'week' : 'five hours';
  return `${full ? `${Math.round(full.usedPercent)}% of the ChatGPT plan’s ${what} is used` : 'The ChatGPT plan has reached its limit'}. It waits at ${PLAN_LIMIT_PCT}% to leave some for everything else, and carries on by itself when there is room.`;
}

async function askHaiku(q: Question, system: string, prompt: string): Promise<Answer> {
  const apiKey = await getAnthropicApiKey();
  if (!apiKey) throw new Error('no Anthropic key is saved at Credentials');
  const finding = q === 'mail-review-findings';
  const client = new Anthropic({ apiKey, timeout: finding ? 180_000 : 75_000, maxRetries: 1 });
  // No temperature: this model refuses any but its own.
  const call = () =>
    client.messages.create({
      model: HAIKU_MODEL,
      max_tokens: finding ? 6000 + ROOM : 2400,
      system,
      messages: [{ role: 'user', content: prompt }],
      thinking: finding ? { type: 'adaptive' } : { type: 'disabled' },
      output_config: { effort: 'low' },
    });
  const res = await (finding ? withActivity('mail-review-findings', call) : withActivity('mail-review', call));
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  if (res.stop_reason === 'refusal') throw new Error('Haiku declined to read these');
  if (!text.trim() || res.stop_reason === 'max_tokens') throw new Error('the model ran out of room before it answered');
  return { text, usd: res.usage.input_tokens * HAIKU_PRICE.in + res.usage.output_tokens * HAIKU_PRICE.out };
}

export async function ask(q: Question, system: string, prompt: string, choice: string): Promise<Answer> {
  if (choice === HAIKU) return askHaiku(q, system, prompt);
  const [{ getLLMClient }, { snapshotPrice }, ctx] = await Promise.all([import('$lib/llm/client'), import('$lib/server/models/price-snapshot'), modelFor(q, choice)]);
  const { client, model } = await getLLMClient(ctx);
  const finding = q === 'mail-review-findings';
  const go = ctx.provider === 'opencode-go';
  const room = go ? GO_ROOM : ROOM;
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
      { signal: AbortSignal.timeout(go ? GO_TIMEOUT_MS : finding ? 180_000 : 75_000), maxRetries: 1 },
    );
  // Each tag in full: the spend page's roles are checked against these words.
  const request = (extra: number) =>
    finding ? withActivity('mail-review-findings', () => call(extra)) : withActivity('mail-review', () => call(extra));
  let res: OpenAI.Chat.Completions.ChatCompletion;
  try {
    // The plans' models think a little whatever they are asked.
    res = await request(finding || ctx.provider !== 'openrouter' || reasoningIsMandatory(ctx.modelId) ? room : 0);
  } catch (err) {
    if (!isReasoningMandatoryError(err)) throw err;
    noteReasoningMandatory(ctx.modelId);
    res = await request(room);
  }
  const choice0 = res.choices[0];
  const text = choice0?.message?.content ?? '';
  if (!text.trim() || choice0?.finish_reason === 'length') throw new Error('the model ran out of room before it answered');
  const usage = res.usage as { cost?: number; prompt_tokens?: number; completion_tokens?: number } | undefined;
  let usd = typeof usage?.cost === 'number' ? usage.cost : 0;
  if (!usd && usage) {
    const price = await snapshotPrice(ctx);
    if (price) usd = price.promptPrice * (usage.prompt_tokens ?? 0) + price.completionPrice * (usage.completion_tokens ?? 0);
  }
  return { text, usd };
}
