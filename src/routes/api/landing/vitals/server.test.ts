import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { getTableName, type Table } from 'drizzle-orm';

// The feed is public and polled, so anything in it that moves when John does
// something by hand is a presence sensor. It used to carry the number of jkai
// chats running now, the time of the last workflow run and the build's stage.

const db = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, fail: false, read: [] as string[] }));
vi.mock('$lib/db', () => ({
  db: {
    select: () => ({
      from: (table: Table) => {
        const name = getTableName(table);
        db.read.push(name);
        const chain: Record<string, unknown> = {};
        for (const k of ['leftJoin', 'innerJoin', 'where', 'orderBy', 'limit']) chain[k] = () => chain;
        chain.then = (ok: (r: unknown[]) => unknown, no: (e: Error) => unknown) =>
          (db.fail ? Promise.reject(new Error('no database')) : Promise.resolve(db.rows[name] ?? [])).then(ok, no);
        return chain;
      },
    }),
  },
}));

async function read() {
  vi.resetModules();
  const { GET } = await import('./+server');
  const res = await GET({} as never);
  return { body: await res.json() };
}

const keysOf = (v: unknown): string[] =>
  v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)]) : [];

beforeEach(() => {
  db.fail = false;
  db.read = [];
  db.rows = {
    jkai_builds: [{ n: 4, status: 'running', planStatus: 'approved', publishedSlug: 'field-study-8', title: 'Field study 8', deliveryId: null }],
    heartbeat_actions: [{ lastRunAt: new Date('2026-12-21T10:00:00Z'), nextRunAt: new Date('2026-12-21T10:45:00Z'), status: 'active' }],
  };
});

describe('the public landing vitals', () => {
  it('sends exactly these keys, and never when jkai or a workflow last ran', async () => {
    const { body } = await read();
    expect(body.builder.shippedCount).toBe(4); // the rows really were read
    expect(Object.keys(body).sort()).toEqual(['builder', 'daydream', 'generatedAt']);
    expect(Object.keys(body.builder).sort()).toEqual(['lastShippedHref', 'lastShippedTitle', 'shippedCount']);
    expect(Object.keys(body.daydream).sort()).toEqual(['lastRunAt', 'nextRunAt', 'paused']);
    for (const k of ['activeJobs', 'jkai', 'canvas', 'workflows']) expect(keysOf(body)).not.toContain(k);
  });

  it('sends the same shape when the database is down', async () => {
    db.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { body } = await read();
    expect(Object.keys(body).sort()).toEqual(['builder', 'daydream', 'generatedAt']);
    expect(body.builder).toEqual({ shippedCount: 0, lastShippedTitle: null, lastShippedHref: null });
    expect(body.daydream).toEqual({ lastRunAt: null, nextRunAt: null, paused: true });
    for (const k of ['activeJobs', 'jkai', 'canvas']) expect(keysOf(body)).not.toContain(k);
  });

  // A feature runs while it works on the turn he has just sent, and is paused
  // while it waits for him, so the two must look the same from outside.
  it('says the same whatever the newest build is doing', async () => {
    const answers = new Set<string>();
    for (const status of ['running', 'paused', 'queued', 'awaiting_plan_approval', 'failed', 'completed']) {
      for (const deliveryId of [null, 'feature-1']) {
        db.rows.jkai_builds = [{ ...(db.rows.jkai_builds[0] as object), status, deliveryId }];
        const { generatedAt: _now, ...rest } = (await read()).body;
        answers.add(JSON.stringify(rest));
      }
    }
    expect([...answers]).toHaveLength(1);
  });

  it('reads neither the workflow tables nor the chat jobs', async () => {
    await read();
    expect([...new Set(db.read)].sort()).toEqual(['heartbeat_actions', 'jkai_builds']);
    expect(readFileSync('src/routes/api/landing/vitals/+server.ts', 'utf8')).not.toMatch(/chat\/activity|workflowRuns|jkaiBuilds\.(status|planStatus)|jkaiBuildDeliveries/);
  });
});
