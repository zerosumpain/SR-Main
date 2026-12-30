import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { env } from '$env/dynamic/private';

/** The brain view for Core: 401 without the token, and only the sections asked for. */

const loadBrain = vi.fn(async (sections: readonly string[]) => ({ asked: sections }));
vi.mock('$lib/brain/view.server', async (original) => ({
  sectionsFrom: (await original<typeof import('$lib/brain/view.server')>()).sectionsFrom,
  loadBrain: (sections: readonly string[]) => loadBrain(sections),
}));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/brain/notes.server', () => ({
  loadNotePage: async (id: string) => (id === 'n1' ? { id } : null),
  loadRoundUpPage: async () => ({ at: null, held: [] }),
}));
vi.mock('$lib/brain/acts.server', () => ({ actsPage: async () => ({ acts: [] }) }));
vi.mock('$lib/today/brain-outside.server', () => ({ outside: {} }));
const his = vi.fn(async () => ({ people: ['Ada Lovelace'], named: ['Hill Street Music'] }));
vi.mock('$lib/brain/outside.server', () => ({ his: () => his() }));

const { GET } = await import('./+server');

const TOKEN = 'c'.repeat(48);
const mutableEnv = env as Record<string, string | undefined>;
const original = env.JKAI_INVOKE_TOKEN;

beforeEach(() => {
  mutableEnv.JKAI_INVOKE_TOKEN = TOKEN;
  loadBrain.mockClear();
});

afterAll(() => {
  if (original === undefined) delete mutableEnv.JKAI_INVOKE_TOKEN;
  else mutableEnv.JKAI_INVOKE_TOKEN = original;
});

async function call(token?: string, query = '') {
  const url = new URL(`https://example.test/api/platform/jkai/brain${query}`);
  const request = new Request(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  try {
    return await GET({ request, url } as Parameters<typeof GET>[0]);
  } catch (e) {
    return e as { status: number };
  }
}

describe('GET /api/platform/jkai/brain', () => {
  it('refuses a caller without the invoke token, before reading anything', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('x'.repeat(48))).status).toBe(401);
    expect(loadBrain).not.toHaveBeenCalled();
  });

  it('answers the sections asked for, unknown names ignored, and is never cached', async () => {
    const res = (await call(TOKEN, '?sections=runs,factory,bogus')) as Response;
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ asked: ['runs', 'factory'] });
  });

  it('answers one note, the round-up or what was done, and 404 for a note that is not there', async () => {
    expect(await ((await call(TOKEN, '?note=n1')) as Response).json()).toEqual({ id: 'n1' });
    expect((await call(TOKEN, '?note=nope')).status).toBe(404);
    expect(await ((await call(TOKEN, '?roundup=1')) as Response).json()).toEqual({ at: null, held: [] });
    expect(await ((await call(TOKEN, '?acts=1')) as Response).json()).toEqual({ acts: [] });
    expect((await call(undefined, '?acts=1')).status).toBe(401);
    expect((await call(undefined, '?note=n1')).status).toBe(401);
  });

  it('gives the names that must stay at home whole, or not at all', async () => {
    expect(await ((await call(TOKEN, '?names=1')) as Response).json()).toEqual({ people: ['Ada Lovelace'], named: ['Hill Street Music'] });
    expect((await call(undefined, '?names=1')).status).toBe(401);
    his.mockRejectedValueOnce(new Error('the diary could not be read whole'));
    await expect(call(TOKEN, '?names=1').then((r) => { if (r instanceof Error) throw r; return r; })).rejects.toThrow('could not be read whole');
  });
});
