import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '$env/dynamic/private';
import * as schema from './schema';

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 5,
});

// An IDLE client the server drops (a Postgres restart, a minor-version
// upgrade, a failover) is reported as an 'error' event on the pool, and an
// EventEmitter with no 'error' listener throws it as an uncaught exception.
// On 2026-12-12 a 7-second app-db recreate crashed both the web and the worker
// this way; systemd restarted them 11s later. The pool already discards the
// dead client and the next query opens a fresh one, so logging is all this
// needs to do.
pool.on('error', (err) => {
  console.warn('[db] idle client dropped by the server:', err.message);
});

export const db = drizzle(pool, { schema });

/**
 * Something that can run a statement: the pool-backed `db`, or the handle
 * `db.transaction()` passes its callback.
 *
 * A writer that closes over the `db` singleton cannot be composed — calling it
 * from inside `db.transaction(async (tx) => …)` runs it on a DIFFERENT
 * connection, so a rollback leaves its rows behind. Writers that take a
 * `DbExecutor` and default it to `db` compose without changing any existing
 * call site.
 */
export type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
