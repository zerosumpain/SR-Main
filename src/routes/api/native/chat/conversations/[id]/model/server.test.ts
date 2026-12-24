import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The rows each query returns, in the order the endpoint asks for them. */
const h = vi.hoisted(() => ({ results: [] as unknown[][], key: 'a-key' as string | null }));

vi.mock('$lib/db', () => {
  const query = (rows: unknown[]) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(rows).then(ok) };
    for (const step of ['from', 'where', 'orderBy', 'limit']) q[step] = () => q;
    return q;
  };
  return { db: { select: () => query(h.results.shift() ?? []) } };
});
vi.mock('$lib/server/native-handler', () => ({
  withNativeAccess: (_scope: string, run: (...a: unknown[]) => unknown) => (event: unknown) => run(event, {}, 'owner'),
}));
vi.mock('$lib/jkai/chat-access.server', () => ({ requireConversation: vi.fn() }));
vi.mock('$lib/server/models/capabilities', () => ({ modelSupportsThinking: async () => true }));
vi.mock('$lib/server/models/workload-settings', () => ({
  resolveChatTurnModel: async () => ({ provider: 'openrouter', modelId: 'z-ai/glm-5.2' }),
}));
vi.mock('$lib/server/models/codex-discovery', () => ({ listCodexModels: async () => [] }));
vi.mock('$lib/server/models/settings', () => ({ isCodexEnabled: async () => false }));
vi.mock('$lib/server/models/opencode-go-key', () => ({ getOpencodeApiKey: async () => h.key }));

const { GET } = await import('./+server');
const PRO = 'opencode-go/deepseek-v4-pro';
const read = () =>
  (GET as unknown as (e: unknown) => Promise<{ current: { label: string }; levels: string[]; choices: Array<Record<string, string>> }>)({
    params: { id: 'one' },
  });

beforeEach(() => {
  h.key = 'a-key';
  h.results = [
    [{ modelProvider: 'opencode-go', modelId: PRO, thinkingLevel: null }],
    [{ cnt: 0 }],
    [{ provider: 'opencode-go', modelId: PRO }],
    [{ id: 'z-ai/glm-5.2', name: 'GLM 5.2' }],
  ];
});

describe('the phone’s model list', () => {
  it('offers the OpenCode Go models once, named for where they run', async () => {
    const reply = await read();
    expect(reply.choices).toEqual([
      { provider: 'openrouter', modelId: 'z-ai/glm-5.2', label: 'GLM 5.2', group: 'default' },
      { provider: 'opencode-go', modelId: 'opencode-go/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash (OpenCode Go)', group: 'opencode-go' },
      { provider: 'opencode-go', modelId: PRO, label: 'DeepSeek V4 Pro (OpenCode Go)', group: 'opencode-go' },
    ]);
    expect(reply.current.label).toBe('DeepSeek V4 Pro (OpenCode Go)');
    expect(reply.levels).toEqual(['high', 'max']);
  });

  it('does not offer the group without a key', async () => {
    h.key = null;
    expect((await read()).choices.map((c) => c.group)).toEqual(['default', 'recent']);
  });
});
