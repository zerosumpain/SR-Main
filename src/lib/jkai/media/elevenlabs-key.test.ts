import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ saved: null as { value?: string } | null, env: { ELEVENLABS_API_KEY: 'from-env' } as Record<string, string>, down: false }));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async () => {
    if (h.down) throw new Error('no database');
    return h.saved;
  },
}));
import { getElevenLabsKey } from './elevenlabs-key';

// The page used to save this to keys.json, which production cannot write.
describe('getElevenLabsKey', () => {
  beforeEach(() => {
    h.saved = null;
    h.down = false;
  });
  it('uses the saved setting first', async () => {
    h.saved = { value: 'saved' };
    expect(await getElevenLabsKey()).toBe('saved');
  });
  it('falls back when nothing is saved, it was cleared, or there is no database', async () => {
    const fallback = await getElevenLabsKey();
    h.saved = { value: '' };
    expect(await getElevenLabsKey()).toBe(fallback);
    h.down = true;
    expect(await getElevenLabsKey()).toBe(fallback);
  });
});
