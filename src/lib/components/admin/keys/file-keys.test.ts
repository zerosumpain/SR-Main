import { describe, expect, it } from 'vitest';
import { fileKeys, type FiledRow } from './file-keys';

const vault = (handle: string): FiledRow => ({ handle, source: 'vault' });
const ref = (handle: string, refKey = handle): FiledRow => ({ handle, source: 'ref', refKey });
const shown = (rows: FiledRow[]) => fileKeys(rows).entries.map((e) => [e.main.handle, e.signIn?.handle ?? null]);

describe('filing the registry on the Keys page', () => {
  it('shows a key the site already has with that key, not in the list', () => {
    const { uses, entries } = fileKeys([ref('openrouter'), ref('or-credits', 'openrouter'), vault('steam-web-api')]);
    expect(uses.openrouter.map((r) => r.handle)).toEqual(['openrouter', 'or-credits']);
    expect(entries.map((e) => e.main.handle)).toEqual(['steam-web-api']);
  });

  it('puts a stored sign-in under the name that uses it, in either order', () => {
    expect(shown([ref('paypal'), vault('paypal-oauth')])).toEqual([['paypal', 'paypal-oauth']]);
    expect(shown([vault('paypal-oauth'), ref('paypal')])).toEqual([['paypal', 'paypal-oauth']]);
    expect(shown([ref('bank', 'truelayer'), vault('truelayer-oauth')])).toEqual([['bank', 'truelayer-oauth']]);
  });

  it('keeps a sign-in on its own when nothing points at it, so it can still be seen and removed', () => {
    expect(shown([vault('truelayer-oauth')])).toEqual([['truelayer-oauth', null]]);
  });

  it('never drops a row', () => {
    const rows = [ref('openrouter'), ref('a', 'paypal'), ref('b', 'paypal'), vault('paypal-oauth'), vault('x'), vault('x-oauth'), ref('github')];
    const { uses, entries } = fileKeys(rows);
    const seen = [...Object.values(uses).flat(), ...entries.flatMap((e) => (e.signIn ? [e.main, e.signIn] : [e.main]))];
    expect(seen.map((r) => r.handle).sort()).toEqual(rows.map((r) => r.handle).sort());
  });
});
