/**
 * The OpenCode Go provider: DeepSeek on a monthly subscription.
 *
 * Reached only through `getLLMClient`. The caller gets one client whatever
 * state the plan is in, and each call decides for itself: OpenCode when there
 * is a key and nothing has refused it lately, otherwise the same model on
 * OpenRouter. That matters because the allowance is finite and shared, so
 * running out is ordinary and must not be an outage.
 *
 * Two things are translated here and nowhere else:
 *
 *  - The request. Call sites write OpenRouter's or OpenAI's fields; Go takes
 *    `reasoning_effort` in the model's own steps, and none of the fields that
 *    only mean something to OpenRouter.
 *  - The usage. Inside the plan Go reports `cost: 0`. The ledger would record
 *    that as a measured zero, so it is removed and the row says "not priced".
 *    A call paid from the account's balance is real money and keeps its cost.
 */
import { createHmac } from 'node:crypto';
import OpenAI from 'openai';
import { getLLMClient as getSharedLLMClient } from '$lib/llm/client-shared';
import { installUsageCapture, type CompletionUsage } from '$lib/llm/usage-capture';
import { clampOpencodeGoEffort, opencodeGoTwin, toOpencodeGoModelId, toOpencodeGoSlug } from '$lib/constants/opencode-go';
import { currentActivityId } from '$lib/context/activity';
import { currentChatContext } from '$lib/context/chat';
import { executionContext } from '$lib/context/execution';
import { currentResearchSessionId } from '$lib/context/research-meter';
import { getOpencodeApiKey, getOpencodeGoBaseUrl, OPENCODE_USER_AGENT } from '$lib/server/models/opencode-go-key';
import { getOpencodeGoUsage } from '$lib/server/models/opencode-go-usage';
import { setSetting } from '$lib/server/models/settings';

type Body = Record<string, unknown>;
type CreateFn = (body: Body, ...rest: unknown[]) => Promise<unknown>;
type Completions = { create: CreateFn };

const completionsOf = (client: OpenAI): Completions => client.chat.completions as unknown as Completions;

// ── Requests ───────────────────────────────────────────────────────────────

/**
 * Fields Go does not take. All but the last three are OpenRouter's own; `user`,
 * `metadata` and `session_id` can carry an identifier, and nothing about who is
 * asking should leave with the prompt.
 */
const DROPPED = [
  'provider',
  'plugins',
  'usage',
  'transforms',
  'models',
  'route',
  'reasoning',
  'include_reasoning',
  'prompt_cache_key',
  'user',
  'metadata',
  'session_id',
] as const;

function effortOf(body: Body): string | null {
  if (typeof body.reasoning_effort === 'string') return body.reasoning_effort;
  const reasoning = body.reasoning as { effort?: unknown; enabled?: unknown } | null | undefined;
  if (typeof reasoning?.effort === 'string') return reasoning.effort;
  // These models cannot stop reasoning, so "off" is as little as they allow.
  return reasoning?.enabled === false ? 'none' : null;
}

/**
 * DeepSeek refuses a conversation in which an earlier assistant message has no
 * `reasoning_content`, and most of ours have none: a thread can start on
 * another model, and the chat does not keep the reasoning. Empty is accepted.
 */
function withReasoningContent(messages: unknown): unknown {
  if (!Array.isArray(messages)) return messages;
  return messages.map((message: Body) => {
    if (message?.role !== 'assistant') return message;
    const { reasoning, reasoning_details: _details, ...rest } = message;
    return { ...rest, reasoning_content: rest.reasoning_content ?? (typeof reasoning === 'string' ? reasoning : '') };
  });
}

export function toOpencodeGoRequest(body: Body): Body {
  const slug = toOpencodeGoSlug(String(body.model ?? ''));
  const out: Body = { ...body, model: slug, messages: withReasoningContent(body.messages) };
  for (const field of DROPPED) delete out[field];
  if (out.max_completion_tokens !== undefined) {
    out.max_tokens ??= out.max_completion_tokens;
    delete out.max_completion_tokens;
  }
  const effort = effortOf(body);
  if (effort) out.reasoning_effort = clampOpencodeGoEffort(slug, effort);
  else delete out.reasoning_effort;
  return out;
}

/** The same call for OpenRouter, whose effort steps stop at `high`. */
export function toTwinRequest(body: Body, model: string): Body {
  const { reasoning_effort: effort, ...rest } = body;
  if (typeof effort !== 'string' || rest.reasoning) return { ...rest, model };
  return { ...rest, model, reasoning: { effort: effort === 'low' ? 'low' : 'high' } };
}

/**
 * Go wants one stable id per conversation. This is a keyed hash of ours, so it
 * holds together on their side and means nothing there.
 */
