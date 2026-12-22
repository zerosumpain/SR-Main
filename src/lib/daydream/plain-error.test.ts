import { describe, expect, it } from 'vitest';
import { plainError, plainMessage } from './plain-error';

const raw = 'Failed query: select "id", "facts" from "source_backlog" where "account_email" = $1\nparams: someone@example.test';

describe('a failed read, in words', () => {
  it('names the reason from the cause, never the statement', () => {
    const err = Object.assign(new Error(raw), { cause: Object.assign(new Error('relation "source_backlog" does not exist'), { code: '42P01' }) });
    expect(plainError(err)).toBe('A table this page reads is not there yet. It is usually a database update that has not been applied.');
    expect(plainError(Object.assign(new Error(raw), { cause: { code: 'ECONNREFUSED' } }))).toBe('The database did not answer.');
  });

  it('never prints the query or the values it was run with', () => {
    for (const said of [plainError(new Error(raw)), plainMessage(raw)]) {
      expect(said).not.toMatch(/select|example\.test|source_backlog/i);
      expect(said).toBe('One of the reads behind this page failed.');
    }
  });

  it('keeps a message that is already a sentence', () => {
    expect(plainMessage('Impact could not be read.')).toBe('Impact could not be read.');
    expect(plainError(null)).toBe('One of the reads behind this page failed.');
  });
});
