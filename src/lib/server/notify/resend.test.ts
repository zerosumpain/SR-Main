import { describe, expect, it } from 'vitest';
import { lateMessages, type Unsent } from './resend';

const now = new Date('2026-12-14T08:00:00Z');
const row = (id: string, hoursAgo: number): Unsent => ({ id, title: `Title ${id}`, text: `*Title ${id}*\n\nBody ${id}`, createdAt: new Date(now.getTime() - hoursAgo * 3_600_000) });

describe('messages WhatsApp would not take', () => {
  it('sends a recent one as it was written, saying when it is from', () => {
    expect(lateMessages([row('a', 10), row('b', 1)], now)).toEqual([
      { ids: ['a'], text: '_From 22:00 yesterday. WhatsApp was not connected then._\n\n*Title a*\n\nBody a' },
      { ids: ['b'], text: '_From 07:00 today. WhatsApp was not connected then._\n\n*Title b*\n\nBody b' },
    ]);
  });

  it('puts a month of them in one message, and still sends this morning\'s whole', () => {
    const old = Array.from({ length: 30 }, (_, i) => row(`o${i}`, 24 * (30 - i)));
    const out = lateMessages([...old, row('new', 1)], now);
    expect(out).toHaveLength(2);
    expect(out[0].ids).toHaveLength(30);
    expect(out[0].text).toContain('30 messages could not reach you here between 14 November and 13 December');
    expect(out[0].text).toContain('• Title o29 (13 December, 08:00)');
    expect(out[0].text).toContain('• and 25 more');
    expect(out[1].ids).toEqual(['new']);
  });

  it('does not send a busy morning one by one', () => {
    const out = lateMessages(Array.from({ length: 6 }, (_, i) => row(`r${i}`, 6 - i)), now);
    expect(out).toHaveLength(1);
    expect(out[0].ids).toHaveLength(6);
  });

  it('says one message as one', () => {
    expect(lateMessages([row('a', 40)], now)[0].text).toMatch(/^\*One message could not reach you here on 12 December.*\n\n• Title a .*\n\nIt is in the app/s);
  });

  it('has nothing to say when nothing was missed', () => {
    expect(lateMessages([], now)).toEqual([]);
  });
});
