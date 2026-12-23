import { describe, it, expect, vi } from 'vitest';

/**
 * The served configuration is an allow-list and must never carry a credential,
 * even when the database hands one back.
 */
const h = vi.hoisted(() => ({
  rows: [
    { key: 'jkai.chat.default_model', value: { modelId: 'deepseek/deepseek-v4-flash' } },
    { key: 'jkai.projects.chat_model', value: { modelId: 'z-ai/glm-5.2' } },
    { key: 'codex.enabled', value: { enabled: true } },
    // Neither the key nor an id only this site can call may be served.
    { key: 'opencode.api_key', value: { value: 'oc_sk_should_never_leave' } },
    {
      key: 'jkai.routing.assignments',
      value: { chat: { provider: 'opencode-go', modelId: 'opencode-go/deepseek-v4-pro' }, deep: ['opencode-go/deepseek-v4.1-flash'] },
    },
    // What a widened query might return; the snapshot must still drop them.
    { key: 'openrouter.api_key', value: { value: 'sk-or-should-never-leave' } },
    { key: 'jkai.secret_model', value: { modelId: 'x' } },
    { key: 'whatsapp.bridge', value: { url: 'http://x' } },
  ],
}));

vi.mock('$lib/db', () => ({
  db: { select: () => ({ from: () => ({ where: async () => h.rows }) }) },
}));
vi.mock('$lib/llm/model-source', () => ({
  loadCatalogue: async () => [
    { id: 'a/b', promptPrice: 1e-7, completionPrice: 2e-7, maxCompletionTokens: 8192, inputModalities: ['text'], modality: 'text->text', supportedParameters: ['reasoning'] },
  ],
}));
vi.mock('./settings', () => ({
  resolveDefaultModel: async () => ({ provider: 'openrouter', modelId: 'deepseek/deepseek-v4-flash' }),
  isCodexEnabled: async () => true,
}));
vi.mock('./workload-settings', () => ({
  resolveWorkloadModel: async (def: { id: string }) => {
    if (def.id === 'vision') throw new Error('boom');
    if (def.id === 'daydream') return { provider: 'opencode-go', modelId: 'opencode-go/deepseek-v4.1-flash' };
    return { provider: 'openrouter', modelId: `m/${def.id}` };
  },
}));

const { buildModelConfigSnapshot, isServedSettingKey, SERVED_SETTING_KEYS } = await import('./service-config');

describe('model service configuration', () => {
  it('never serves a credential-shaped key', async () => {
    const snap = await buildModelConfigSnapshot(new Date('2026-10-02T12:00:00Z'));
    expect(JSON.stringify(snap)).not.toContain('sk-or-should-never-leave');
    expect(Object.keys(snap.settings).sort()).toEqual(['codex.enabled', 'jkai.chat.default_model', 'jkai.projects.chat_model', 'jkai.routing.assignments']);
    expect(isServedSettingKey('openrouter.api_key')).toBe(false);
    expect(SERVED_SETTING_KEYS).not.toContain('openrouter.api_key');
  });

  it('serves the OpenRouter twin of an OpenCode Go model, at any depth', async () => {
    const snap = await buildModelConfigSnapshot(new Date('2026-12-23T12:00:00Z'));
    expect(JSON.stringify(snap)).not.toMatch(/opencode|oc_sk_/);
    expect(snap.settings['jkai.routing.assignments']).toEqual({
      chat: { provider: 'openrouter', modelId: 'deepseek/deepseek-v4-pro' },
      deep: ['deepseek/deepseek-v4.1-flash-1214'],
    });
    expect(snap.resolved.workloads.daydream).toEqual({
      provider: 'openrouter',
      modelId: 'deepseek/deepseek-v4.1-flash-1214',
    });
  });

  it('includes the resolution, the codex flag and the catalogue', async () => {
    const snap = await buildModelConfigSnapshot(new Date('2026-10-02T12:00:00Z'));
    expect(snap.contract).toBe(1);
    expect(snap.resolved.codexEnabled).toBe(true);
    expect(snap.resolved.defaultModel.modelId).toBe('deepseek/deepseek-v4-flash');
    expect(snap.resolved.workloads['project-chat']).toEqual({ provider: 'openrouter', modelId: 'm/project-chat' });
    // One role that fails to resolve is left to the application's fallback.
    expect(snap.resolved.workloads.vision).toBeUndefined();
    expect(snap.catalogue[0]).toMatchObject({ id: 'a/b', maxCompletionTokens: 8192 });
  });

  it('serves every workload key in the registry and the routing keys', () => {
    expect(SERVED_SETTING_KEYS).toContain('jkai.projects.chat_model');
    expect(SERVED_SETTING_KEYS).toContain('jkai.routing.assignments');
    expect(SERVED_SETTING_KEYS).toContain('jkai.chat.thinking_level');
  });
});
