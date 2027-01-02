import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ settings: new Map<string, unknown>() }));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (key: string) => h.settings.get(key) ?? null,
  setSetting: async (key: string, value: unknown) => void h.settings.set(key, value),
  deleteSetting: async (key: string) => void h.settings.delete(key),
  clearSettingsCache: () => undefined,
}));
vi.mock('$lib/llm/keys', () => ({ loadKeys: () => ({}) }));
vi.mock('$lib/server/models/opencode-go-key', () => ({ OPENCODE_KEY_SETTING: 'opencode.api_key' }));
vi.mock('$lib/llm/opencode-go', () => ({ OPENCODE_LAST_REFUSAL_SETTING: 'opencode.last_refusal' }));

const { GET, POST } = await import('./+server');
const post = (body: unknown) =>
  POST({ request: new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) } as never);

beforeEach(() => h.settings.clear());

describe('the OpenCode key', () => {
  it('is trimmed and saved, and what was said about the old key is dropped', async () => {
    h.settings.set('opencode.last_refusal', { status: 403 });
    await post({ opencodeApiKey: '  a-new-key\n' });
    expect(h.settings.get('opencode.api_key')).toEqual({ value: 'a-new-key' });
    expect(h.settings.has('opencode.last_refusal')).toBe(false);
    expect(await (await GET({} as never)).text()).not.toContain('a-new-key');
  });

  it('is removed by saving it empty, and refused when it is not text', async () => {
    h.settings.set('opencode.api_key', { value: 'old' });
    await post({ opencodeApiKey: ' ' });
    expect(h.settings.has('opencode.api_key')).toBe(false);
    await expect(post({ opencodeApiKey: 7 })).rejects.toMatchObject({ status: 400 });
  });
});

describe('the Anthropic key', () => {
  it('is trimmed and saved, removed by saving it empty, and never sent back', async () => {
    await post({ anthropicApiKey: ' a-claude-key\n' });
    expect(h.settings.get('anthropic.api_key')).toEqual({ value: 'a-claude-key' });
    expect(await (await GET({} as never)).text()).not.toContain('a-claude-key');
    await post({ anthropicApiKey: '' });
    expect(h.settings.has('anthropic.api_key')).toBe(false);
  });
});

describe('an OpenCode Go model', () => {
  it('can be the site default, stored as its own provider', async () => {
    await post({ chatDefaultModelId: 'opencode-go/deepseek-v4.1-flash' });
    expect(h.settings.get('jkai.chat.default_model')).toEqual({
      provider: 'opencode-go',
      modelId: 'opencode-go/deepseek-v4.1-flash',
    });
  });

  it('cannot be the chat alternate, which has to be on OpenRouter', async () => {
    await expect(post({ chatAltOpenRouterModelId: 'opencode-go/deepseek-v4-pro' })).rejects.toMatchObject({ status: 400 });
  });
});
