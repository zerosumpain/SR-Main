// What a Claude API call cost, from the usage block Claude Code records with it.
//
// Anthropic list prices in USD per million tokens, from
// https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-11).
// Cache writes cost 1.25x base input (5-minute) and 2x (1-hour) on every model;
// cache reads are a per-model FRACTION of base input: 0.1x on most models,
// 0.05x on Opus 5.5 and Sonnet 5.5, 0.025x on Fable / Mythos 5.1 and 5.2.
// The table before v7 charged every model 0.1x and priced Opus 5.5 as Opus 4.8,
// so its cache reads read 2.5x their real price.
//
// A model missing here is UNPRICED, never guessed: the session is flagged as
// a partial cost. The old table priced any unknown `claude-*` id as Opus, which
// is how Opus 5.5 ran for months at the wrong rate without anyone noticing.
//
// Pure, dependency-free JavaScript: imported by the transcript parser (plain
// node on the ingest boxes) and by tests.

/**
 * @typedef {{ in: number, out: number, read: number,
 *   fast?: { in: number, out: number },
 *   longPrompt?: { over: number, in: number, out: number } }} ModelPrice
 */

/** @type {Record<string, ModelPrice>} */
const FABLE_5_2 = { in: 8, out: 40, read: 0.025, fast: { in: 16, out: 80 } };
const FABLE_5_1 = { in: 10, out: 50, read: 0.025 };
const FABLE_5 = { in: 10, out: 50, read: 0.1 };
const OPUS_4 = { in: 5, out: 25, read: 0.1 };
const OPUS_4_0 = { in: 15, out: 75, read: 0.1 };
const SONNET_4 = { in: 3, out: 15, read: 0.1 };

/** @type {Record<string, ModelPrice>} */
export const MODEL_PRICES = {
  'claude-fable-5-2': FABLE_5_2,
  'claude-mythos-5-2': FABLE_5_2,
  'claude-fable-5-1': FABLE_5_1,
  'claude-mythos-5-1': FABLE_5_1,
  'claude-fable-5': FABLE_5,
  'claude-mythos-5': FABLE_5,
  'claude-opus-5-5': { in: 4, out: 20, read: 0.05, fast: { in: 8, out: 40 } },
  'claude-opus-5': { in: 5, out: 25, read: 0.1, fast: { in: 10, out: 50 } },
  'claude-opus-4-8': OPUS_4,
  'claude-opus-4-7': OPUS_4,
  'claude-opus-4-6': OPUS_4,
  'claude-opus-4-5': OPUS_4,
  'claude-opus-4-1': OPUS_4_0,
  'claude-opus-4': OPUS_4_0,
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.05 },
  // Sonnet 5's $2/$10 launch price became its standard price (no 1 Sep rise).
  'claude-sonnet-5': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-4-6': SONNET_4,
  'claude-sonnet-4-5': SONNET_4,
  'claude-sonnet-4': SONNET_4,
  // A request whose prompt (input + cache reads + cache writes) is over 100,000
  // tokens pays the higher rate on every token type, cache included.
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.1, longPrompt: { over: 100_000, in: 0.5, out: 2.5 } },
  'claude-haiku-4-5': { in: 1, out: 5, read: 0.1 },
};

/** `inference_geo: "us"` costs 1.1x on every token type (4.6 and later). */
const US_ONLY = 1.1;

/** `claude-haiku-4-5-20251001` → `claude-haiku-4-5`. */
export function normaliseModel(model) {
  return String(model ?? '').trim().toLowerCase().replace(/-\d{8}$/, '');
}

/** Input tokens a request sent, in all three forms. */
export function promptTokens(u) {
  return (u?.input_tokens || 0) + (u?.cache_read_input_tokens || 0) + (u?.cache_creation_input_tokens || 0);
}

/**
 * The per-MTok rates one API call was billed at, or null when the model (or the
 * speed it ran at) has no published price here.
 *
 * `variant` names anything that moved the price off the model's standard rate,
 * so calls at different rates never share a cost-breakdown row.
 *
 * @returns {{ variant: string, input: number, output: number, cacheRead: number,
 *   cacheWrite5m: number, cacheWrite1h: number } | null}
 */
