// Routine feedback on a finished journey is kept off the to-do list and out of
// the queue for a look, and off the one list. No database: the answers are canned.
// All references and senders here are made up.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

interface Query {
  sql: string;
  params: unknown[];
}
const h = vi.hoisted(() => ({
  answer: (() => []) as (sql: string) => unknown[],
  selects: [] as Array<{ sql: string; params: unknown[] }>,
  executed: [] as unknown[],
}));
const render = (where: SQL): Query => new PgDialect().sqlToQuery(where);

vi.mock('$lib/db', () => ({
  db: {
    select: () => {
      let sql = '';
      const chain: Record<string, unknown> = {
        where: (w: SQL) => {
          const q = render(w);
          sql = q.sql;
          h.selects.push(q);
          return chain;
        },
        then: (ok: (rows: unknown[]) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(h.answer(sql)).then(ok, bad),
      };
      for (const k of ['from', 'orderBy', 'limit', 'offset']) chain[k] = () => chain;
      return chain;
    },
    execute: async () => ({ rows: h.executed }),
  },
}));
vi.mock('$lib/server/models/settings', () => ({ getSetting: async () => null }));

const { dueItems, loadQueue, travelRoomData } = await import('./mail-room.server');
const { mailAsks } = await import('$lib/today/mail-asks.server');

const NOW = new Date('2026-06-25T10:00:00Z');
const row = (id: string, day: string, summary: string, facts: Record<string, unknown> = {}) => ({
  id,
  source: 'gmail',
  refId: `gmail:${id}`,
  accountEmail: 'owner@example.com',
  observedAt: new Date(`${day}T09:00:00Z`),
  kind: 'notification',
  title: null,
  senderDomain: 'air.example',
  category: 'travel',
  needsAction: false,
  actionBy: null,
  model: 'some-model',
  consideration: null,
  facts: { summary, category: 'travel', ...facts },
});
const booked = row('booked', '2026-06-01', 'Booking AB12CD3 is confirmed.', { dates: [{ label: 'Return flight', date: '2026-06-20', kind: 'event' }] });
const survey = row('survey', '2026-06-22', 'Asks for feedback on booking AB12CD3.');
const refund = row('refund', '2026-06-23', 'Refund issued for booking AB12CD3.');
const isTravel = (sql: string) => sql.includes('~*');
const dueQuery = () => h.selects.find((q) => !isTravel(q.sql))!;

beforeEach(() => {
  h.selects.length = 0;
  h.executed = [];
  h.answer = (sql) => (isTravel(sql) ? [refund, survey, booked] : []);
});

describe('finished journeys', () => {
  it('leaves the feedback out of the to-do query and nothing else', async () => {
    await dueItems({ daysAhead: 60, limit: 40 }, NOW);
    expect(dueQuery().sql).toContain('not in');
    expect(dueQuery().params).toContain('survey');
    expect(dueQuery().params).not.toContain('refund');
  });

  it('adds no filter when there is nothing to leave out', async () => {
    h.answer = () => [];
    await dueItems({ daysAhead: 60, limit: 40 }, NOW);
    expect(dueQuery().sql).not.toContain('not in');
  });

  it('files the feedback without a look, new or passed over before, and still looks at the refund', async () => {
    const older = row('older', '2026-06-21', 'Asks for feedback on booking AB12CD3.');
    h.answer = (sql) => {
      if (isTravel(sql)) return [refund, survey, older, booked];
      if (sql.includes('"consideration" =')) return [older];
      return sql.includes('"considered_at" is null') ? [refund, survey] : [];
    };
    const queue = await loadQueue(NOW);
    expect(queue.rows.map((r) => r.item.id)).toEqual(['refund']);
    expect(queue.file.sort()).toEqual(['older', 'survey']);
  });

  it('keeps the feedback off the one list, and the refund on it', async () => {
    const ask = (r: typeof survey, what: string, by: string) => ({
      ...r, title: what, at: r.observedAt, kind: 'correspondence',
      facts: { ...r.facts, asks: [{ waitingOn: 'me', what }], action: { what, by } },
    });
    h.executed = [ask(refund, 'Confirm the card for the refund', '2026-06-28'), ask(survey, 'Tell them how the flight went', '2026-06-29')];
    expect((await mailAsks(NOW)).map((m) => m.id)).toEqual(['refund']);
    // The same email does get on the list while the journey is not known to be over.
    h.answer = () => [];
    expect((await mailAsks(NOW)).map((m) => m.id).sort()).toEqual(['refund', 'survey']);
  });

  it('gives the travel view the booking with every message, each with its own link', async () => {
    const data = await travelRoomData(NOW);
    expect(data.open.map((m) => m.id)).toEqual(['refund']);
    expect(data.bookings).toHaveLength(1);
    expect(data.bookings[0]).toMatchObject({ ref: 'AB12CD3', complete: true, returnDate: '2026-06-20', suppressed: 1 });
    expect(data.bookings[0].messages.map((m) => [m.id, m.suppressed])).toEqual([['refund', false], ['survey', true], ['booked', false]]);
    expect(data.bookings[0].messages.every((m) => m.href?.endsWith(`#all/${m.id}`))).toBe(true);
  });
});
