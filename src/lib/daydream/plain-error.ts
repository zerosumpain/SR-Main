// src/lib/daydream/plain-error.ts
//
// A failed read, in words he can act on. PURE.
//
// Drizzle's message is "Failed query: select … params: …": the whole statement
// and the values it was run with. Printed on a page it is a wall of SQL that
// can carry a mail address or a search term, and it never says what went
// wrong; the reason is in `cause`. The log keeps the original.

const CODES: Record<string, string> = {
  '42P01': 'A table this page reads is not there yet. It is usually a database update that has not been applied.',
  '42703': 'The database is a version behind this page. It is usually an update that has not been applied.',
  '42501': 'The site is not allowed to read one of the tables this page needs.',
  '57014': 'The database took too long to answer.',
  '53300': 'The database has too many connections open.',
  '57P03': 'The database is starting up. Try again in a moment.',
  ECONNREFUSED: 'The database did not answer.',
  ECONNRESET: 'The connection to the database dropped.',
  ETIMEDOUT: 'The database took too long to answer.',
};
const DEFAULT = 'One of the reads behind this page failed.';
const LOOKS_RAW = /failed query|select\s|insert\s|update\s.+set|params:|relation "|column "|at .+:\d+:\d+|[{}<>]/i;

function codeOf(err: unknown, depth = 0): string | null {
  if (!err || typeof err !== 'object' || depth > 4) return null;
  const e = err as { code?: unknown; cause?: unknown };
  return typeof e.code === 'string' && e.code in CODES ? e.code : codeOf(e.cause, depth + 1);
}

/** What to show for an error caught in a loader. */
export function plainError(err: unknown): string {
  const code = codeOf(err);
  if (code) return CODES[code];
  return plainMessage(err instanceof Error ? err.message : typeof err === 'string' ? err : '');
}

/** The same for a message that is already a string: raw database or code text is never shown. */
export function plainMessage(message: string | null | undefined): string {
  const m = (message ?? '').trim();
  if (!m) return DEFAULT;
  if (/does not exist/i.test(m)) return CODES['42P01'];
  if (/permission denied/i.test(m)) return CODES['42501'];
  if (/timeout|timed out/i.test(m) && LOOKS_RAW.test(m)) return CODES.ETIMEDOUT;
  if (LOOKS_RAW.test(m) || m.length > 240) return DEFAULT;
  return m;
}