export function opencodeGoSession(key: string): string {
  const chat = currentChatContext();
  const id =
    chat?.conversationId ??
    currentResearchSessionId() ??
    executionContext.getStore()?.runId ??
    chat?.jobId ??
    currentActivityId() ??
    'general';
  return createHmac('sha256', key).update(id).digest('hex').slice(0, 32);
}

// ── Usage ──────────────────────────────────────────────────────────────────

interface GoUsage extends CompletionUsage {
  opencode?: {
    billing_source?: string;
    tokens?: { cache_read?: number; reasoning?: number };
  };
}

/** Rewrites the usage block in place, before anything downstream reads it. */
export function normaliseOpencodeGoUsage(usage: GoUsage | null | undefined): void {
  if (!usage) return;
  const source = usage.opencode?.billing_source;
  // No source and a positive figure means money was charged and we were not told
  // from where. Losing that would be worse than keeping it.
  const charged = source === 'balance' || (source === undefined && Number(usage.cost) > 0);
  if (!charged) delete usage.cost;

  const { cache_read: cacheRead, reasoning } = usage.opencode?.tokens ?? {};
  if (typeof cacheRead === 'number' && usage.prompt_tokens_details?.cached_tokens === undefined) {
    usage.prompt_tokens_details = { ...usage.prompt_tokens_details, cached_tokens: cacheRead };
  }
  if (typeof reasoning === 'number' && usage.completion_tokens_details?.reasoning_tokens === undefined) {
    usage.completion_tokens_details = { ...usage.completion_tokens_details, reasoning_tokens: reasoning };
  }
}

interface GoChunk {
  usage?: GoUsage | null;
  choices?: Array<{ delta?: { reasoning?: string; reasoning_content?: string } }>;
}

function normaliseChunk(chunk: GoChunk): void {
  normaliseOpencodeGoUsage(chunk.usage);
  // The rest of the site reads a streamed thought from `reasoning`.
  const delta = chunk.choices?.[0]?.delta;
  if (delta && typeof delta.reasoning_content === 'string') delta.reasoning ??= delta.reasoning_content;
}

/** The SDK's stream with each chunk normalised on the way past. Everything but
 *  iteration is the stream's own, so `.controller` and the rest still work. */
