/**
 * A message WhatsApp would not take, from the raise to the late send, against
 * Postgres. Excluded from the ordinary merge gate. Run:
 *   npx vitest run src/lib/server/notify/resend.integration.test.ts
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';

vi.mock('$env/dynamic/private', () => ({ env: process.env }));

const { db } = await import('$lib/db');
const { notificationEvents } = await import('$lib/db/schema');
const { notifyOwner, deliveryReport, registerNotificationChannel, clearNotificationChannels } = await import('./index');
const { resendMissed } = await import('./resend');

const MARK = 'zz-resend';
const clear = () => db.delete(notificationEvents).where(like(notificationEvents.title, `${MARK}%`));
const row = async (id: string) => (await db.select().from(notificationEvents).where(eq(notificationEvents.id, id)))[0];
const raise = (title: string, data?: Record<string, unknown>) =>
  notifyOwner({ category: 'system', title: `${MARK} ${title}`, body: 'Body', whatsappText: `text of ${title}`, data, channels: { whatsapp: true, native: false } });

let connected = false;
let got: string[] = [];
let silent = false;
const channel = async (text: string) => (silent ? (got.push(text), 'unsure' as const) : connected ? (got.push(text), true) : false);

describe('a message WhatsApp would not take', () => {
  beforeEach(async () => {
    await clear();
    connected = false;
    silent = false;
    got = [];
    clearNotificationChannels();
    registerNotificationChannel('whatsapp', channel);
  });
  afterAll(clear);

  it('is kept, waits while WhatsApp is off, and goes once when it is back', async () => {
    const raised = await raise('one', { runId: 'r1' });
    expect(deliveryReport(raised)).toMatchObject({ whatsapp: 'later', channels: 'WhatsApp (when it is back)' });

    expect(await resendMissed()).toBe(0);
    expect((await row(raised.id!)).whatsappAt).toBeNull();

    connected = true;
    expect(await resendMissed()).toBe(1);
    expect(got).toEqual([expect.stringContaining('text of one')]);
    const after = await row(raised.id!);
    expect(after.whatsappAt).not.toBeNull();
    expect(after.data).toEqual({ runId: 'r1', late: true });

    expect(await resendMissed()).toBe(0);
    expect(got).toHaveLength(1);
  });

  it('is sent once by two processes at the same time', async () => {
    await raise('two');
    connected = true;
    await Promise.all([resendMissed(), resendMissed()]);
    expect(got).toHaveLength(1);
  });

  it('is not kept when it was a question a turn has given up on', async () => {
    const raised = await raise('gate', { gate: 'confirm' });
    expect(deliveryReport(raised).whatsapp).toBe('failed');
    connected = true;
    expect(await resendMissed()).toBe(0);
  });

  it('is not sent again when WhatsApp took it and never answered', async () => {
    silent = true;
    expect(deliveryReport(await raise('slow')).whatsapp).toBe('failed');
    silent = false;
    await raise('kept');
    silent = true;
    expect(await resendMissed()).toBe(1);
    expect(await resendMissed()).toBe(0);
    expect(got.filter((t) => t.includes('text of kept'))).toHaveLength(1);
    expect(got.filter((t) => t.includes('text of slow'))).toHaveLength(1);
  });
});
