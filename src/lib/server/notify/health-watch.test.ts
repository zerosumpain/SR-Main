import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent: Array<{ title: string; body: string; dedupeKey?: string }> = [];
const touched: Date[] = [];
let mark = { id: 'health', fingerprint: 'same', snapshot: {}, updatedAt: new Date() };
let nudge: { title: string; line: string } | null = null;

vi.mock('$lib/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [mark] }) }) }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: async () => {} }) }),
    update: () => ({ set: (v: { updatedAt: Date }) => ({ where: async () => { touched.push(v.updatedAt); mark = { ...mark, ...v }; } }) }),
  },
}));
vi.mock('$lib/events/platform-bus', () => ({ emit: vi.fn() }));
vi.mock('./index', () => ({ pruneEvents: vi.fn(), notifyOwner: vi.fn(async (m) => { sent.push(m); return { raised: true }; }) }));
let fingerprint = 'same';
vi.mock('$lib/server/native-health', () => ({ getNativeHealthSummary: vi.fn(async () => ({ isMock: false, fingerprint, figures: [], readiness: { score: 61, label: 'Fair' } })) }));
vi.mock('$lib/server/native-health-reads', () => ({
  forgetNativeHealthReads: vi.fn(),
  getNativeHealthRead: vi.fn(async () => ({ brief: { call: { word: 'Easy', line: 'Keep it slow.' }, verdict: { headline: null }, nudge } })),
}));

import { beforeBriefing, nudgeDue, tick } from './health-watch';

const NUDGE = { title: '5 days since you trained', line: 'Fifteen easy minutes is enough today.' };

beforeEach(() => {
  sent.length = 0;
  touched.length = 0;
  fingerprint = 'same';
  nudge = null;
  mark = { id: 'health', fingerprint: 'same', snapshot: {}, updatedAt: new Date('2026-06-09T08:00:00Z') };
  vi.useFakeTimers({ now: new Date('2026-06-10T10:30:00Z') });
});

describe('the nudge in the day’s one message', () => {
  it('leads it, with the figures under it', async () => {
    fingerprint = 'moved';
    nudge = NUDGE;
    await tick();
    expect(sent).toHaveLength(1);
    expect(sent[0].title).toBe(NUDGE.title);
    expect(sent[0].body).toContain(NUDGE.line);
  });
  it('leaves the title to the figures on any other day', async () => {
    fingerprint = 'moved';
    await tick();
    expect(sent[0].title).toBe('Readiness 61 · Fair');
  });
  it('goes by itself when no figure has moved, once, under the same key', async () => {
    nudge = NUDGE;
    expect(await tick()).toEqual({ changed: false, raised: true });
    expect(await tick()).toEqual({ changed: false, raised: false });
    expect(sent.map((s) => s.dedupeKey)).toEqual(['health:2026-06-10']);
  });
  it('says nothing on a still day with nothing to nudge about, and asks once', async () => {
    await tick();
    await tick();
    expect(sent).toHaveLength(0);
    expect(touched).toHaveLength(1);
  });
  it('keeps to the day, by his clock', () => {
    const before = new Date('2026-06-09T08:00:00Z');
    expect(nudgeDue(new Date('2026-06-10T08:30:00Z'), before)).toBe(false);
    expect(nudgeDue(new Date('2026-06-10T09:05:00Z'), before)).toBe(true);
    expect(nudgeDue(new Date('2026-06-10T19:05:00Z'), before)).toBe(false);
    expect(nudgeDue(new Date('2026-06-10T12:00:00Z'), new Date('2026-06-10T06:00:00Z'))).toBe(false);
  });

  it('keeps the night to itself and leaves it to the seven o’clock briefing', async () => {
    fingerprint = 'moved';
    vi.setSystemTime(new Date('2026-06-10T02:05:00Z'));
    expect(await tick()).toEqual({ changed: true, raised: false });
    expect(sent).toHaveLength(0);
    expect([beforeBriefing(new Date('2026-06-10T05:59:00Z')), beforeBriefing(new Date('2026-06-10T06:00:00Z'))]).toEqual([true, false]);
  });
});
