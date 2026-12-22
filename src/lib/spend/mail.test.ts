import { describe, it, expect, vi, beforeEach } from 'vitest';
import { emailText, htmlToText, mailQuery, mentionsMoney, readMailReply, readMailRequest, senderName } from './mail';

const settings = new Map<string, unknown>();
vi.mock('$lib/server/models/settings', () => ({
  getSetting: async (k: string) => settings.get(k) ?? null,
  setSetting: async (k: string, v: unknown) => void settings.set(k, structuredClone(v)),
}));
const { MAIL_SETTING, readMail, settleMailScan, startMailScan } = await import('./mail.server');

describe('mail helpers', () => {
  it('builds a dated Gmail query that leaves out chats, spam and social mail', () => {
    const q = mailQuery('2026-09-22');
    expect(q.startsWith('after:2026/09/22 (')).toBe(true);
    expect(q).toContain('-in:spam');
    expect(q).toContain('-category:social');
  });

  it('finds money in text and reads HTML receipts', () => {
    expect(mentionsMoney('Total £12.50')).toBe(true);
    expect(mentionsMoney('Total: 12.50 GBP')).toBe(true);
    expect(mentionsMoney('Your parcel is on its way')).toBe(false);
    expect(htmlToText('<style>x{}</style><table><tr><td>Total</td><td>&pound;9.99</td></tr></table>')).toBe('Total 9.99'.replace('9.99', '£9.99'));
  });

  it('names a sender without keeping the address', () => {
    expect(senderName('"Octopus Energy" <hello@octopus.energy>')).toBe('Octopus Energy');
    expect(senderName('receipts@mail.example.co.uk')).toBe('example.co.uk');
    expect(emailText({ from: 'A <a@b.c>', subject: 'S', day: '2026-12-01', text: 'x'.repeat(5000) }).length).toBeLessThan(2600);
  });

  it('keeps only answers that fit the shape', () => {
    const reply = `Here you go: [
      {"i":1,"money":true,"kind":"receipt","vendor":"Tesco","what":"Groceries","amount":"£45.20","currency":"gbp","due":null,"confidence":"high"},
      {"i":2,"money":true,"kind":"wire","vendor":"<b>X</b>","what":"y","amount":-3,"currency":"GBP","due":"soon","confidence":"sure"},
      {"i":2,"money":false},
      {"i":9,"money":true}
    ]`;
    const out = readMailReply(reply, 3);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ i: 1, kind: 'receipt', amountMinor: 4520, currency: 'GBP', confidence: 'high' });
    expect(out[1]).toMatchObject({ i: 2, kind: 'other', vendor: 'b X /b', amountMinor: null, currency: null, dueDay: null, confidence: 'low' });
    expect(readMailReply('not json', 1)).toEqual([]);
  });

  it('accepts read, and a scan of 1 to 365 days', () => {
    expect(readMailRequest({ op: 'read' })).toEqual({ op: 'read' });
    expect(readMailRequest({ op: 'scan', days: 90 })).toEqual({ op: 'scan', days: 90 });
    expect(typeof readMailRequest({ op: 'scan', days: 400 })).toBe('string');
    expect(typeof readMailRequest({ op: 'send' })).toBe('string');
  });
});

describe('reading the inbox', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const box: Record<string, { subject: string; text: string; day: string }> = {
    m1: { subject: 'Your Tesco receipt', text: 'Total £45.20', day: '2026-12-18' },
    m2: { subject: 'Your parcel is on its way', text: 'Arriving Tuesday', day: '2026-12-17' },
    m3: { subject: 'Big sale: 50% off', text: 'Prices from £9.99', day: '2026-12-16' },
  };
  const deps = (complete = vi.fn(async () => '[{"i":1,"money":true,"kind":"receipt","vendor":"Tesco","what":"Groceries","amount":45.2,"currency":"GBP","due":null,"confidence":"high"},{"i":2,"money":false,"confidence":"high"}]')) => ({
    accounts: async () => [{ id: 1, email: 'me@example.com' }],
    list: vi.fn(async () => Object.keys(box)),
    open: vi.fn(async (_a: unknown, id: string) => ({ id, threadId: `t${id}`, from: 'Shop <s@shop.example>', ...box[id] })),
    complete,
    now: () => now,
  });

  beforeEach(() => settings.clear());

  it('keeps receipts, remembers what was not money, and never opens a message twice', async () => {
    const d = deps();
    expect(startMailScan(90, d).started).toBe(true);
    expect(startMailScan(90, d).started).toBe(false); // one read at a time
    const run = await settleMailScan();
    expect(run).toMatchObject({ error: null, toOpen: 3, opened: 3, found: 1, more: false });
    // The parcel note had no amount: dropped before the model was asked.
    expect(d.complete).toHaveBeenCalledTimes(1);
    expect((d.complete.mock.calls[0] as unknown as string[])[1]).not.toContain('parcel');
    const r = await readMail();
    expect(r.items).toEqual([expect.objectContaining({ id: 'm1', vendor: 'Tesco', amountMinor: 4520, account: 'me@example.com', from: 'Shop', day: '2026-12-18' })]);
    expect(r.readFrom).toBe('2026-09-22');
    expect((settings.get(MAIL_SETTING) as { skipped: string[] }).skipped.sort()).toEqual(['m2', 'm3']);

    const again = deps();
    startMailScan(90, again);
    await settleMailScan();
    expect(again.open).not.toHaveBeenCalled();
    expect(again.complete).not.toHaveBeenCalled();
  });

  it('goes on past a question that failed, without calling the window read, and stops when none are answered', async () => {
    const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`x${String(i).padStart(2, '0')}`, { subject: 'Receipt', text: 'Total £45.20', day: '2026-12-18' }]));
    const run = async (n: number, complete: ReturnType<typeof deps>['complete']) => {
      const box = many(n);
      startMailScan(90, { ...deps(complete), list: vi.fn(async () => Object.keys(box)), open: vi.fn(async (_a: unknown, id: string) => ({ id, threadId: id, from: 'Shop <s@shop.example>', ...box[id] })) });
      return settleMailScan();
    };
    const one = '[{"i":1,"money":true,"kind":"receipt","vendor":"Tesco","what":"Food","amount":45.2,"currency":"GBP","due":null,"confidence":"high"}]';
    expect(await run(12, vi.fn(async () => one).mockRejectedValueOnce(new Error('out of room')))).toMatchObject({ error: null, found: 1, more: true });
    expect((await readMail()).readFrom).toBeNull();
    const dead = vi.fn(async (): Promise<string> => { throw new Error('no answer'); });
    expect((await run(30, dead))?.error).toMatch(/not answering/);
    expect(dead).toHaveBeenCalledTimes(3);
    expect((await readMail()).items).toHaveLength(1);
  });

  it('reports a failed read and keeps nothing from it', async () => {
    startMailScan(30, { ...deps(), accounts: async () => [] });
    const run = await settleMailScan();
    expect(run?.error).toMatch(/No Gmail account/);
    expect((await readMail()).items).toEqual([]);
  });
});
