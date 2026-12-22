import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ env: { SCRAPER_SERVICE_TOKEN: 'synthetic-token-synthetic-token-01' } as Record<string, string | undefined>, verbs: [] as string[] }));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$lib/browser/session', () => ({
  isOnHomeserv: () => true,
  closeSession: async () => {},
  callVerb: async (verb: string) => (h.verbs.push(verb), { ok: true }),
}));
import { POST } from '../../../../src/routes/api/browser/+server';

const call = async (auth?: string) => {
  const request = new Request('http://x/api/browser', { method: 'POST', headers: auth ? { authorization: auth } : {}, body: JSON.stringify({ verb: 'open', args: {} }) });
  try {
    return (await POST({ request } as never)).status;
  } catch (err) {
    return (err as { status: number }).status;
  }
};

// The path is past the login gate, so this check is the only thing in front of
// a browser on the home network.
describe('POST /api/browser', () => {
  beforeEach(() => {
    h.verbs.length = 0;
    h.env.SCRAPER_SERVICE_TOKEN = 'synthetic-token-synthetic-token-01';
  });

  it('refuses a missing or wrong token without touching the browser', async () => {
    expect(await call()).toBe(401);
    expect(await call('Bearer nope')).toBe(401);
    expect(h.verbs).toEqual([]);
  });

  it('refuses everyone when no token is configured', async () => {
    h.env.SCRAPER_SERVICE_TOKEN = undefined;
    expect(await call('Bearer undefined')).toBeGreaterThanOrEqual(401);
    expect(await call()).toBeGreaterThanOrEqual(401);
    expect(h.verbs).toEqual([]);
  });

  it('serves the right token', async () => {
    expect(await call('Bearer synthetic-token-synthetic-token-01')).toBe(200);
    expect(h.verbs).toEqual(['open']);
  });
});
