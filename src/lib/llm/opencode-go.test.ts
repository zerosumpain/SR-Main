import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeOpencode, FAKE_KEY } from '../../../tests/fixtures/fake-opencode.mjs';

/**
 * Against a real HTTP server that answers as OpenCode documents, through the
 * real SDK, so what is checked is what leaves the process.
 */
const h = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  ledger: [] as Array<Record<string, unknown>>,
  twinCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (key: string) => h.settings.get(key) ?? null,
  setSetting: async (key: string, value: unknown) => void h.settings.set(key, value),
}));
vi.mock('$lib/llm/usage-log', () => ({ recordDurableLLMCall: (row: Record<string, unknown>) => void h.ledger.push(row) }));
vi.mock('$lib/llm/model-source', () => ({ loadCatalogue: async () => [] }));
vi.mock('$lib/llm/client-shared', () => ({
  clearLLMClientCache: () => undefined,
  getLLMClient: async (ctx: { modelId: string }) => ({
    model: ctx.modelId,
    client: {
      chat: {
        completions: {
          create: async (body: Record<string, unknown>) => {
            h.twinCalls.push(body);
            return { model: body.model, choices: [{ message: { content: 'from OpenRouter' } }] };
          },
        },
      },
    },
  }),
}));

const { getLLMClient, clearLLMClientCache } = await import('$lib/llm/client');
const { clearOpencodeGoUsageCache, getOpencodeGoUsage } = await import('$lib/server/models/opencode-go-usage');
const { withChatContext } = await import('$lib/context/chat');
const { withActivity } = await import('$lib/context/activity');
const { toOpencodeGoRequest, opencodeGoIsStandingAside, OPENCODE_LAST_REFUSAL_SETTING } = await import('./opencode-go');

const fake = createFakeOpencode();
const FLASH = { provider: 'opencode-go' as const, modelId: 'opencode-go/deepseek-v4.1-flash' };
const PRO = { provider: 'opencode-go' as const, modelId: 'opencode-go/deepseek-v4-pro' };
const messages = [{ role: 'user' as const, content: 'Say hi' }];
const sent = () => fake.state.seen.filter((r: { url: string }) => r.url.endsWith('/chat/completions'));

async function ask(ctx = FLASH as { provider: 'opencode-go'; modelId: string }, extra: Record<string, unknown> = {}) {
  const { client, model } = await getLLMClient(ctx);
  return client.chat.completions.create({ model, messages, ...extra } as never) as unknown as {
    choices: Array<{ message: { content: string } }>;
    usage?: Record<string, unknown>;
  };
}

beforeAll(async () => {
  await new Promise<void>((ready) => fake.server.listen(0, '127.0.0.1', ready));
  process.env.OPENCODE_GO_BASE_URL = `http://127.0.0.1:${(fake.server.address() as AddressInfo).port}`;
});
afterAll(() => {
  delete process.env.OPENCODE_GO_BASE_URL;
  fake.server.close();
});
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  Object.assign(fake.state, { mode: 'ok', seen: [] });
  h.settings.clear();
  h.settings.set('opencode.api_key', { value: FAKE_KEY });
  h.ledger.length = 0;
  h.twinCalls.length = 0;
  clearLLMClientCache();
  clearOpencodeGoUsageCache();
});

describe('a call inside the plan', () => {
  it('is answered by Go and recorded without a price', async () => {
    const reply = await ask();
    expect(reply.choices[0].message.content).toContain('deepseek-v4.1-flash');
    expect(h.twinCalls).toEqual([]);
    expect(h.ledger).toHaveLength(1);
    expect(h.ledger[0]).toMatchObject({
      provider: 'opencode-go',
      model: 'deepseek-v4.1-flash',
      tokensInput: 1200,
      tokensOutput: 80,
      cacheReadTokens: 1000,
      reasoningTokens: 50,
      costUsd: null,
    });
  });

  it('streams, with the thinking where the site looks for it and the same ledger row', async () => {
    const stream = (await ask(FLASH, { stream: true })) as unknown as AsyncIterable<{
      choices: Array<{ delta: { content?: string; reasoning?: string } }>;
    }>;
    let text = '';
    let thought = '';
    for await (const chunk of stream) {
      text += chunk.choices[0]?.delta.content ?? '';
      thought += chunk.choices[0]?.delta.reasoning ?? '';
    }
    expect(text).toBe('The stand-in answered as deepseek-v4.1-flash.');
    expect(thought).toBe('Thinking.');
    expect(h.ledger).toHaveLength(1);
    expect(h.ledger[0]).toMatchObject({ costUsd: null, tokensInput: 1200, cacheReadTokens: 1000 });
    expect(h.ledger[0].ttftMs).toEqual(expect.any(Number));
  });

  it('keeps the cost of a call OpenCode charged to the balance', async () => {
    fake.state.mode = 'balance';
    await ask();
    expect(h.ledger[0].costUsd).toBe(0.00021);
  });
});

