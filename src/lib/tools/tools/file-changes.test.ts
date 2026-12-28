import { beforeEach, describe, expect, it, vi } from 'vitest';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const h = vi.hoisted(() => ({ rows: [] as Array<{ id: string; name: string; permissions: unknown }>, calls: [] as unknown[][] }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: async () => h.rows }) }) } }));
vi.mock('$lib/server/access', () => ({ getOwnerEmails: () => ['owner@example.invalid'] }));
vi.mock('$lib/drive/native-drive', () => ({
  uploadFile: async (...a: unknown[]) => (h.calls.push(['save', ...a]), { file: { id: A, path: 'House/list (2).md', sizeBytes: 3 }, duplicate: false }),
  renameOrMove: async (_c: unknown, id: string, input: { name: string | null; folder: string | null }) => {
    h.calls.push(['move', id, input]);
    if (id === B) throw Object.assign(new Error('That name is taken here.'));
    return { file: { path: `${input.folder ? `${input.folder}/` : ''}${input.name ?? 'a.md'}` } };
  },
  deleteOne: async (_c: unknown, id: string) => void h.calls.push(['delete', id]),
}));

const { tools } = await import('../registry-internal');
await import('./file-changes');
const { MEMBER_SAFE_TOOLS, tierOf } = await import('../invoke-contract');
const { WHATSAPP_READ_TOOLS } = await import('$lib/integrations/whatsapp/tool-whitelist');
const run = (name: string, args: Record<string, unknown>, principalId = 'owner') => tools.find((t) => t.name === name)!.handler(args, { emit: () => {}, principalId });

beforeEach(() => {
  h.calls = [];
  h.rows = [{ id: A, name: 'Old/a.md', permissions: { read: true, write: false } }];
});

describe('Drive changes from chat', () => {
  it('deletes only behind a card, and none is offered to a member or WhatsApp', async () => {
    const tier = (n: string) => tierOf(tools.find((t) => t.name === n)!);
    expect(tier('file_save')).toMatchObject({ effect: 'mutate', confirm: 'light' });
    expect(tier('file_move')).toMatchObject({ effect: 'mutate', confirm: 'light' });
    expect(tier('file_delete')).toMatchObject({ effect: 'destructive', confirm: 'always' });
    for (const n of ['file_save', 'file_move', 'file_delete']) {
      expect(MEMBER_SAFE_TOOLS.includes(n)).toBe(false);
      expect((WHATSAPP_READ_TOOLS as readonly string[]).includes(n)).toBe(false);
      expect((await run(n, { ids: [A], id: A, name: 'a.md', content: 'x' }, 'u_member')).success).toBe(false);
    }
    expect(h.calls).toEqual([]);
  });

  it('saves text and says the name it really got', async () => {
    expect(await run('file_save', { name: 'list.md', folder: '/House/', content: 'abc' })).toMatchObject({ success: true, data: { name: 'House/list (2).md' } });
    expect(h.calls[0][2]).toMatchObject({ space: 'mine', folder: 'House', filename: 'list.md', mimeType: 'text/markdown' });
    for (const bad of [{ name: 'a/b.md', content: 'x' }, { name: 'run.exe', content: 'x' }, { name: 'a.md', content: ' ' }]) expect((await run('file_save', bad)).success).toBe(false);
  });

  it('moves files, says how to put them back, and names the ones that would not go', async () => {
    h.rows.push({ id: B, name: 'b.md', permissions: null });
    const r = await run('file_move', { ids: [A, B], folder: 'New', name: '' });
    expect(r.data).toMatchObject({ moved: [{ from: 'Old/a.md', to: 'New/a.md' }], failed: [{ name: 'b.md', why: 'That name is taken here.' }], undo: [{ ids: [A], folder: 'Old', name: 'a.md' }] });
    await run('file_move', { ids: [A], folder: '/', name: 'c.md' });
    expect(h.calls.at(-1)).toEqual(['move', A, { space: 'mine', name: 'c.md', folder: '' }]);
    await run('file_move', { ids: [A], folder: '', name: 'c.md' });
    expect(h.calls.at(-1)).toEqual(['move', A, { space: 'mine', name: 'c.md', folder: null }]);
    expect((await run('file_move', { ids: [A], folder: '', name: '' })).success).toBe(false);
  });

  it('leaves alone a file he keeps from assistants, and one that is not his', async () => {
    h.rows = [{ id: A, name: 'secret.md', permissions: { read: false } }];
    expect((await run('file_move', { ids: [A], folder: 'x' })).error).toMatch(/switched off/);
    expect((await run('file_delete', { id: A, name: 'secret.md' })).success).toBe(false);
    expect((await run('file_move', { ids: [B], folder: 'x' })).error).toMatch(/No file/);
    expect(h.calls).toEqual([]);
  });

  it('deletes only the file whose name he was shown', async () => {
    expect((await run('file_delete', { id: A, name: 'other.md' })).error).toMatch(/Old\/a\.md/);
    expect(h.calls).toEqual([]);
    expect((await run('file_delete', { id: A, name: 'Old/a.md' })).data).toEqual({ deleted: 'Old/a.md' });
  });
});
