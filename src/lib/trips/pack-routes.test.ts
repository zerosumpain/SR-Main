import { describe, expect, it } from 'vitest';
import { routeCandidates, routesQuery, selectRoutes, wantsRoutes, waysText, waysThere } from './pack-routes';

const HOME = { lat: 54.33, lng: -0.64 };
/** Points `north` and `east` of home, in km. */
const p = (north: number, east: number) => ({ lat: HOME.lat + north / 111.195, lon: HOME.lng + east / (111.195 * Math.cos((HOME.lat * Math.PI) / 180)) });
const rel = (id: number, tags: Record<string, string>, ...ways: Array<Array<{ lat: number; lon: number }>>) => ({ type: 'relation', id, tags: { type: 'route', ...tags }, members: ways.map((geometry) => ({ type: 'way', geometry })) });
const read = (...elements: unknown[]) => routeCandidates({ elements }, [HOME]);

describe('walks and rides from the map', () => {
  it('a circular walk: its length, its time, and where it starts', () => {
    const [w] = read(rel(1, { route: 'hiking', name: 'Beck Trail' }, [p(5, 0), p(6, 0), p(6, 1)], [p(6, 1), p(5, 1), p(5, 0)]));
    expect(w).toMatchObject({ osmId: 'relation/1', name: 'Beck Trail', kind: 'walk', durationMin: 60, about: '4 km circular waymarked walk. About 1 h.', distanceM: 5000 });
  });

  it('one that ends somewhere else is walked there and back', () => {
    const [w] = read(rel(2, { route: 'foot', name: 'Rail Trail' }, [p(5, 0), p(8, 0)]));
    expect(w).toMatchObject({ durationMin: 90, about: '3 km waymarked walk each way. About 1 h 30 min there and back.' });
  });

  it('a graded mountain bike trail says so, and a hard one is not for children', () => {
    const loop = (id: number, colour: string) => rel(id, { route: 'mtb', name: `Forest ${colour} Route`, colour }, [p(3, 0), p(6, 0), p(6, 2), p(3, 2), p(3, 0)]);
    const [green, red] = [read(loop(3, 'green'))[0], read(loop(4, 'red'))[0]];
    expect(green).toMatchObject({ name: 'Forest green Route by bike', kind: 'experience', durationMin: 60, hard: false, about: '10 km circular mountain bike trail, graded green, easy. About 1 h.' });
    expect(red.hard).toBe(true);
  });

  it('a long path that passes near is a stretch from the nearest point; one far off is left out', () => {
    const path = (id: number, east: number) => rel(id, { route: 'hiking', name: `Way ${id}` }, [p(-30, east), p(0, east), p(30, east)]);
    const got = read(path(5, 2), path(6, 9));
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ name: 'Way 5 (a stretch)', durationMin: 120, distanceM: 2000, about: 'A long path that passes 2 km away. Walk a stretch and come back the same way, about 2 h.' });
  });

  it('keeps some of each, skips what the trip already has, and answers nothing for nothing', () => {
    const w = (id: number) => rel(id, { route: 'hiking', name: `Walk ${id}` }, [p(id, 0), p(id + 1, 0), p(id, 1), p(id, 0)]);
    const r = (id: number) => rel(id, { route: 'bicycle', name: `Ride ${id}` }, [p(id, 0), p(id + 2, 0), p(id, 1), p(id, 0)]);
    const got = selectRoutes(read(w(1), w(2), w(3), r(4), r(5)), 4, new Set(['relation/1']));
    expect(got.map((c) => c.name)).toEqual(['Walk 2', 'Ride 4', 'Walk 3', 'Ride 5']);
    expect(routeCandidates(null, [HOME])).toEqual([]);
    expect(routesQuery([HOME])).toContain('(around:12000,54.330000,-0.640000)');
    expect([wantsRoutes('bike rides'), wantsRoutes('Walks'), wantsRoutes('museums'), wantsRoutes(null)]).toEqual([true, true, false, false]);
  });
});

describe('ways there', () => {
  it('on foot when it is near, by bike or car when it is not', () => {
    expect(waysText(waysThere(600, ['walk', 'drive']))).toBe('10 min walk');
    expect(waysText(waysThere(9_000, ['walk']))).toBe('20 min drive, 50 min by bike');
    expect(waysText(waysThere(20_000, ['walk']))).toBe('40 min drive');
    // In a city with neither, only the walk.
    expect(waysThere(2_000, ['walk', 'transit']).map((w) => w.mode)).toEqual(['walk']);
    expect(waysThere(Infinity, [])).toEqual([]);
  });
});
