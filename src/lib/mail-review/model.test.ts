import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GO, HAIKU, LUNA, SITE_MODEL } from './review';

const h = vi.hoisted(() => ({ usage: null as unknown, create: vi.fn(), key: 'k' as string | undefined, chat: vi.fn(), ctx: vi.fn() }));
vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { create: h.create }; } }));
vi.mock('$lib/server/models/anthropic-key', () => ({ getAnthropicApiKey: async () => h.key }));
vi.mock('$lib/server/models/codex-usage', () => ({ getCodexUsage: async () => h.usage }));
vi.mock('$lib/server/models/price-snapshot', () => ({ snapshotPrice: async () => null }));
vi.mock('$lib/server/models/workload-settings', () => ({ resolveWorkloadModel: async () => ({ provider: 'openrouter', modelId: 'a/b' }) }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: async (c: unknown) => { h.ctx(c); return { model: 'm', client: { chat: { completions: { create: h.chat } } } }; } }));
const { ask, planIsShort } = await import('./model.server');

const windows = (five: number, week: number) => ({ limitReached: false, windows: [{ usedPercent: five, windowSeconds: 18_000 }, { usedPercent: week, windowSeconds: 604_800 }] });
beforeEach(() => { h.key = 'k'; h.create.mockReset(); h.chat.mockReset(); h.ctx.mockReset(); });

describe('room in the plan', () => {
  it('waits at the limit, and when it cannot tell', async () => {
    h.usage = windows(10, 69);
    expect(await planIsShort(LUNA)).toBeNull();
    h.usage = windows(10, 71);
    expect(await planIsShort(LUNA)).toContain('71% of the ChatGPT plan’s week');
    h.usage = null;
    expect(await planIsShort(LUNA)).toContain('cannot see');
  });
  it('is nothing to do with a model that is not on it', async () => {
    h.usage = null;
    expect(await planIsShort(HAIKU)).toBeNull();
    expect(await planIsShort(SITE_MODEL)).toBeNull();
  });
});

describe('asking', () => {
  it('sends Haiku to Anthropic without a temperature, and prices it', async () => {
    h.create.mockResolvedValue({ content: [{ type: 'text', text: '[]' }], stop_reason: 'end_turn', usage: { input_tokens: 1_000_000, output_tokens: 1_000_000 } });
    const a = await ask('mail-review', 's', 'p', HAIKU);
    expect(a.text).toBe('[]');
    expect(a.usd).toBeCloseTo(0.6);
    expect(h.create.mock.calls[0][0]).toMatchObject({ model: 'claude-haiku-5-5', thinking: { type: 'disabled' } });
    expect(h.create.mock.calls[0][0]).not.toHaveProperty('temperature');
    expect(h.chat).not.toHaveBeenCalled();
  });
  it('never quietly reads with something else when there is no key', async () => {
    h.key = undefined;
    await expect(ask('mail-review', 's', 'p', HAIKU)).rejects.toThrow('no Anthropic key');
    expect(h.chat).not.toHaveBeenCalled();
  });
  it('gives OpenCode Go room to think, and counts only what it charged', async () => {
    h.chat.mockResolvedValue({ choices: [{ message: { content: '[]' }, finish_reason: 'stop' }], usage: { prompt_tokens: 9, completion_tokens: 9 } });
    expect((await ask('mail-review', 's', 'p', GO)).usd).toBe(0);
    expect(h.ctx).toHaveBeenCalledWith({ provider: 'opencode-go', modelId: GO });
    expect(h.chat.mock.calls[0][0].max_tokens).toBeGreaterThan(16_000);
    h.chat.mockResolvedValue({ choices: [{ message: { content: '[]' }, finish_reason: 'stop' }], usage: { cost: 0.004 } });
    expect((await ask('mail-review', 's', 'p', GO)).usd).toBe(0.004);
  });
  it('sends Luna to the plan', async () => {
    h.chat.mockResolvedValue({ choices: [{ message: { content: '[]' }, finish_reason: 'stop' }], usage: {} });
    expect(await ask('mail-review', 's', 'p', LUNA)).toEqual({ text: '[]', usd: 0 });
    expect(h.ctx).toHaveBeenCalledWith({ provider: 'codex', modelId: LUNA });
  });
});
