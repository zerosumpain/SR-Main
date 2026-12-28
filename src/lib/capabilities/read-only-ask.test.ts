import { describe, expect, it } from 'vitest';
import { rankCapabilities } from './manifest';
import { asksForChange, readOnlyMatch } from './read-only-ask';
import type { CapabilityEntry } from './types';

const row = (id: string, tools: string[], status: CapabilityEntry['status'] = 'live'): CapabilityEntry => ({
  id, title: id, blurb: id, app: 'main', repo: 'SR-Main', status, toolsets: [id], tools, pages: [`/${id}`], memberSafe: false,
});
const canChange = (name: string) => name.endsWith('_set');

describe('an ask for a change', () => {
  it('is read from the verb, not from words about change', () => {
    for (const q of ['categorise the uncategorised spending', 'cancel my subscription', 'rename that file']) expect(asksForChange(q), q).toBe(true);
    for (const q of ['what changed in my spending', 'show the latest update', 'check the security advisories']) expect(asksForChange(q), q).toBe(false);
  });

  it('is a gap when the row it matches can only be read', () => {
    const hits = [{ entry: row('ledger', ['ledger_get']), score: 5 }, { entry: row('other', ['other_set']), score: 1 }];
    expect(readOnlyMatch('categorise the ledger', hits, canChange)?.id).toBe('ledger');
    expect(readOnlyMatch('show the ledger', hits, canChange)).toBeNull();
  });

  it('is not a gap when a row that matches as well can change things, or the row is not live', () => {
    expect(readOnlyMatch('rename the ledger', [{ entry: row('a', ['a_get']), score: 3 }, { entry: row('b', ['b_set']), score: 3 }], canChange)).toBeNull();
    expect(readOnlyMatch('rename the ledger', [{ entry: row('a', [], 'planned'), score: 3 }], canChange)).toBeNull();
    expect(readOnlyMatch('rename the ledger', [], canChange)).toBeNull();
  });

  it('catches the ask that was lost, on the real manifest', () => {
    const q = 'delete one of the releases and pull requests';
    expect(readOnlyMatch(q, rankCapabilities(q), () => false)?.status).toBe('live');
  });
});
