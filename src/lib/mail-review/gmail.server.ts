// src/lib/mail-review/gmail.server.ts
//
// Gmail, as the review needs it. The owner's mailboxes only (`ownerGmailWhere`):
// a family member's is never read here. Reads, and nothing else.

import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { gmailAccounts, type GmailAccount } from '$lib/db/schema';
import { ownerGmailWhere } from '$lib/integrations/gmail/owner-accounts';
import { gmailService } from '$lib/integrations/gmail/service';
import { readableBody, withoutLinks } from '$lib/integrations/gmail/body';
import { senderDomain, senderName, type OpenedMail } from './review';

export interface ReviewMail {
  accounts(): Promise<{ id: number; email: string }[]>;
  /** Every message id for a search. */
  ids(accountId: number, query: string): Promise<string[]>;
  /** Null when the message has gone. */
  open(accountId: number, id: string): Promise<OpenedMail | null>;
  /** Who sent it, from its headers alone. */
  sender(accountId: number, id: string): Promise<{ domain: string; name: string } | null>;
}

const london = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const gone = (err: unknown) => {
  const e = err as { code?: unknown; status?: unknown; response?: { status?: unknown } };
  return Number(e?.status ?? e?.response?.status ?? e?.code) === 404;
};

async function account(id: number): Promise<GmailAccount> {
  const [row] = await db.select().from(gmailAccounts).where(ownerGmailWhere(eq(gmailAccounts.id, id))).limit(1);
  if (!row) throw new Error('That mailbox is no longer connected. Connect it at /admin/connections, then start a new review.');
  return row;
}

async function client(id: number) {
  return gmailService.gmailClientFor(await gmailService.getAuthenticatedClient(await account(id)));
}

export const reviewMail: ReviewMail = {
  async accounts() {
    const rows = await db.select({ id: gmailAccounts.id, email: gmailAccounts.email }).from(gmailAccounts).where(ownerGmailWhere(eq(gmailAccounts.status, 'active')));
    return rows.sort((x, y) => x.id - y.id);
  },

  async ids(accountId, query) {
    const gmail = await client(accountId);
    const out: string[] = [];
    let pageToken: string | undefined;
    do {
      const res = await gmail.users.messages.list({ userId: 'me', q: query, maxResults: 500, ...(pageToken ? { pageToken } : {}) });
      for (const m of res.data.messages ?? []) if (m.id) out.push(m.id);
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return out;
  },

  async open(accountId, id) {
    try {
      const m = await gmailService.fetchMessage(await account(accountId), id);
      const ms = Number(m.internalDate);
      const sent = m.labelIds.includes('SENT');
      return {
        id: m.id,
        // For one of his own, who it went to.
        from: sent ? m.headers.to : m.headers.from,
        subject: m.headers.subject,
        day: london.format(new Date(ms > 0 ? ms : 0)),
        text: withoutLinks(readableBody(m)),
        sent,
      };
    } catch (err) {
      if (gone(err)) return null;
      throw err;
    }
  },

  async sender(accountId, id) {
    try {
      const res = await (await client(accountId)).users.messages.get({ userId: 'me', id, format: 'metadata', metadataHeaders: ['From'] });
      const from = res.data.payload?.headers?.find((h) => h.name?.toLowerCase() === 'from')?.value;
      return from ? { domain: senderDomain(from), name: senderName(from) } : null;
    } catch (err) {
      if (gone(err)) return null;
      throw err;
    }
  },
};