describe('what leaves the process', () => {
  it('says what it is and nothing about whose, with one opaque session per conversation', async () => {
    process.env.OPENAI_ORG_ID = 'org-someone-else';
    try {
      const inThread = (conversationId: string) => withChatContext({ conversationId } as never, () => ask());
      await inThread('conversation-one');
      await inThread('conversation-one');
      await inThread('conversation-two');
      await withActivity('mail-triage', () => ask());
    } finally {
      delete process.env.OPENAI_ORG_ID;
    }
    const headers = sent().map((r: { headers: Record<string, string> }) => r.headers);
    const sessions = headers.map((x: Record<string, string>) => x['x-opencode-session']);
    expect(headers[0]['user-agent']).toBe('personal-assistant/1.0');
    expect(headers[0]).not.toHaveProperty('openai-organization');
    expect(sessions[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(sessions[1]).toBe(sessions[0]);
    expect(new Set(sessions).size).toBe(3);
    expect(JSON.stringify(headers)).not.toMatch(/conversation-one|mail-triage/);
  });

  it('translates OpenRouter fields and drops the ones Go has no use for', () => {
    const body = toOpencodeGoRequest({
      model: PRO.modelId,
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
        { role: 'assistant', content: 'c', reasoning: 'because', reasoning_details: [{}] },
      ],
      reasoning: { effort: 'medium' },
      provider: { sort: 'throughput' },
      plugins: [{ id: 'web' }],
      user: 'someone',
      max_completion_tokens: 5000,
      response_format: { type: 'json_object' },
    });
    expect(body).toEqual({
      model: 'deepseek-v4-pro',
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b', reasoning_content: '' },
        { role: 'assistant', content: 'c', reasoning_content: 'because' },
      ],
      reasoning_effort: 'high',
      max_tokens: 5000,
      response_format: { type: 'json_object' },
    });
    expect(toOpencodeGoRequest({ model: FLASH.modelId, messages, reasoning: { enabled: false } }).reasoning_effort).toBe('low');
    expect(toOpencodeGoRequest({ model: FLASH.modelId, messages })).not.toHaveProperty('reasoning_effort');
  });
});

describe('when Go will not answer', () => {
  it('uses the same model on OpenRouter when there is no key, and sends OpenCode nothing', async () => {
    h.settings.delete('opencode.api_key');
    const reply = await ask(PRO, { reasoning_effort: 'max' });
    expect(reply.choices[0].message.content).toBe('from OpenRouter');
    expect(h.twinCalls[0]).toMatchObject({ model: 'deepseek/deepseek-v4-pro', reasoning: { effort: 'high' } });
    expect(h.twinCalls[0]).not.toHaveProperty('reasoning_effort');
    expect(fake.state.seen).toEqual([]);
  });

  it('answers a spent window from OpenRouter at once, then waits for the reset', async () => {
    fake.state.mode = 'limit';
    const startedAt = Date.now();
    expect((await ask()).choices[0].message.content).toBe('from OpenRouter');
    // The SDK would otherwise sleep out the 30 second Retry-After.
    expect(Date.now() - startedAt).toBeLessThan(5_000);
    expect(sent()).toHaveLength(1);
    // The window resets in 2.5 hours; ask again after 30 minutes regardless.
    await vi.waitFor(() => expect(opencodeGoIsStandingAside('deepseek-v4.1-flash', Date.now() + 25 * 60_000)).toBe(true));
    expect(opencodeGoIsStandingAside('deepseek-v4.1-flash', Date.now() + 31 * 60_000)).toBe(false);

    fake.state.mode = 'ok';
    await ask(PRO);
    expect(sent()).toHaveLength(1); // one allowance, so every model stands aside
    expect(h.twinCalls).toHaveLength(2);
  });

  it('stands aside for one model when only that one is refused', async () => {
    fake.state.mode = 'forbidden';
    await ask(FLASH);
    expect(opencodeGoIsStandingAside('deepseek-v4.1-flash')).toBe(true);
    expect(opencodeGoIsStandingAside('deepseek-v4-pro')).toBe(false);
    expect(h.settings.get(OPENCODE_LAST_REFUSAL_SETTING)).toMatchObject({
      status: 403,
      model: 'deepseek-v4.1-flash',
      message: expect.stringContaining('not available in your regions'),
    });
  });

  it('stands aside for every model when the key has no plan, until the key changes', async () => {
    fake.state.mode = 'no-plan';
    await ask(FLASH);
    expect(opencodeGoIsStandingAside('deepseek-v4-pro')).toBe(true);
    fake.state.mode = 'ok';
    h.settings.set('opencode.api_key', { value: 'another-key' });
    await ask(FLASH);
    expect(sent()).toHaveLength(2);
  });

  it('does not hide an error that would be the same anywhere', async () => {
    const { client, model } = await getLLMClient(FLASH);
    fake.state.mode = 'down';
    await expect(client.chat.completions.create({ model, messages }, { maxRetries: 0 })).rejects.toMatchObject({ status: 503 });
    expect(h.twinCalls).toEqual([]);
  });
});

describe('the usage reading', () => {
  it('reports the three windows and never the key', async () => {
    const reading = await getOpencodeGoUsage();
    expect(reading.usage?.windows.map((w) => [w.id, w.usedPercent, w.limitReached])).toEqual([
      ['rolling', 30, false],
      ['weekly', 45, false],
      ['monthly', 50, false],
    ]);
    expect(JSON.stringify(reading)).not.toContain(FAKE_KEY);
  });

  it('keeps the last good reading, and says why the newest failed', async () => {
    const first = await getOpencodeGoUsage();
    fake.state.mode = 'no-plan';
    const second = await getOpencodeGoUsage({ fresh: true });
    expect(second.usage).toEqual(first.usage);
    expect(second.problem).toMatch(/no Go subscription/);
  });

  it('does not show one key the figures of another', async () => {
    await getOpencodeGoUsage();
    h.settings.set('opencode.api_key', { value: 'another-key' });
    expect(await getOpencodeGoUsage()).toEqual({
      configured: true,
      usage: null,
      problem: 'OpenCode does not recognise this key.',
    });
    h.settings.delete('opencode.api_key');
    expect(await getOpencodeGoUsage()).toEqual({ configured: false, usage: null, problem: null });
  });
});
