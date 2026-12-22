import { describe, expect, it } from 'vitest';
import { normaliseStudio } from '$lib/design/model';
import { Draft } from './draft.svelte';
import type { Store } from './kept';

/** A browser's storage, shared by the tabs that are given it. */
function storage(refuse = false): Store & { all: () => Record<string, { draft: { knobs: object } }> } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (refuse) throw new Error('full');
      m.set(k, v);
    },
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    all: () => Object.fromEntries([...m].map(([k, v]) => [k, JSON.parse(v)])),
  };
}
const site = (at?: string, knobs = {}) => normaliseStudio({ v: 2, knobs, ...(at ? { updatedAt: at } : {}) });
function tab(store: Store, settings = site()) {
  const d = new Draft(settings);
  d.open(store);
  return d;
}
/** Move the corners and write it down, as the page's effect does. */
function corners(d: Draft, v: number) {
  d.now.knobs.corners = v;
  d.commit();
  d.keep();
}

describe('a draft kept on this computer', () => {
  it('is kept while an older one is still being offered, and neither is lost', () => {
    const store = storage();
    corners(tab(store), 5);
    const d = tab(store);
    expect(d.kept?.draft.knobs.corners).toBe(5);
    corners(d, 19);
    expect(d.written).toBe(true);
    const next = tab(store);
    expect([next.kept?.draft.knobs.corners, next.more]).toEqual([19, 1]);
    next.dropKept();
    expect(next.kept?.draft.knobs.corners).toBe(5);
    next.takeKept();
    expect(next.now.knobs.corners).toBe(5);
    expect(next.kept).toBeNull();
    // Taken, it is this tab's own.
    expect(Object.keys(store.all())).toContain(next.slot);
  });

  it('of one tab is not wiped by another', () => {
    const store = storage();
    const a = tab(store);
    const b = tab(store);
    corners(a, 14);
    b.now.knobs.buttonCorners = 6;
    b.commit();
    b.keep();
    b.undo();
    b.keep();
    expect(Object.values(store.all()).map((x) => x.draft.knobs)).toEqual([{ corners: 14 }]);
    // Thrown away elsewhere while this tab still has it: written again.
    const c = tab(store);
    c.dropKept();
    a.heard({ key: a.slot, newValue: null });
    expect(store.all()[a.slot].draft.knobs).toEqual({ corners: 14 });
  });

  it('is not said to be kept when the browser would not write it', () => {
    const d = tab(storage(true));
    corners(d, 5);
    expect(d.written).toBe(false);
  });

  it('is not offered once it is what is on the site', () => {
    const store = storage();
    corners(tab(store), 5);
    expect(tab(store, site('2026-12-22T10:00:00.000Z', { corners: 5 })).kept).toBeNull();
    expect(store.length).toBe(0);
  });
});

describe('when the site has moved on', () => {
  const later = site('2026-12-22T10:00:00.000Z', { corners: 14 });
  it('takes the new design under changes not published, and keeps them', () => {
    const d = tab(storage());
    d.now.knobs.buttonCorners = 6;
    d.commit();
    expect(d.siteMoved(later)).toBe(true);
    expect([d.saved.knobs, d.now.knobs, d.base]).toEqual([{ corners: 14 }, { buttonCorners: 6 }, later.updatedAt]);
    const older = site('2026-12-21T10:00:00.000Z');
    expect(d.siteMoved(older)).toBe(false);
    // What a refused publish was answered with is there, whatever its date.
    expect([d.siteMoved(older, true), d.base, d.now.knobs]).toEqual([true, older.updatedAt, { buttonCorners: 6 }]);
  });
  it('follows it when there are none', () => {
    const d = tab(storage());
    d.siteMoved(later);
    expect([d.now.knobs, d.dirty, d.canUndo]).toEqual([{ corners: 14 }, false, false]);
  });
  it('keeps what was changed while a publish was on its way', () => {
    const d = tab(storage());
    corners(d, 14);
    const sent = d.key;
    corners(d, 15);
    d.published(later, sent);
    expect([d.saved.knobs.corners, d.now.knobs.corners, d.dirty]).toEqual([14, 15, true]);
  });
});
