import { beforeEach, describe, expect, it, vi } from 'vitest';

// Fixtures are synthetic.
const h = vi.hoisted(() => ({ rows: [] as { metadata: unknown }[], reads: 0 }));
vi.mock('$lib/db', () => ({ db: { select: () => ({ from: () => ({ where: async () => (h.reads++, h.rows) }) }) } }));

import { tools } from '$lib/tools/registry-internal';
import './chat-tools';
import { momentsSearchTool } from './moments.server';

const A = '0b9a2f6e-1c3d-4e5f-8a7b-9c0d1e2f3a4b';
const note = (key: string, start: string, city: string | null, people: string[], extra: object = {}) => ({
  metadata: { eventKey: key, start, end: start.replace('T10', 'T14'), assetCount: 9, place: city ? { city, country: 'United Kingdom' } : null, sampleAssetIds: [A], people: people.map((name) => ({ immichPersonId: name, name })), ...extra },
});

beforeEach(() => {
  h.reads = 0;
  h.rows = [
    note('1', '2025-06-01T10:00:00+01:00', 'Whitby', ['Sam Rivers', 'Priya Shah'], { things: ['boat'], around: { calendar: [{ title: 'Seaside weekend', location: 'Harbour' }], mail: [{ title: 'Your cottage booking', date: '2025-06-01' }], files: [{ fileId: 'f1', name: 'Mail/tickets.pdf' }] } }),
    note('2', '2026-02-10T10:00:00Z', 'Leeds', ['Sam Rivers']),
    note('3', '2026-05-03T10:00:00+01:00', 'Whitby', ['Sam Rivers', 'Jo Bell']),
    { metadata: { kind: 'something else' } },
  ];
});

const search = async (args: Record<string, unknown>) => (await momentsSearchTool(args)) as { success: boolean; error?: string; display?: { photos: unknown[] }; data: { total: number; peopleOften: { name: string; times: number }[]; moments: Record<string, unknown>[]; note?: string } };

describe('moments_search', () => {
  it('answers "when did we last go there", newest first', async () => {
    const r = await search({ place: 'whitby' });
    expect([r.data.total, r.data.moments[0].date]).toEqual([2, '2026-05-03']);
  });
  it('counts who is often with somebody', async () => {
    const r = await search({ people: ['Sam'] });
    expect(r.data.peopleOften.map((p) => [p.name, p.times])).toEqual([['Sam Rivers', 3], ['Jo Bell', 1], ['Priya Shah', 1]]);
  });
  it('finds by the calendar, an email, a thing in the photos, and dates', async () => {
    for (const args of [{ query: 'seaside weekend' }, { query: 'cottage' }, { query: 'boat with Sam' }, { place: 'harbour' }, { from: '2025-06-01', to: '2025-06-01' }, { people: ['sam', 'priya'] }]) {
      expect((await search(args)).data.total, JSON.stringify(args)).toBe(1);
    }
  });
  it('gives the model what was going on, and the photos only to the screen', async () => {
    const r = await search({ query: 'cottage' });
    expect(r.data.moments[0]).toMatchObject({ date: '2025-06-01', familyCalendar: ['Seaside weekend (Harbour)'], emails: ['Your cottage booking'], shows: ['boat'], files: [{ id: 'f1' }] });
    expect(JSON.stringify(r.data)).not.toContain(A);
    expect(r.display?.photos).toHaveLength(1);
  });
  it('reads an empty argument as one not given: Codex sends "" for all of them', async () => {
    const r = await search({ people: '', place: '', from: '', to: '', query: '', limit: '' });
    expect([r.success, r.data.total, r.data.moments.length]).toEqual([true, 3, 3]);
  });
  it('says what to try next when nothing matches, and refuses a bad date', async () => {
    expect((await search({ place: 'Atlantis' })).data.note).toContain('photo_search');
    expect(await search({ from: 'last week' })).toMatchObject({ success: false });
  });
  it('refuses a family member before reading anything', async () => {
    const t = tools.find((x) => x.name === 'moments_search')!;
    expect(await t.handler({}, { emit: () => {}, principalId: 'u_member' })).toMatchObject({ success: false });
    expect(h.reads).toBe(0);
  });
});

it('routes the questions it is for', async () => {
  const { CAPABILITIES } = await import('$lib/capabilities/manifest');
  const row = CAPABILITIES.find((c) => c.tools?.includes('moments_search'))!;
  for (const q of ['when did we last go to Whitby', 'who is Sam often with', 'last time we saw Priya', 'who was at the party', 'what did we do on 3 May']) {
    expect((row.keywords ?? []).some((k) => new RegExp(k, 'i').test(q)), q).toBe(true);
  }
});
