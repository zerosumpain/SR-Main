import { describe, it, expect, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: async () => ({}) }));
vi.mock('$lib/context/activity', () => ({ withActivity: (_: string, f: () => unknown) => f() }));
vi.mock('$lib/server/models/workload-settings', () => ({ resolveChatMaintenanceModel: async () => ({}) }));

const { cleanMemory, parseMemoryChange, listChatMemories, deleteChatMemories } = await import('./chat-memory.server');

describe('group memory', () => {
  it('reads the model reply leniently and bounds it', () => {
    expect(parseMemoryChange('sure: {"add": ["Gracie is vegan", ""], "remove": [2, 2, 9, 0, "x"]}', 3)).toEqual({ add: ['Gracie is vegan'], remove: [2] });
    expect(parseMemoryChange('no json here', 3)).toEqual({ add: [], remove: [] });
    expect(parseMemoryChange('{bad json}', 3)).toEqual({ add: [], remove: [] });
    expect(cleanMemory('  a\n b  ')).toBe('a b');
  });

  it('refuses any key that is not one chat — never a wildcard or the owner', async () => {
    for (const k of ['owner', '', '%', 'u_wag-%', 'u_wag-1 OR 1=1']) {
      await expect(listChatMemories(k)).rejects.toThrow(/not a chat key/);
      await expect(deleteChatMemories(k, ['x'])).rejects.toThrow(/not a chat key/);
    }
  });
});
