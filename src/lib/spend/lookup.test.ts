import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LOOKUP_STORE_MAX, pruneStore, readLookup, readLookupRequest, type PayeeLookup, readClassified } from './lookup';

// The store is app_settings; a Map stands in for it.
const settings = new Map<string, unknown>();
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (k: string) => settings.get(k) ?? null,
  setSetting: async (k: string, v: unknown) => void settings.set(k, structuredClone(v)),
}));
const { lookUpPayees, readLookups, setOwnerCategory, LOOKUP_SETTING } = await import('./lookup.server');

const found = (key: string, extra: Partial<PayeeLookup> = {}): PayeeLookup => ({
  key, name: key, what: `${key} is a shop.`, kind: 'retailer', category: 'Shopping', confidence: 'high', website: null, cancelUrl: null, dropped: 0, foundAt: '2026-12-19T00:00:00.000Z', ...extra,
});

beforeEach(() => settings.clear());

describe('readLookupRequest', () => {
  it('takes a search of up to ten payees, cleaning names that go into the prompt', () => {
    expect(readLookupRequest({ op: 'search', payees: [{ key: 'pump & go', name: 'PUMP & GO <script>' }] })).toEqual({
      op: 'search', payees: [{ key: 'pump & go', name: 'PUMP & GO script' }], refresh: false,
    });
    expect(readLookupRequest({ op: 'search', payees: Array.from({ length: 11 }, (_, i) => ({ key: 'a', name: `n${i}` })) })).toMatch(/at most 10/);
  });
  it('refuses a key that is not a payee key, an unknown category or an unknown op', () => {
    expect(readLookupRequest({ op: 'search', payees: [{ key: '../x', name: 'X' }] })).toMatch(/key/);
    expect(readLookupRequest({ op: 'set', key: 'x', name: 'X', category: 'Bribes' })).toBe('unknown category');
    expect(readLookupRequest({ op: 'delete' })).toMatch(/op must be/);
  });
  it('takes the owner clearing a category', () => {
    expect(readLookupRequest({ op: 'set', key: 'x', name: 'X', category: '' })).toEqual({ op: 'set', key: 'x', name: 'X', category: null });
  });
});

describe('readLookup', () => {
  it('reads the JSON out of a fenced answer and folds unknown labels into other', () => {
    const r = readLookup('```json\n{"what":"A coffee chain.","kind":"cafe","category":"Coffee","confidence":"high","website":"https://beanthere.example/","cancel_url":null}\n```');
    expect(r).toMatchObject({ what: 'A coffee chain.', kind: 'other', category: 'Other', confidence: 'high', website: 'https://beanthere.example/' });
  });
  it('gives a person no website, and drops a link that is not http', () => {
    expect(readLookup('{"what":"A private person.","kind":"person","category":"Transfers to people","confidence":"medium","website":"https://x.example/"}')!.website).toBeNull();
    expect(readLookup('{"what":"A shop.","kind":"retailer","category":"Shopping","website":"javascript:alert(1)"}')!.website).toBeNull();
  });
  it('keeps a cancel page only for a subscription or a utility', () => {
    expect(readLookup('{"what":"A cafe.","kind":"restaurant","category":"Eating out","cancel_url":"https://pret.example/legal"}')!.cancelUrl).toBeNull();
    expect(readLookup('{"what":"Streaming.","kind":"subscription","category":"Subscriptions","cancel_url":"https://help.example/cancel"}')!.cancelUrl).toBe('https://help.example/cancel');
  });
  it('is null without a description', () => {
    expect(readLookup('{"kind":"retailer"}')).toBeNull();
    expect(readLookup('no json')).toBeNull();
  });
});

describe('lookUpPayees', () => {
  it('searches only what it does not know, keeps it, and keeps the owner category through a refresh', async () => {
    const search = vi.fn(async (p: { key: string }) => found(p.key));
    await lookUpPayees([{ key: 'a', name: 'A' }], { search });
    await lookUpPayees([{ key: 'a', name: 'A' }, { key: 'b', name: 'B' }], { search });
    expect(search.mock.calls.map((c) => c[0].key)).toEqual(['a', 'b']);
    await setOwnerCategory({ key: 'a', name: 'A', category: 'Groceries' });
    await lookUpPayees([{ key: 'a', name: 'A' }], { search, refresh: true });
    const store = await readLookups();
    expect(store.a.ownerCategory).toBe('Groceries');
    expect(Object.keys(store)).toEqual(['a', 'b']);
  });
  it('returns a failed search but does not keep it', async () => {
    const r = await lookUpPayees([{ key: 'a', name: 'A' }], { search: async (p) => ({ ...found(p.key), error: 'boom' }) });
    expect(r[0].error).toBe('boom');
    expect(settings.get(LOOKUP_SETTING)).toBeUndefined();
  });
  it('searches again once an answer is ninety days old', async () => {
    const search = vi.fn(async (p: { key: string }, now: Date) => found(p.key, { foundAt: now.toISOString() }));
    await lookUpPayees([{ key: 'a', name: 'A' }], { search, now: new Date('2026-01-01') });
    await lookUpPayees([{ key: 'a', name: 'A' }], { search, now: new Date('2026-02-01') });
    await lookUpPayees([{ key: 'a', name: 'A' }], { search, now: new Date('2026-06-01') });
    expect(search).toHaveBeenCalledTimes(2);
  });
});

describe('pruneStore', () => {
  it('drops the oldest found first, and never an owner choice', () => {
    const store: Record<string, PayeeLookup> = {};
    for (let i = 0; i < LOOKUP_STORE_MAX + 2; i++) store[`k${i}`] = found(`k${i}`, { foundAt: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}.${String(i).padStart(4, '0')}Z` });
    store.k0.ownerCategory = 'Pets';
    const kept = pruneStore(store);
    expect(Object.keys(kept)).toHaveLength(LOOKUP_STORE_MAX);
    expect(kept.k0).toBeDefined();
  });
});

describe('sorting names', () => {
  it('takes many names, and keeps only answers it asked for, on the list', () => {
    const payees = [{ key: 'corner grocer', name: 'Corner Grocer' }, { key: 'quillon', name: 'Quillon' }];
    expect(readLookupRequest({ op: 'classify', payees })).toEqual({ op: 'classify', payees });
    expect(readLookupRequest({ op: 'classify', payees: Array(61).fill(payees[0]) })).toMatch(/at most 60/);
    const answer = 'Here: [{"n":1,"category":"Groceries","confidence":"high"},{"n":2,"category":"Nonsense","confidence":"high"},{"n":9,"category":"Pets"}]';
    expect(readClassified(answer, payees)).toEqual([{ key: 'corner grocer', category: 'Groceries', confidence: 'high' }]);
    expect(readClassified('no', payees)).toEqual([]);
  });
});
