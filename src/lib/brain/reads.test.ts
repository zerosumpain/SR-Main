// The list of whose words each read brings back, held to the registry: a new
// read tool is placed here or this fails. The chat app copies the same list.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { declaredTier } from '$lib/tools/declared-tier';
import { holdsOf, isPlaced, readsPrivate, readsStrangers } from './reads';

const HOOKS = fileURLToPath(new URL('../../hooks.server.ts', import.meta.url));

describe('whose words a read brings back', () => {
  it('places every registered read tool', async () => {
    const reg = await import('$lib/tools/registry');
    // The chat tools hooks.server.ts registers beside the registry.
    for (const [, path] of readFileSync(HOOKS, 'utf8').matchAll(/^import\s+['"]\$lib\/([\w/-]+\/chat-tools)['"];?\s*$/gm)) {
      await import(/* @vite-ignore */ new URL(`../${path}.ts`, import.meta.url).href);
    }
    const unplaced = reg.getTools().filter((t) => declaredTier(t).effect === 'read' && !isPlaced(t.name)).map((t) => t.name);
    expect(unplaced).toEqual([]);
  }, 120_000);

  it('tells private things from a stranger’s words, and treats what it does not know as both', () => {
    expect([readsPrivate('health_stats'), readsStrangers('health_stats')]).toEqual([true, false]);
    expect([readsPrivate('web_search'), readsStrangers('web_search')]).toEqual([false, true]);
    expect([readsPrivate('gmail_search'), readsStrangers('gmail_search')]).toEqual([true, true]);
    expect([readsPrivate('a_tool_nobody_has_placed'), readsStrangers('a_tool_nobody_has_placed')]).toEqual([true, true]);
    expect(holdsOf(['skills_list', 'tool_search'])).toEqual({ private: false, strangers: false });
    expect(holdsOf(['web_search', 'recall_memories'])).toEqual({ private: true, strangers: true });
  });
});
