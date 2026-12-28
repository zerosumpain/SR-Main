import { beforeEach, describe, expect, it, vi } from 'vitest';

const owner = vi.hoisted(() => ({ is: false }));
const read = vi.hoisted(() => vi.fn());
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: async () => owner.is }));
vi.mock('$lib/home/presence/trip-log.server', () => ({
  monthsKept: async () => ['2026-11'],
  loadLog: read,
  loadTrip: read,
  tripHealth: async () => null,
  tripPath: async () => [],
}));

import { load as list } from './+page.server';
import { load as compare } from './compare/+page.server';
import { load as one } from './[id]/+page.server';

const view = { trips: [], days: [], people: [{ subject: 'alex', name: 'Alex', email: null, child: false }], stale: false, places: { club: { name: 'Club', category: 'sport', lat: 0, lon: 0, radiusM: 50 } }, homeId: 'home' };
const event = (path: string, params = {}) => ({ url: new URL(`https://example.test${path}`), params, setHeaders: vi.fn() }) as never;

describe('who may read the trips', () => {
  beforeEach(() => { read.mockReset(); });
  it('refuses anyone but the owner before reading anything', async () => {
    owner.is = false;
    await expect(list(event('/home/people/patterns/trips'))).rejects.toMatchObject({ status: 403 });
    await expect(one(event('/x', { id: 'alex-abcdef' }))).rejects.toMatchObject({ status: 403 });
    await expect(compare(event('/x?id=alex-abcdef'))).rejects.toMatchObject({ status: 403 });
    expect(read).not.toHaveBeenCalled();
  });
  it('is never cached', async () => {
    owner.is = true;
    read.mockResolvedValue(view);
    const e = event('/home/people/patterns/trips') as unknown as { setHeaders: ReturnType<typeof vi.fn> };
    await list(e as never);
    expect(e.setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
  });
  it('drops filters it does not know, and dates that are not dates', async () => {
    owner.is = true;
    read.mockResolvedValue(view);
    const r = (await list(event("/t?person=nobody&place=club&category=nope&weekday=9&how=fly&from=2026-99-99&to='"))) as { query: Record<string, unknown> };
    expect(r.query).toMatchObject({ person: null, place: 'club', category: null, weekday: null, how: null });
    expect(String(r.query.from)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('compares nothing, and does not fail, on ids it does not know', async () => {
    owner.is = true;
    read.mockResolvedValue(view);
    expect(await compare(event('/x?id=nope&id=alex-abcdef&by=shoe&from=a&to=b'))).toMatchObject({ side: [], groups: [], by: 'who', route: null, difference: null });
  });
  it('says there is no such trip', async () => {
    owner.is = true;
    read.mockResolvedValue(null);
    await expect(one(event('/x', { id: 'nope' }))).rejects.toMatchObject({ status: 404 });
  });
});
