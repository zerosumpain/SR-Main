import { describe, expect, it } from 'vitest';
import { tools } from '../registry-internal';
import './discovery';

// An ask to change something on a row that only reads is told so, instead of
// being handed read tools that cannot do it.
const search = tools.find((t) => t.name === 'tool_search')!;
const ask = async (query: string) => (await search.handler({ query }, { emit: () => {}, principalId: 'owner' })).data as { readOnlyHere?: unknown };

describe('tool_search on a change only a page can make', () => {
  it('says the row only reads', async () => {
    expect((await ask('rename a casebook evidence pack')).readOnlyHere).toBeTruthy();
  });
  it('says nothing of the kind about a read', async () => {
    expect((await ask('read my casebook evidence packs')).readOnlyHere).toBeFalsy();
  });
});