function normaliseStream(stream: AsyncIterable<GoChunk>): AsyncIterable<GoChunk> {
  return new Proxy(stream, {
    get(target, prop, receiver) {
      if (prop === Symbol.asyncIterator) {
        return async function* () {
          for await (const chunk of target) {
            normaliseChunk(chunk);
            yield chunk;
          }
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

// ── The OpenCode client ────────────────────────────────────────────────────

/** The SDK sleeps on a 429 and asks again. OpenRouter can answer now, so a
 *  refusal is passed straight back; server errors are still retried. */
const fetchWithoutLimitRetry: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (res.status !== 429) return res;
  const headers = new Headers(res.headers);
  headers.set('x-should-retry', 'false');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
};

function buildGoClient(apiKey: string): OpenAI {
  const client = new OpenAI({
    apiKey,
    baseURL: `${getOpencodeGoBaseUrl()}/openai/v1`,
    // Null, not left out: the SDK otherwise reads both from the environment and
    // would send another provider's account ids to OpenCode.
    organization: null,
    project: null,
    defaultHeaders: { 'User-Agent': OPENCODE_USER_AGENT },
    fetch: fetchWithoutLimitRetry,
  });

  const completions = completionsOf(client);
  const send = completions.create.bind(completions);
  completions.create = async (body, options, ...rest) => {
    const opts = (options ?? {}) as { headers?: Record<string, string> };
    const headers = { ...opts.headers, 'x-opencode-session': opencodeGoSession(apiKey) };
    const result = await send(toOpencodeGoRequest(body), { ...opts, headers }, ...rest);
    if (body.stream) return normaliseStream(result as AsyncIterable<GoChunk>);
    normaliseOpencodeGoUsage((result as { usage?: GoUsage }).usage);
    return result;
  };
  // Outermost, so what it records is already normalised.
  return installUsageCapture(client, 'opencode-go');
}

// ── Standing aside when Go refuses ─────────────────────────────────────────

const REFUSAL_MS = 5 * 60_000;
const LIMIT_MS = 2 * 60_000;
/** A window can take weeks to reset, and the plan can be upgraded meanwhile,
 *  so OpenCode is asked again this often whatever it said. */
const LONGEST_MS = 30 * 60_000;

export const OPENCODE_LAST_REFUSAL_SETTING = 'opencode.last_refusal';

/** The newest refusal, kept so the admin page can say calls are being answered
 *  elsewhere. The usage reading alone cannot: it says "ok" while a region or a
 *  policy refuses every call. */
export interface OpencodeGoRefusal {
  at: string;
  status: number;
  model: string;
  message: string;
}

const EVERY_MODEL = '*';
let standAside = new Map<string, number>();
let go: { apiKey: string; client: OpenAI } | undefined;
let toldNoKey = false;

export function clearOpencodeGoClient(): void {
  go = undefined;
  standAside = new Map();
  toldNoKey = false;
}

export function opencodeGoIsStandingAside(slug: string, now = Date.now()): boolean {
  return now < Math.max(standAside.get(EVERY_MODEL) ?? 0, standAside.get(slug) ?? 0);
}

function refusalStatus(err: unknown): number | null {
  const status = (err as { status?: number } | null)?.status;
  return status === 401 || status === 402 || status === 403 || status === 429 ? status : null;
}

function retryAfterMs(err: unknown): number | null {
  const headers = (err as { headers?: { get?: (name: string) => string | null } } | null)?.headers;
  const seconds = Number(headers?.get?.('retry-after') || NaN);
  return Number.isFinite(seconds) ? Math.min(Math.max(seconds, 5) * 1000, REFUSAL_MS) : null;
}

function noteRefusal(status: number, err: unknown, slug: string): void {
  const now = Date.now();
  // One model can be refused on its own (its region is off, say). The rest are
  // about the key or the shared allowance, so they hold for every model.
  const noPlan = (err as { type?: string } | null)?.type === 'EntitlementError';
  const scope = status !== 403 || noPlan ? EVERY_MODEL : slug;
  standAside.set(scope, now + (status === 429 ? (retryAfterMs(err) ?? LIMIT_MS) : REFUSAL_MS));

  const message = err instanceof Error ? err.message : String(err);
  console.warn(`[opencode-go] refused ${status} for "${slug}", using OpenRouter "${twinOf(slug)}" for now: ${message}`);
  const refusal: OpencodeGoRefusal = {
    at: new Date(now).toISOString(),
    status,
    model: slug,
    message: message.slice(0, 300),
  };
  void Promise.resolve(setSetting(OPENCODE_LAST_REFUSAL_SETTING, refusal)).catch(() => undefined);
  // Not awaited: the reply in hand should not wait for a second request.
  if (status === 429) void waitForReset(scope, now);
}

/** A spent window says when it resets, which is better than guessing. */
async function waitForReset(scope: string, now: number): Promise<void> {
  const { usage } = await getOpencodeGoUsage({ fresh: true });
  const resets = usage?.windows.filter((w) => w.limitReached).map((w) => w.resetAt ?? 0) ?? [];
  const reset = Math.max(0, ...resets);
  if (reset > now) standAside.set(scope, Math.min(reset, now + LONGEST_MS));
}

const twinOf = (slug: string): string => opencodeGoTwin(toOpencodeGoModelId(slug));

async function createOnTwin(body: Body, slug: string, rest: unknown[]): Promise<unknown> {
  const { client, model } = await getSharedLLMClient({ provider: 'openrouter', modelId: twinOf(slug) });
  return completionsOf(client).create(toTwinRequest(body, model), ...rest);
}

async function create(body: Body, ...rest: unknown[]): Promise<unknown> {
  const slug = toOpencodeGoSlug(String(body.model ?? ''));
  const apiKey = await getOpencodeApiKey();
  if (!apiKey) {
    if (!toldNoKey) console.warn(`[opencode-go] no key is saved, using OpenRouter "${twinOf(slug)}"`);
    toldNoKey = true;
    return createOnTwin(body, slug, rest);
  }
  if (go?.apiKey !== apiKey) {
    // A new key owes nothing to what the old one was refused for.
    clearOpencodeGoClient();
    go = { apiKey, client: buildGoClient(apiKey) };
  }
  if (opencodeGoIsStandingAside(slug)) return createOnTwin(body, slug, rest);

  try {
    return await completionsOf(go!.client).create(body, ...rest);
  } catch (err) {
    const status = refusalStatus(err);
    if (status === null) throw err;
    noteRefusal(status, err, slug);
    return createOnTwin(body, slug, rest);
  }
}

let front: OpenAI | undefined;

/** The client callers hold. It has no key and sends nothing itself; `create`
 *  above picks who answers. */
export function getOpencodeGoClient(modelId: string): { client: OpenAI; model: string } {
  if (!front) {
    front = new OpenAI({ apiKey: 'chosen-per-call', baseURL: 'http://opencode-go.invalid', organization: null, project: null });
    completionsOf(front).create = create;
  }
  return { client: front, model: toOpencodeGoSlug(modelId) };
}
