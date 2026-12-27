import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => new Map<string, unknown>());
const OWNERS = ['john@example.test', 'john.work@example.test'];

vi.mock('$lib/server/access', () => ({ isOwnerEmail: (e: string) => OWNERS.includes(e), getOwnerEmails: () => OWNERS }));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (k: string) => {
    if (settings.get(k) === 'broken') throw new Error('no database');
    return settings.get(k) ?? null;
  },
  setSetting: async (k: string, v: unknown) => void settings.set(k, v),
  deleteSetting: async (k: string) => void settings.delete(k),
}));
vi.mock('./roster.server', () => ({
  familyId: (e: string) => `f_${e}`,
  familyRoster: async () => [
    { id: 'f_kid@example.test', email: 'kid@example.test', name: 'Kid' },
    { id: 'f_john@example.test', email: 'john@example.test', name: 'John' },
  ],
}));

const { activeBlocks } = await import('./message-blocks');
const { blocksOf, notBlocking, setBlock } = await import('./message-blocks.server');
const now = new Date('2026-12-27T18:00:00Z');
const later = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

beforeEach(() => settings.clear());

describe('a block', () => {
  it('ends by itself', async () => {
    await setBlock('karen@example.test', 'f_kid@example.test', 1, now);
    expect(await blocksOf('karen@example.test', later(0.9))).toHaveLength(1);
    expect(await blocksOf('karen@example.test', later(1))).toEqual([]);
  });

  it('is replaced, not added to, by a second one', async () => {
    await setBlock('karen@example.test', 'f_kid@example.test', 1, now);
    const blocks = await setBlock('karen@example.test', 'f_kid@example.test', 24, now);
    expect(blocks?.map((b) => b.until)).toEqual([later(24).toISOString()]);
  });

  it("keeps the sender off the blocker's phones only", async () => {
    await setBlock('karen@example.test', 'f_kid@example.test', 8, now);
    const everyone = ['karen@example.test', 'john@example.test'];
    expect(await notBlocking(everyone, 'kid@example.test', now)).toEqual(['john@example.test']);
    expect(await notBlocking(everyone, 'robin@example.test', now)).toEqual(everyone);
    expect(await notBlocking(everyone, 'kid@example.test', later(8))).toEqual(everyone);
  });

  it('treats the owner as one person at every address, blocked or blocking', async () => {
    await setBlock('kid@example.test', 'f_john.work@example.test', 8, now);
    expect(await notBlocking(['kid@example.test'], 'john.work@example.test', now)).toEqual([]);
    await setBlock('john.work@example.test', 'f_kid@example.test', 8, now);
    expect(await notBlocking(OWNERS, 'kid@example.test', now)).toEqual([]);
  });

  it('sends when the blocks cannot be read', async () => {
    settings.set('family.messageBlocks.karen@example.test', 'broken');
    expect(await notBlocking(['karen@example.test'], 'kid@example.test', now)).toEqual(['karen@example.test']);
    expect(activeBlocks({ nonsense: true }, now)).toEqual([]);
  });
});
