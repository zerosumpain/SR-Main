import { describe, expect, it } from 'vitest';
import type { BacklogItem, Facts } from './mail-room';
import { newestOfEach } from './repeats';

const mail = (id: string, day: string, summary: string, dates: string[], over: Partial<BacklogItem> = {}, facts: Partial<Facts> = {}): BacklogItem => ({
  id, source: 'gmail', refId: `gmail:${id}`, accountEmail: 'me@example.test', observedAt: `${day}T09:00:00Z`, kind: 'correspondence', title: 't', senderDomain: 'fares.test', category: 'travel',
  needsAction: false, actionBy: null, model: 'm', consideration: null, ...over,
  facts: { summary, category: 'travel', parties: [], amounts: [], dates: dates.map((date) => ({ label: 'Day', date, kind: 'event' as const })), asks: [], documents: [], action: null, change: null, ...facts },
});
const kept = (...xs: BacklogItem[]) => newestOfEach(xs, (x) => x).rows.map((x) => x.id);
const fare = (id: string, day: string, price: string) => mail(id, day, `Price alert for your tracked flight from Alder to Birch: now ${price}`, [day, '2026-12-20', '2026-12-27']);

describe('one matter, one seat', () => {
  it('lets the newest price alert speak for the rest, in the order given', () => {
    const { rows, repeats } = newestOfEach([fare('a', '2026-10-01', '£131'), mail('x', '2026-12-01', 'Your boiler service', ['2026-12-30'], { senderDomain: 'heat.test' }), fare('c', '2026-11-10', '£122'), fare('b', '2026-10-20', '£140')], (r) => r);
    expect(rows.map((r) => r.id)).toEqual(['x', 'c']);
    expect([...repeats]).toEqual([['c', ['b', 'a']]]);
  });
  it('keeps two flights apart, and two parcels due on one day', () => {
    expect(kept(fare('a', '2026-10-01', '£131'), mail('b', '2026-10-02', 'Price alert for your tracked flight from Alder to Birch', ['2027-02-10']))).toEqual(['a', 'b']);
    expect(kept(mail('a', '2026-12-01', 'Dispatched: walnut chopping board', ['2026-12-03']), mail('b', '2026-12-01', 'Dispatched: garden hose reel, green', ['2026-12-03']))).toEqual(['a', 'b']);
  });
  it('never files something that asks anything of him, or has no day to compare', () => {
    const asks = { asks: [{ waitingOn: 'me' as const, what: 'Pay' }] };
    expect(kept(mail('a', '2026-12-01', 'Your bill is due', ['2026-12-30'], {}, asks), mail('b', '2026-12-05', 'Your bill is due', ['2026-12-30'], {}, asks))).toEqual(['a', 'b']);
    expect(kept(mail('a', '2026-12-01', 'Your receipt', []), mail('b', '2026-12-02', 'Your receipt', []))).toEqual(['a', 'b']);
  });
});
