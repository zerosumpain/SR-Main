import { describe, expect, it, vi } from 'vitest';
import { aboutThing, connectionsHref, findThings, thingHref, whenOf } from './things';

const answer = (body: unknown, status = 200) => vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));

describe('the one search, as a page asks it', () => {
  it('sends only what was asked for', async () => {
    const f = answer({ things: [] });
    await findThings({ q: ' whitby & sea ', names: ['a', 'b'], match: 'all', kind: null, limit: 5 }, { fetch: f as never });
    expect(f.mock.calls[0][0]).toBe('/api/jkai/intel/things?q=whitby+%26+sea&names=a%2Cb&limit=5');
  });
  it('says it failed, and never throws', async () => {
    expect(await aboutThing('email:1', { fetch: answer({}, 404) as never })).toEqual({ ok: false, status: 404 });
    expect(await findThings({}, { fetch: (async () => { throw new Error('off'); }) as never })).toEqual({ ok: false, status: 0 });
  });
  it('opens a thing on its own page, or on Connections', () => {
    expect(thingHref({ ref: 'trip:1', href: '/trips/1' })).toBe('/trips/1');
    expect(thingHref({ ref: 'photos:a b', href: null })).toBe('/drive?tab=connections&about=photos%3Aa+b');
    expect(connectionsHref({ q: 'ski trip' })).toBe('/drive?tab=connections&q=ski+trip');
  });
  it('puts days in words', () => {
    expect(whenOf({ day: '2026-05-01', until: null })).toBe('1 May 2026');
    expect(whenOf({ day: '2026-05-01', until: '2026-05-04' })).toBe('1 to 4 May 2026');
    expect(whenOf({ day: '2025-12-30', until: '2026-01-02' })).toBe('30 Dec 2025 to 2 Jan 2026');
    expect(whenOf({ day: null, until: null })).toBe('');
  });
});
