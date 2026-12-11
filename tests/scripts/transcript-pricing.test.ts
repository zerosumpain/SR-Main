/**
 * Schema v7 of the transcript parser: what a session cost.
 *
 * Two measured faults, both overstating spend (2026-12-11):
 *  - Claude Code writes one API response as one line per content block, each
 *    repeating the response's full usage. Summing lines counted a typical Opus
 *    5.5 session about twice (144.6M cache-read tokens against 73.2M billed).
 *  - The price table charged every model's cache reads at 0.1x input and priced
 *    any id it did not know as Opus 4.8, so Opus 5.5 ($4/$20, reads 0.05x) ran at
 *    $5/$25 with reads at $0.50 instead of $0.20.
 *
 * Rates are checked against platform.claude.com/docs/en/about-claude/pricing.
 * Imported through a non-literal specifier, as in transcript-subagents.test.ts.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Rates = { variant: string; input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number };
type Pricing = {
  ratesFor: (model: string, usage?: Record<string, unknown>) => Rates | null;
  usageByLine: (events: unknown[], seen?: Set<string>) => Map<unknown, Record<string, number>>;
};
type Parser = {
  parseTranscript: (file: string, opts?: Record<string, unknown>) => {
    session: {
      estCostUsd: number;
      costKnown: boolean;
      tokens: { input: number; output: number; cacheRead: number; cacheCreation: number };
      costBreakdown: { model: string; source: string; variant?: string; costUsd: number; rates: Rates | null }[];
    };
    stages: { costUsd: number }[];
  };
};

let pricing: Pricing;
let parser: Parser;
let dir: string;

beforeAll(async () => {
  const root = join(process.cwd(), 'scripts/claude-changelog');
  const p = join(root, 'pricing.mjs');
  const t = join(root, 'parse-transcript.mjs');
  pricing = (await import(/* @vite-ignore */ p)) as Pricing;
  parser = (await import(/* @vite-ignore */ t)) as Parser;
  dir = mkdtempSync(join(tmpdir(), 'transcript-pricing-'));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('published rates', () => {
  // [model, input, 5m write, 1h write, cache read, output] — the pricing page's columns.
  const PAGE: [string, number, number, number, number, number][] = [
    ['claude-fable-5-2', 8, 10, 16, 0.2, 40],
    ['claude-fable-5-1', 10, 12.5, 20, 0.25, 50],
    ['claude-fable-5', 10, 12.5, 20, 1, 50],
    ['claude-opus-5-5', 4, 5, 8, 0.2, 20],
    ['claude-opus-5', 5, 6.25, 10, 0.5, 25],
    ['claude-opus-4-8', 5, 6.25, 10, 0.5, 25],
    ['claude-opus-4-1', 15, 18.75, 30, 1.5, 75],
    ['claude-sonnet-5-5', 2, 2.5, 4, 0.1, 10],
    ['claude-sonnet-5', 2, 2.5, 4, 0.2, 10],
    ['claude-sonnet-4-6', 3, 3.75, 6, 0.3, 15],
    ['claude-haiku-5-5', 0.1, 0.125, 0.2, 0.01, 0.5],
    ['claude-haiku-4-5', 1, 1.25, 2, 0.1, 5],
  ];

  it.each(PAGE)('%s matches the pricing page', (model, input, cw5, cw1, read, output) => {
    expect(pricing.ratesFor(model)).toEqual({
      variant: 'standard', input, output, cacheRead: read, cacheWrite5m: cw5, cacheWrite1h: cw1,
    });
  });

  it('reads a dated id as its model', () => {
    expect(pricing.ratesFor('claude-haiku-4-5-20251001')?.input).toBe(1);
  });

  it('leaves an unknown model unpriced instead of charging it as Opus', () => {
    expect(pricing.ratesFor('claude-opus-6')).toBeNull();
    expect(pricing.ratesFor('claude-opus-5-7')).toBeNull();
    expect(pricing.ratesFor('glm-4.6')).toBeNull();
  });

  it('charges Haiku 5.5 its long-prompt rate on every token type past 100K prompt tokens', () => {
    const long = pricing.ratesFor('claude-haiku-5-5', { input_tokens: 10, cache_read_input_tokens: 100_000 });
    expect(long).toEqual({
      variant: 'long prompt', input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite5m: 0.625, cacheWrite1h: 1,
    });
    expect(pricing.ratesFor('claude-haiku-5-5', { cache_read_input_tokens: 100_000 })?.variant).toBe('standard');
  });

  it('prices fast mode and US-only inference', () => {
    expect(pricing.ratesFor('claude-opus-5-5', { speed: 'fast' })).toMatchObject({ variant: 'fast', input: 8, output: 40, cacheRead: 0.4 });
    expect(pricing.ratesFor('claude-opus-5-5', { inference_geo: 'us' })).toMatchObject({ variant: 'US only', input: 4.4, output: 22 });
    // Fast mode on a model with no published fast price is unpriced, not guessed.
    expect(pricing.ratesFor('claude-sonnet-5-5', { speed: 'fast' })).toBeNull();
  });
});

