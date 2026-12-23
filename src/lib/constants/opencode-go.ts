/**
 * OpenCode Go: a monthly subscription that serves DeepSeek, among others,
 * through an OpenAI-shaped endpoint.
 *
 * It has no per-call price inside the plan. What runs out is an allowance,
 * measured over five hours, a week and a month, and shared by every model and
 * by everything else that uses the same key.
 *
 * This file is the client-safe half: which models we offer, what each one
 * takes, and what the same tokens would cost at OpenCode's list price. Checked
 * against https://opencode.ai/inference/go/v1/models on 2026-12-23.
 *
 * A model here is `opencode-go/<slug>`. The prefix is what tells a stored
 * model string which provider it belongs to, exactly as `codex/` does.
 */
import type { ModelContext } from './model-context';

export const OPENCODE_GO_PREFIX = 'opencode-go/';

export type OpencodeGoEffort = 'low' | 'high' | 'max';

export interface OpencodeGoModel {
  /** What the API is asked for. */
  slug: string;
  name: string;
  blurb: string;
  /** Reads pictures as content parts. Neither model reads audio, video or PDF. */
  image: boolean;
  contextLength: number;
  maxOutput: number;
  /** The only `reasoning_effort` values the model takes, shallowest first. */
  efforts: readonly OpencodeGoEffort[];
  /** List price, USD per million tokens, outside the peak hours. */
  listPrice: { input: number; cachedInput: number; output: number };
  /** The same model on OpenRouter, which answers when Go cannot. */
  twin: string;
}

export const OPENCODE_GO_MODELS: readonly OpencodeGoModel[] = [
  {
    slug: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    blurb: 'Quick, reads pictures, and the lightest on the allowance.',
    image: true,
    contextLength: 1_000_000,
    maxOutput: 384_000,
    efforts: ['low', 'high', 'max'],
    listPrice: { input: 0.15, cachedInput: 0.003, output: 0.6 },
    twin: 'deepseek/deepseek-v4.1-flash-1214',
  },
  {
    slug: 'deepseek-v4-pro',
    name: 'DeepSeek V4 Pro',
    blurb: 'Deeper reasoning, text only. Uses the allowance several times faster.',
    image: false,
    contextLength: 1_000_000,
    maxOutput: 384_000,
    efforts: ['high', 'max'],
    listPrice: { input: 0.66, cachedInput: 0.022, output: 1.98 },
    twin: 'deepseek/deepseek-v4-pro',
  },
];

export const DEFAULT_OPENCODE_GO_MODEL = OPENCODE_GO_MODELS[0];

export function isOpencodeGoModelId(modelId: string | null | undefined): boolean {
  return typeof modelId === 'string' && modelId.startsWith(OPENCODE_GO_PREFIX);
}

/** Bare slug from an id that may or may not carry the prefix. */
export function toOpencodeGoSlug(modelId: string): string {
  return isOpencodeGoModelId(modelId) ? modelId.slice(OPENCODE_GO_PREFIX.length) : modelId;
}

export function toOpencodeGoModelId(slug: string): string {
  return isOpencodeGoModelId(slug) ? slug : `${OPENCODE_GO_PREFIX}${slug}`;
}

export function findOpencodeGoModel(modelId: string | null | undefined): OpencodeGoModel | null {
  if (!modelId) return null;
  const slug = toOpencodeGoSlug(modelId);
  return OPENCODE_GO_MODELS.find((m) => m.slug === slug) ?? null;
}

/**
 * The OpenRouter id that stands in for a Go id. Any other id comes back
 * unchanged, so a caller that can only reach OpenRouter wraps whatever it was
 * given. A Go model we no longer list gets the default's twin: a stored pick
 * must still answer after its row is gone.
 */
export function opencodeGoTwin(modelId: string): string {
  if (!isOpencodeGoModelId(modelId)) return modelId;
  return (findOpencodeGoModel(modelId) ?? DEFAULT_OPENCODE_GO_MODEL).twin;
}

/** The model to hand to something that has no way to reach OpenCode Go: builds,
 *  and the applications that only get Main's settings. */
export function withoutOpencodeGo(ctx: ModelContext): ModelContext {
  return isOpencodeGoModelId(ctx.modelId)
    ? { provider: 'openrouter', modelId: opencodeGoTwin(ctx.modelId) }
    : ctx;
}

/** The nearest effort this model takes to the one asked for. */
export function clampOpencodeGoEffort(modelId: string, effort: string): OpencodeGoEffort {
  const { efforts } = findOpencodeGoModel(modelId) ?? DEFAULT_OPENCODE_GO_MODEL;
  const wanted: OpencodeGoEffort =
    effort === 'max' || effort === 'xhigh'
      ? 'max'
      : effort === 'high' || effort === 'medium'
        ? 'high'
        : 'low';
  return efforts.includes(wanted) ? wanted : efforts[0];
}

/** List prices double on weekdays, 01:00 to 04:00 and 06:00 to 10:00 UTC. */
export const OPENCODE_GO_PEAK = {
  factor: 2,
  /** UTC hours, start included and end not. */
  hours: [
    [1, 4],
    [6, 10],
  ],
} as const;

export function isOpencodeGoPeak(at: Date): boolean {
  const day = at.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = at.getUTCHours();
  return OPENCODE_GO_PEAK.hours.some(([from, to]) => hour >= from && hour < to);
}

export interface OpencodeGoTokens {
  /** Every input token, the cached ones included, as the API reports them. */
  tokensIn: number;
  cacheRead: number;
  tokensOut: number;
}

/**
 * What these tokens would cost at OpenCode's list price. This is a VALUE, not a
 * cost: inside the plan nothing is charged. Null for a model with no price here.
 */
export function opencodeGoListValue(
  modelId: string | null | undefined,
  tokens: OpencodeGoTokens,
  peak: boolean,
): number | null {
  const model = findOpencodeGoModel(modelId);
  if (!model) return null;
  const cached = Math.min(tokens.cacheRead, tokens.tokensIn);
  const { input, cachedInput, output } = model.listPrice;
  const usd =
    ((tokens.tokensIn - cached) * input + cached * cachedInput + tokens.tokensOut * output) / 1_000_000;
  return peak ? usd * OPENCODE_GO_PEAK.factor : usd;
}
