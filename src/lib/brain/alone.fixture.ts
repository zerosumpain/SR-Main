import { afterAll } from 'vitest';
import { db } from '$lib/db';

/** Any number, as long as nothing else in this database locks it. */
const KEY = 20_261_230;

/**
 * The integration tests of this folder take turns. The runner takes up any plan
 * that is due and Hold is one row, while the nightly runs every file at once.
 * Called at the top of the file, before anything is read; the end lets go.
 */
export async function oneAtATime(): Promise<void> {
  const client = await db.$client.connect();
  await client.query('SELECT pg_advisory_lock($1)', [KEY]);
  // First in, last out: the file's own clearing up is done by then. Closed and not kept, so the lock goes with it.
  afterAll(() => client.release(true));
}
