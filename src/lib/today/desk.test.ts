import { describe, expect, it } from 'vitest';
import { deskCookie, deskNeeds, deskRan, deskTitle, leadWithIdea, oneLine } from './desk';
import type { WaitingItem } from './waiting';
import type { WorkflowDay, WorkflowDayRow } from '$lib/workflows-client/day';

const now = new Date('2026-12-21T20:00:00Z');
const row = (p: Partial<WorkflowDayRow>): WorkflowDayRow => ({
  slug: 'a', workflowId: 'a', title: 'A', ran: 1, failed: 0, running: false, lastAt: '2026-12-21T08:00:00Z', lastStatus: 'completed', error: null, ...p,
});
const day = (p: Partial<WorkflowDay>): WorkflowDay => ({ ran: 0, failed: 0, running: 0, waiting: [], rows: [], next: null, schedulesOn: 0, ...p });

describe('the desk in a sentence', () => {
  it('says what needs him, then what is new, and never a nought', () => {
    expect(deskTitle(0, 0)).toBe('Nothing needs you.');
    expect(deskTitle(0, 1)).toBe('Nothing needs you. Daydream left one note today.');
    expect(deskTitle(1, 3)).toBe('One thing needs you, and daydream left three notes today.');
    expect(deskTitle(12, 0)).toBe('12 things need you.');
  });
  it('does not claim that nothing needs him when the read failed', () => {
    expect(deskTitle(null, 0)).toBe('Your desk');
    expect(deskTitle(null, 2)).toBe('Daydream left two notes today.');
  });
});

describe('a suggested change to the site', () => {
  const n = (id: string, channel: string | null, createdAt: string) => ({ id, channel, createdAt });
  it('leads for a week, one at a time, and the rest keep their order', () => {
    const notes = [n('a', 'money', '2026-12-21T08:00:00Z'), n('old', 'site', '2026-12-20T08:00:00Z'), n('new', 'site', '2026-12-21T06:00:00Z')];
    expect(leadWithIdea(notes, now).map((x) => x.id)).toEqual(['new', 'a', 'old']);
    expect(leadWithIdea([notes[0], n('stale', 'site', '2026-12-10T08:00:00Z')], now).map((x) => x.id)).toEqual(['a', 'stale']);
  });
});

describe('needs you', () => {
  it('is the one list in its own order, less what can wait', () => {
    const item = (p: Partial<WaitingItem>): WaitingItem => ({ id: 'build:a', kind: 'build', part: 'stopped', title: 'A feature', detail: 'Ready to test', at: null, rows: [], answers: [], ...p });
    const needs = deskNeeds({ items: [item({}), item({ id: 'flow:f', kind: 'flow', title: 'Watch a page', detail: 'Failed at 08:00', href: '/jkai/canvas/f' }), item({ id: 'mail:m', kind: 'email', part: 'due', title: 'Pay the bill', detail: null }), item({ id: 'idea:i', kind: 'idea', part: 'later' })] });
    expect(needs.map((n) => [n.title, n.why, n.tone, n.href])).toEqual([
      ['A feature', 'Ready to test', 'ask', '/drive?tab=attention'],
      ['Watch a page', 'Failed at 08:00', 'fault', '/jkai/canvas/f'],
      ['Pay the bill', '', 'ask', '/drive?tab=attention'],
    ]);
  });
});

describe('ran today', () => {
  it('names what is next apart from what has happened, and does not repeat the broken one', () => {
    const ran = deskRan(
      day({ ran: 41, failed: 1, rows: [row({ workflowId: 'f', failed: 1, lastStatus: 'failed' }), row({ workflowId: 'h', title: 'Heating check', ran: 40 })], next: { slug: 'm', title: 'Morning briefing', at: '2026-12-22T07:00:00Z' } }),
      now,
    );
    expect(ran.sentence).toBe('41 ran today. 1 failed.');
    expect(ran.rows).toEqual([{ key: 'h', title: 'Heating check', how: 'Ran 40 times, all fine', href: '/jkai/canvas/a' }]);
    expect(ran.next).toEqual({ title: 'Morning briefing', when: 'tomorrow at 07:00', href: '/jkai/canvas/m' });
  });
});

it('keeps the first paragraph of a note, on one line', () => {
  expect(oneLine('First  part\nstill first.\n\nSecond.')).toBe('First part still first.');
  expect(oneLine('x'.repeat(300))).toHaveLength(220);
});

it('remembers folding in a cookie and forgets it on opening', () => {
  expect(deskCookie(true)).toBe('sr_desk=folded; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
  expect(deskCookie(false, false)).toBe('sr_desk=; Path=/; Max-Age=0; SameSite=Lax');
});
