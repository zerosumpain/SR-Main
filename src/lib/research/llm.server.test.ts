import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AllowanceSpent, runInStep } from '$lib/context/research-step';

const ai = vi.hoisted(() => ({ jsonCompletion: vi.fn(), chatCompletion: vi.fn(), streamCompletion: vi.fn(), groundedCompletion: vi.fn() }));
vi.mock('$lib/deepdive/ai', () => ai);
vi.mock('$lib/server/models/workload-settings', () => ({
  resolveResearchFastModel: async () => ({ modelId: 'fast-model' }),
  resolveResearchDeepModel: async () => ({ modelId: 'deep-model' }),
}));

const { askGrounded, askJson, askText } = await import('./llm.server');

const step = (left: number) => {
  const spend = { taken: 0 };
  return {
    spend,
    run: <T>(fn: () => Promise<T>) =>
      runInStep({ stepId: 's', sessionId: 'r', reservePaidSearch: async () => false, reserveModelCall: async () => spend.taken++ < left }, fn),
  };
};
const ask = { system: 's', user: 'u' };

beforeEach(() => vi.resetAllMocks());

describe('askJson', () => {
  it('asks once more after bad JSON or an empty reply, taking an allowance each time', async () => {
    ai.jsonCompletion.mockRejectedValueOnce(new SyntaxError('bad')).mockResolvedValueOnce({ a: 1 });
    const s = step(5);
    await expect(s.run(() => askJson(ask))).resolves.toEqual({ a: 1 });
    expect(s.spend.taken).toBe(2);
    expect(ai.jsonCompletion.mock.calls[0][2]).toMatchObject({ model: 'fast-model', maxTokens: 4096 });

    ai.jsonCompletion.mockReset().mockResolvedValue({});
    await expect(askJson(ask)).rejects.toThrow('usable answer');
    expect(ai.jsonCompletion).toHaveBeenCalledTimes(2);
  });

  it('keeps reasoning room and leaves the deep role to its own default', async () => {
    ai.jsonCompletion.mockResolvedValue([]);
    await expect(askJson({ ...ask, role: 'deep', maxTokens: 100 })).resolves.toEqual([]);
    expect(ai.jsonCompletion.mock.calls[0][2]).toMatchObject({ model: undefined, maxTokens: 3000 });
  });

  it('does not call a model once the allowance is spent', async () => {
    await expect(step(0).run(() => askJson(ask))).rejects.toBeInstanceOf(AllowanceSpent);
    await expect(step(0).run(() => askText(ask))).rejects.toBeInstanceOf(AllowanceSpent);
    await expect(step(0).run(() => askGrounded({ question: 'q' }))).rejects.toBeInstanceOf(AllowanceSpent);
    expect(Object.values(ai).every((f) => f.mock.calls.length === 0)).toBe(true);
  });
});

describe('askText and askGrounded', () => {
  it('uses the role asked for', async () => {
    ai.streamCompletion.mockResolvedValue({ text: 'quick' });
    ai.chatCompletion.mockResolvedValue('slow');
    await expect(askText(ask)).resolves.toBe('quick');
    await expect(askText({ ...ask, role: 'deep' })).resolves.toBe('slow');
  });

  it('searches on the free route and lists each link once', async () => {
    ai.groundedCompletion.mockResolvedValue({ text: 't', citations: [{ url: 'https://a.example/x', title: null }, { url: 'https://a.example/x' }] });
    await expect(askGrounded({ question: 'q' })).resolves.toEqual({ text: 't', links: [{ url: 'https://a.example/x', title: 'https://a.example/x' }] });
    expect(ai.groundedCompletion.mock.calls[0][2]).toMatchObject({ mode: 'free', model: undefined });
  });
});
