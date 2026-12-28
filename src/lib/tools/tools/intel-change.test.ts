import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ posted: [] as unknown[][], fail: '' }));
vi.mock('$lib/server/extracted-app', () => {
  class ExtractedAppError extends Error { detail?: string }
  return {
    ExtractedAppError,
    postToExtracted: async (...a: unknown[]) => {
      h.posted.push(a.slice(0, 3));
      if (h.fail) throw Object.assign(new ExtractedAppError('returned 409'), { detail: h.fail });
      return { before: { name: 'Old' } };
    },
  };
});
const { tools } = await import('../registry-internal');
await import('./intel-graph');
const { tierOf } = await import('../invoke-contract');
const { WHATSAPP_READ_TOOLS } = await import('$lib/integrations/whatsapp/tool-whitelist');
const tool = (n: string) => tools.find((t) => t.name === n)!;
const run = (n: string, args: Record<string, unknown>, principalId = 'owner') => tool(n).handler(args, { emit: () => {}, principalId });

describe('changing the graph', () => {
  beforeEach(() => Object.assign(h, { posted: [], fail: '' }));

  it('corrects lightly, deletes only after asking, and does neither for anyone else', async () => {
    expect(tierOf(tool('intel_correct'))).toMatchObject({ effect: 'mutate', confirm: 'light' });
    expect(tierOf(tool('intel_delete'))).toMatchObject({ effect: 'destructive', confirm: 'always' });
    for (const n of ['intel_correct', 'intel_delete']) {
      expect((await run(n, { id: 'e1', name: 'Ada' }, 'u_member')).success).toBe(false);
      expect((WHATSAPP_READ_TOOLS as readonly string[]).includes(n)).toBe(false);
    }
    expect(h.posted).toEqual([]);
  });

  it('sends only what was given', async () => {
    expect((await run('intel_correct', { id: 'e1', name: 'Ada L', type: '', summary: ' ' })).data).toMatchObject({ before: { name: 'Old' } });
    expect((await run('intel_correct', { id: 'e1', name: '' })).success).toBe(false);
    expect((await run('intel_delete', { id: 'e1', name: '' })).success).toBe(false);
    await run('intel_delete', { id: 'e1', name: 'Ada' });
    expect(h.posted).toEqual([
      ['jkai-core', '/api/jkai/service/graph', { id: 'e1', edit: { name: 'Ada L' } }],
      ['jkai-core', '/api/jkai/service/graph', { id: 'e1', name: 'Ada', delete: true }],
    ]);
  });

  it("passes on Core's own words", async () => {
    h.fail = 'That is called "Ada Lovelace"';
    expect((await run('intel_delete', { id: 'e1', name: 'Ada' })).error).toMatch(/not changed: That is called "Ada Lovelace"/);
  });
});
