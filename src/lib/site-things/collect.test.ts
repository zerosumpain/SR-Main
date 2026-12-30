import { describe, expect, it } from 'vitest';
import { projectThing, recordingThing, routeThing, tripThing } from './collect';

describe('things for the one search', () => {
  it('gives a trip its days, its places and its booking references', () => {
    const t = tripThing({ id: 't1', title: 'Whitby weekend', destination: 'Whitby, North Yorkshire', startDate: '2026-05-01', endDate: '2026-05-04', notes: null }, [
      { tripId: 't1', name: 'Harbour View', more: 'HV48213' }, { tripId: 'other', name: 'Elsewhere' },
    ]);
    expect(t).toMatchObject({ kind: 'trip', day: '2026-05-01', until: '2026-05-04', href: '/trips/t1', named: ['Whitby', 'North Yorkshire', 'Harbour View'] });
    expect(t.text).toContain('HV48213');
    expect(t.text).not.toContain('Elsewhere');
  });
  it('titles a recording from its summary, and names who and where', () => {
    const r = recordingThing({ id: 'c1', title: null, summary: 'Sam on the new fence', transcript: 'So the fence', place: { name: 'The allotment' }, entities: [{ name: 'Sam Okoro' }, 'x', null], at: new Date('2026-06-01T23:30:00Z') });
    expect(r).toMatchObject({ title: 'Sam on the new fence', day: '2026-06-02', named: ['The allotment', 'Sam Okoro'] });
    expect(r.text).toContain('So the fence');
  });
  it('says how long a route is, and never sends a project off the site', () => {
    expect(routeThing({ id: 'r1', name: 'Moor loop', sport: 'trail_run', distanceM: 12_340, ascentM: 210.4, notes: null, createdAt: null }).says).toBe('trail run, 12.3 km, 210 m up');
    expect(projectThing({ key: 'k', href: 'https://elsewhere.example/', title: 'K', blurb: '' }).href).toBeNull();
  });
});