describe('one usage per API response', () => {
  const usage = { input_tokens: 2, output_tokens: 165, cache_read_input_tokens: 28_208, cache_creation_input_tokens: 29_259 };
  const block = (id: string, u: Record<string, number>) => ({ type: 'assistant', message: { id, model: 'claude-opus-5-5', usage: u } });

  it('counts a response split over several lines once, on its last line, at the max of its lines', () => {
    const a1 = block('msg_a', { ...usage, output_tokens: 12 });
    const a2 = block('msg_a', usage);
    const a3 = block('msg_a', usage);
    const b = block('msg_b', usage);
    const counted = pricing.usageByLine([a1, a2, a3, b]);
    expect([...counted.keys()]).toEqual([a3, b]);
    expect(counted.get(a3)?.output_tokens).toBe(165);
  });

  it('counts a response once across a session and its subagents', () => {
    const seen = new Set<string>();
    pricing.usageByLine([block('msg_a', usage)], seen);
    expect(pricing.usageByLine([block('msg_a', usage), block('msg_c', usage)], seen).size).toBe(1);
  });

  it('prices a real-shaped transcript: tokens counted once, cache reads at 0.05x', () => {
    const id = 'bbbbbbbb-0000-0000-0000-000000000002';
    const msg = (mid: string, content: unknown) => JSON.stringify({
      type: 'assistant',
      timestamp: '2026-12-01T10:01:00Z',
      requestId: `req_${mid}`,
      message: {
        id: mid,
        model: 'claude-opus-5-5',
        content: [content],
        usage: { input_tokens: 0, output_tokens: 1_000_000, cache_read_input_tokens: 10_000_000, cache_creation_input_tokens: 0, speed: 'standard', inference_geo: 'global' },
      },
    });
    writeFileSync(join(dir, `${id}.jsonl`), [
      JSON.stringify({ type: 'user', timestamp: '2026-12-01T10:00:00Z', message: { role: 'user', content: 'Build it' } }),
      // ONE API response written as three lines: thinking, text, tool call.
      msg('msg_1', { type: 'thinking', thinking: '' }),
      msg('msg_1', { type: 'text', text: 'On it.' }),
      msg('msg_1', { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }),
    ].join('\n'));
    mkdirSync(join(dir, id), { recursive: true });

    const { session, stages } = parser.parseTranscript(join(dir, `${id}.jsonl`));
    expect(session.tokens.output).toBe(1_000_000);
    expect(session.tokens.cacheRead).toBe(10_000_000);
    // 1M output × $20 + 10M cache reads × $0.20. Master charged ($25 + 10 × $0.50) × 3 lines = $90.
    expect(session.estCostUsd).toBeCloseTo(22, 4);
    expect(stages.reduce((sum, s) => sum + s.costUsd, 0)).toBeCloseTo(22, 4);
    expect(session.costBreakdown).toHaveLength(1);
    expect(session.costBreakdown[0]).toMatchObject({ model: 'claude-opus-5-5', source: 'main', costUsd: 22 });
    expect(session.costBreakdown[0].rates).toMatchObject({ input: 4, cacheRead: 0.2 });
    expect(session.costKnown).toBe(true);
  });

  it('flags an unpriced model as a partial cost', () => {
    const id = 'bbbbbbbb-0000-0000-0000-000000000003';
    writeFileSync(join(dir, `${id}.jsonl`), JSON.stringify({
      type: 'assistant', timestamp: '2026-12-01T10:01:00Z',
      message: { id: 'msg_x', model: 'claude-opus-9', usage: { output_tokens: 100 } },
    }));
    const { session } = parser.parseTranscript(join(dir, `${id}.jsonl`));
    expect(session.costKnown).toBe(false);
    expect(session.estCostUsd).toBe(0);
  });
});
