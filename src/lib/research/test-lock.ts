/**
 * For database tests only. The queue's rules cover every run there is, so a test
 * that claims a step, or tends the runs, can take another test file's. Files that
 * touch the queue take turns.
 */
import { Client } from 'pg';
import { afterAll, beforeAll } from 'vitest';

const LOCK = 'research-itest';

export function takeTurns(): void {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  beforeAll(async () => {
    await client.connect();
    await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [LOCK]);
  }, 600_000);
  // The lock goes with the connection.
  afterAll(() => client.end());
}
