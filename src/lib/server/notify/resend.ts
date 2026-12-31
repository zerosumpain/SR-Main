/**
 * Messages WhatsApp would not take, sent when it is back.
 *
 * WhatsApp logs itself out now and then, and somebody has to scan a code to
 * bring it back: once, that took a month. Everything raised in that time was
 * written down and never sent. `notifyOwner` now marks such a row `data.unsent`
 * (in SR-Workflows' copy of it too: the ledger is shared), and this sends it.
 *
 * What was raised in the last few hours goes as it was written, with the time it
 * is from. Anything older, or more than a handful, comes as ONE message that
 * says what was missed, so mending the connection is not punished with a flood.
 *
 * There is no separate test of the connection: the first message is the test. A
 * row is CLAIMED before it is sent, so two processes during a release send it once.
 */

import os from 'node:os';
import { and, asc, gt, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { notificationEvents } from '$lib/db/schema';
import { notificationChannel, type NotificationSender } from './channels';

const EVERY_MS = 2 * 60_000;
/** Sent as written if it is no older than this. Past it, a morning briefing is history. */
const FRESH_MS = 12 * 60 * 60_000;
const AT_MOST = 4;
const NAMED = 5;
const KEEP_DAYS = 45;
const CLAIM_MINUTES = 10;
const ZONE = 'Europe/London';

export interface Unsent {
  id: string;
  title: string;
  text: string;
  createdAt: Date;
}

export interface LateMessage {
  ids: string[];
  text: string;
}

const dayOf = (at: Date) => at.toLocaleDateString('en-GB', { timeZone: ZONE, day: 'numeric', month: 'long' });
const timeOf = (at: Date) => at.toLocaleTimeString('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });

/** What to send for the messages that were missed, oldest first. PURE. */
export function lateMessages(rows: Unsent[], now: Date): LateMessage[] {
  const recent = rows.filter((r) => now.getTime() - r.createdAt.getTime() < FRESH_MS);
  const whole = recent.length <= AT_MOST ? recent : [];
  const rest = rows.filter((r) => !whole.includes(r));
  const out: LateMessage[] = [];
  if (rest.length) out.push({ ids: rest.map((r) => r.id), text: missed(rest) });
  for (const r of whole) {
    const when = dayOf(r.createdAt) === dayOf(now) ? 'today' : 'yesterday';
    out.push({ ids: [r.id], text: `_From ${timeOf(r.createdAt)} ${when}. WhatsApp was not connected then._\n\n${r.text}` });
  }
  return out;
}

function missed(rows: Unsent[]): string {
  const [first, last] = [dayOf(rows[0].createdAt), dayOf(rows[rows.length - 1].createdAt)];
  const when = first === last ? `on ${first}` : `between ${first} and ${last}`;
  const named = rows.slice(-NAMED).reverse();
  const more = rows.length - named.length;
  return [
    `*${rows.length === 1 ? 'One message' : `${rows.length} messages`} could not reach you here ${when}, because WhatsApp was not connected.*`,
    '',
    ...named.map((r) => `• ${r.title} (${dayOf(r.createdAt)}, ${timeOf(r.createdAt)})`),
    ...(more ? [`• and ${more} more`] : []),
    '',
    `${rows.length === 1 ? 'It is' : 'They are'} in the app's list of notifications.`,
  ].join('\n');
}

const unsent = sql`${notificationEvents.data} -> 'unsent'`;

/** One pass. Returns how many messages went. Never throws. */
export async function resendMissed(deps: { send?: NotificationSender; now?: Date } = {}): Promise<number> {
  const send = deps.send ?? notificationChannel('whatsapp');
  if (!send) return 0;
  const now = deps.now ?? new Date();
  let sent = 0;
  try {
    const rows = await db
      .select({
        id: notificationEvents.id,
        title: notificationEvents.title,
        body: notificationEvents.body,
        text: sql<string | null>`${unsent} ->> 'text'`,
        createdAt: notificationEvents.createdAt,
      })
      .from(notificationEvents)
      .where(
        and(
          isNull(notificationEvents.whatsappAt),
          sql`${unsent} is not null`,
          gt(notificationEvents.createdAt, new Date(now.getTime() - KEEP_DAYS * 86_400_000)),
        ),
      )
      .orderBy(asc(notificationEvents.createdAt))
      .limit(500);

    for (const late of lateMessages(rows.map((r) => ({ ...r, text: r.text ?? `*${r.title}*\n\n${r.body}` })), now)) {
      const claimed = await db
        .update(notificationEvents)
        .set({ data: sql`jsonb_set(${notificationEvents.data}, '{unsent,claimedAt}', to_jsonb(now()))` })
        .where(
          and(
            inArray(notificationEvents.id, late.ids),
            isNull(notificationEvents.whatsappAt),
            sql`${unsent} is not null`,
            sql`coalesce((${unsent} ->> 'claimedAt')::timestamptz, '-infinity') < now() - make_interval(mins => ${CLAIM_MINUTES})`,
          ),
        )
        .returning({ id: notificationEvents.id });
      const mine = claimed.map((r) => r.id);
      // 'unsure' counts as gone: it may have reached him, and once more is a message twice every two minutes.
      const ok = mine.length === late.ids.length && (await send(late.text));
      if (!ok) {
        // Still not connected, or another process has them. Either way, not now.
        if (mine.length) {
          await db.update(notificationEvents).set({ data: sql`${notificationEvents.data} #- '{unsent,claimedAt}'` }).where(inArray(notificationEvents.id, mine));
        }
        return sent;
      }
      await db
        .update(notificationEvents)
        .set({ whatsappAt: new Date(), data: sql`(${notificationEvents.data} - 'unsent') || '{"late": true}'::jsonb` })
        .where(inArray(notificationEvents.id, mine));
      sent++;
    }
  } catch (error) {
    console.error('[notify-resend] pass failed:', (error as Error).message);
  }
  if (sent) console.log(`[notify-resend] sent ${sent} late message(s)`);
  return sent;
}

let timer: ReturnType<typeof setInterval> | undefined;
let busy = false;

export function startResend(): void {
  if (timer) return;
  // The development copy must not send his messages, nor reach for the session production holds.
  if (os.hostname() === 'homeserv') return;
  timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void resendMissed().finally(() => (busy = false));
  }, EVERY_MS);
  timer.unref?.();
}

export function stopResend(): void {
  if (timer) clearInterval(timer);
  timer = undefined;
}