export function ratesFor(model, u = {}) {
  const price = MODEL_PRICES[normaliseModel(model)];
  if (!price) return null;
  const tags = [];
  let input = price.in;
  let output = price.out;
  if (u.speed === 'fast') {
    if (!price.fast) return null;
    ({ in: input, out: output } = price.fast);
    tags.push('fast');
  }
  if (price.longPrompt && promptTokens(u) > price.longPrompt.over) {
    ({ in: input, out: output } = price.longPrompt);
    tags.push('long prompt');
  }
  let m = 1;
  if (u.inference_geo === 'us') {
    m = US_ONLY;
    tags.push('US only');
  }
  const r = (n) => Number((n * m).toFixed(6));
  return {
    variant: tags.join(', ') || 'standard',
    input: r(input),
    output: r(output),
    cacheRead: r(input * price.read),
    cacheWrite5m: r(input * 1.25),
    cacheWrite1h: r(input * 2),
  };
}

/**
 * Split one usage block into the five billed token types. A cache write the
 * API did not attribute to a TTL is billed as a 5-minute write.
 */
export function tokenTypes(u = {}) {
  const cw1 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const cw5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const other = Math.max(0, (u.cache_creation_input_tokens || 0) - cw5 - cw1);
  return {
    input: u.input_tokens || 0,
    output: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0,
    cacheWrite5m: cw5 + other,
    cacheWrite1h: cw1,
  };
}

/** USD for a token count at a set of rates. */
export function costOf(rates, t) {
  return (t.input * rates.input + t.output * rates.output + t.cacheRead * rates.cacheRead
    + t.cacheWrite5m * rates.cacheWrite5m + t.cacheWrite1h * rates.cacheWrite1h) / 1e6;
}

const USAGE_COUNTS = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'];

/** Field-wise max of two usage blocks of the SAME API response. */
function mergeUsage(a, b = {}) {
  if (!a) return { ...b, cache_creation: b.cache_creation ? { ...b.cache_creation } : undefined };
  const out = { ...a };
  for (const k of USAGE_COUNTS) out[k] = Math.max(a[k] || 0, b[k] || 0);
  if (a.cache_creation || b.cache_creation) {
    const ca = a.cache_creation ?? {};
    const cb = b.cache_creation ?? {};
    out.cache_creation = {
      ephemeral_5m_input_tokens: Math.max(ca.ephemeral_5m_input_tokens || 0, cb.ephemeral_5m_input_tokens || 0),
      ephemeral_1h_input_tokens: Math.max(ca.ephemeral_1h_input_tokens || 0, cb.ephemeral_1h_input_tokens || 0),
    };
  }
  for (const k of ['speed', 'inference_geo', 'service_tier']) if (b[k] != null) out[k] = b[k];
  return out;
}

/**
 * The usage to count for each assistant line: ONE per API response.
 *
 * Claude Code writes a response with several content blocks (thinking, text,
 * each tool call) as several transcript lines, and every one of them repeats
 * the response's full usage. Summing lines counted a typical Opus 5.5 session
 * about twice — 144.6M cache-read tokens where the API billed 73.2M (measured
 * 2026-12-11). The response's usage is counted once, on its LAST line, as the
 * field-wise max of its lines (an earlier streamed line can carry a partial
 * output count).
 *
 * `seen` spans a session's main thread and its subagents, so a response copied
 * into more than one of its files is counted once. A line without a message id
 * (older transcripts, tests) is counted on its own.
 *
 * @param {any[]} events parsed transcript lines
 * @param {Set<string>} [seen] response ids already counted for this session
 * @returns {Map<any, any>} line object → usage to count; lines absent count nothing
 */
export function usageByLine(events, seen = new Set()) {
  const last = new Map();
  const merged = new Map();
  events.forEach((o, i) => {
    if (o?.type !== 'assistant') return;
    const id = o.message?.id;
    if (!id) return;
    last.set(id, i);
    merged.set(id, mergeUsage(merged.get(id), o.message?.usage));
  });
  const out = new Map();
  events.forEach((o, i) => {
    if (o?.type !== 'assistant') return;
    const id = o.message?.id;
    if (!id) {
      out.set(o, o.message?.usage || {});
      return;
    }
    if (last.get(id) !== i || seen.has(id)) return;
    seen.add(id);
    out.set(o, merged.get(id));
  });
  return out;
}
