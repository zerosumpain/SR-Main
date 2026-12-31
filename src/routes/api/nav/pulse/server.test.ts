import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ owner: true, needs: 2 as number | null, loadToday: vi.fn() }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: async () => h.owner }));
vi.mock('$lib/today/today.server', () => ({ loadToday: h.loadToday }));
vi.mock('$lib/today/brain-outside.server', () => ({ outside: { needs: async () => h.needs } }));

const SECRET = 'A private title';
const today = {
  needsYou: { daydream: { waiting: [{ title: SECRET }] }, deliveries: [{ id: 'b1', title: SECRET, detail: SECRET }] },
  workflows: { ran: 14, failed: 1, running: 0, waiting: [], rows: [{ title: SECRET, error: SECRET, lastStatus: 'failed', running: false }], next: { title: SECRET } },
  connections: { needsAttention: 1, items: [{ name: SECRET }] },
  briefing: { day: '2026-12-21', headline: SECRET },
};

let GET: typeof import('./+server').GET;
const call = async () => (await GET({} as Parameters<typeof GET>[0])) as Response;

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-12-21T20:00:00Z') });
  vi.resetModules();
  h.owner = true;
  h.needs = 2;
  h.loadToday.mockReset().mockResolvedValue(today);
  ({ GET } = await import('./+server'));
});
afterEach(() => void vi.useRealTimers());

describe('GET /api/nav/pulse', () => {
  it('is the owner’s alone, and reads nothing for anyone else', async () => {
    h.owner = false;
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ places: {} });
    expect(h.loadToday).not.toHaveBeenCalled();
  });

  it('answers in counts and phrases, never a title or an error', async () => {
    const res = await call();
    const body = await res.json();
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(body).toEqual({
      at: '2026-12-21T20:00:00.000Z',
      places: {
        '/jkai': { text: '2 waiting for you', needsYou: true },
        '/releases/work': { text: '1 to test', needsYou: true },
        '/jkai/canvas': { text: '1 failed today', needsYou: true },
        '/admin/connections': { text: '1 needs fixing', needsYou: true },
        '/jkai/daydreams/briefing': { text: "Today's is in", needsYou: false },
      },
    });
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it('reads once a minute, and leaves out a part that failed', async () => {
    h.needs = null;
    h.loadToday.mockResolvedValue({ needsYou: null, workflows: { ran: 14, failed: 0, running: 0, waiting: [], rows: [] }, connections: null, briefing: null });
    await call();
    expect((await (await call()).json()).places).toEqual({ '/jkai/canvas': { text: '14 ran today', needsYou: false } });
    expect(h.loadToday).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61_000);
    await call();
    expect(h.loadToday).toHaveBeenCalledTimes(2);
  });

  it('says so, without detail, when the read fails, and asks again next time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.loadToday.mockRejectedValueOnce(new Error(SECRET));
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain(SECRET);
    expect((await call()).status).toBe(200);
  });
});
