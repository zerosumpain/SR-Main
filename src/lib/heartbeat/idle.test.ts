import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ userRows: [] as Array<{ id: string }>, ranRows: null as Array<{ id: string }> | null, throws: false }));

vi.mock('$lib/db', () => {
  const builder: Record<string, unknown> = {};
  let asked = 'chat';
  builder.from = (t: unknown) => { asked = t && typeof t === 'object' && 'outcome' in t ? 'pulse' : 'chat'; return builder; };
  builder.where = () => builder;
  builder.limit = () => (h.throws ? Promise.reject(new Error('db down')) : Promise.resolve(asked === 'pulse' ? (h.ranRows ?? []) : h.userRows));
  return { db: { select: () => builder } };
});

import { isUserActive, shouldWait } from './idle';

beforeEach(() => {
  h.userRows = [];
  h.ranRows = null;
  h.throws = false;
});

describe('isUserActive (idle gate)', () => {
  it('returns true when a recent user message exists', async () => {
    h.userRows = [{ id: 'm1' }];
    expect(await isUserActive()).toBe(true);
  });

  it('returns false when there is no recent user message', async () => {
    expect(await isUserActive(10 * 60_000)).toBe(false);
  });

  it('fails CLOSED — a db error reads as active, so nothing spends budget', async () => {
    h.throws = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await isUserActive()).toBe(true);
  });
});

describe('shouldWait', () => {
  it('waits for him only while the last look is recent', async () => {
    h.userRows = [{ id: 'm1' }];
    h.ranRows = [{ id: 'p1' }];
    expect(await shouldWait('a', 60_000)).toBe(true);
    h.ranRows = [];
    expect(await shouldWait('a', 60_000)).toBe(false);
  });
  it('does not wait when he is away', async () => {
    h.ranRows = [{ id: 'p1' }];
    expect(await shouldWait('a', 60_000)).toBe(false);
  });
});
