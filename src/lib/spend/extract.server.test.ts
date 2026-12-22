import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearReasoningMandatoryForTest } from '$lib/models/thinking';

const h = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>>, mustThink: false, reply: { content: 'ok', finish: 'stop' } }));
vi.mock('$lib/server/models/workload-settings', () => ({ resolveExtractionModel: async () => ({ provider: 'openrouter', modelId: 'example/flash' }) }));
vi.mock('$lib/context/activity', () => ({ withActivity: (_tag: string, fn: () => unknown) => fn() }));
vi.mock('$lib/llm/client', () => ({
  getLLMClient: async () => ({
    model: 'example/flash',
    client: {
      chat: {
        completions: {
          create: async (body: Record<string, unknown>) => {
            h.calls.push(body);
            if (h.mustThink && (body.reasoning as { enabled?: boolean }).enabled === false) throw Object.assign(new Error('400 Reasoning is mandatory for this endpoint'), { status: 400 });
            return { choices: [{ message: { content: h.reply.content }, finish_reason: h.reply.finish }] };
          },
        },
      },
    },
  }),
}));
import { extractText } from './extract.server';

describe('extractText', () => {
  beforeEach(() => {
    h.calls = [];
    h.mustThink = false;
    h.reply = { content: 'ok', finish: 'stop' };
    clearReasoningMandatoryForTest();
  });
  it('asks without thinking', async () => {
    expect(await extractText('s', 'p', { maxTokens: 1000 })).toBe('ok');
    expect(h.calls).toMatchObject([{ max_tokens: 1000, reasoning: { enabled: false } }]);
  });
  it('gives a model that must think room to, and remembers it', async () => {
    h.mustThink = true;
    await extractText('s', 'p', { maxTokens: 1000 });
    await extractText('s', 'p', { maxTokens: 1000 });
    expect(h.calls.map((c) => [c.max_tokens, c.reasoning])).toEqual([[1000, { enabled: false }], [5000, { effort: 'low' }], [5000, { effort: 'low' }]]);
  });
  it('says so when nothing, or only part, came back', async () => {
    h.reply = { content: '', finish: 'stop' };
    await expect(extractText('s', 'p', { maxTokens: 1000 })).rejects.toThrow(/ran out of room/);
    h.reply = { content: '[{"n":1', finish: 'length' };
    await expect(extractText('s', 'p', { maxTokens: 1000 })).rejects.toThrow(/ran out of room/);
  });
});
