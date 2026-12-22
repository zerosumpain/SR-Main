// Reading the owner's inbox for money, and keeping what was found.
//
// The owner presses for it in SR-Spend. A read lists the owner's mailboxes for
// money words since the start of the window, opens the messages it has not
// judged before (at most MAIL_MAX_MESSAGES a read), drops anything with no
// amount in it for free, and asks JKAI's extraction model about the rest, six
// at a time. It runs in the background: a year of mail outlasts any request,
// so `scan` starts it and `read` reports how far it has got.
//
// Owner mailboxes only, through ownerGmailWhere: a family member's mailbox is
// never read here. What is kept, in app_settings under one key, is the sender's
// name, the subject, the day, and what the model read off it — not the body.
// The model never sees the bank: SR-Spend pairs emails with payments itself.

import { eq } from 'drizzle-orm';
import { withActivity } from '$lib/context/activity';
import {
  MAIL_BATCH,
  MAIL_MAX_MESSAGES,
  MAIL_SYSTEM,
  emailText,
  emptyMailStore,
  htmlToText,
  mailPrompt,
  mailQuery,
  mentionsMoney,
  pruneMailStore,
  readMailReply,
  senderName,
  type MailItem,
  type MailStore,
} from './mail';
import { windowFor } from './truelayer';

export const MAIL_SETTING = 'spend.mail';
const OPEN_AT_ONCE = 4;
const LIST_MAX = 500;

/** A read in progress, or the last one to finish, for `read` to report. */
export interface MailRun {
  startedAt: string;
  finishedAt: string | null;
  days: number;
  /** Messages the read will open, and how many it has. */
  toOpen: number;
  opened: number;
  /** Emails about money found by this read. */
  found: number;
  /** More matched than one read opens: another read carries on. */
  more: boolean;
  error: string | null;
}

let current: MailRun | null = null;
let last: MailRun | null = null;

interface Account {
  id: number;
  email: string;
}

interface Opened {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  day: string;
  text: string;
}

export interface MailDeps {
  accounts: () => Promise<Account[]>;
  list: (account: Account, query: string, max: number) => Promise<string[]>;
  open: (account: Account, id: string) => Promise<Opened>;
  complete: (system: string, prompt: string) => Promise<string>;
  now: () => Date;
}

const london = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

async function liveDeps(): Promise<MailDeps> {
  const [{ db }, { gmailAccounts }, { ownerGmailWhere }, { gmailService }] = await Promise.all([
    import('$lib/db'),
    import('$lib/db/schema'),
    import('$lib/integrations/gmail/owner-accounts'),
    import('$lib/integrations/gmail/service'),
  ]);
  const full = new Map<number, unknown>();
  return {
    accounts: async () => {
      const rows = await db.select().from(gmailAccounts).where(ownerGmailWhere(eq(gmailAccounts.status, 'active')));
      for (const r of rows) full.set(r.id, r);
      return rows.map((r) => ({ id: r.id, email: r.email }));
    },
    list: (a, q, max) => gmailService.listMessages(full.get(a.id) as never, q, max),
    open: async (a, id) => {
      const m = await gmailService.fetchMessage(full.get(a.id) as never, id);
      const ms = Number(m.internalDate);
      return {
        id: m.id,
        threadId: m.threadId,
        from: m.headers.from,
        subject: m.headers.subject,
        day: london.format(Number.isFinite(ms) && ms > 0 ? new Date(ms) : new Date()),
        // bodyText is text/plain only: an HTML-only receipt would read as empty.
        text: m.bodyText.trim() ? m.bodyText : htmlToText(m.bodyHtml),
      };
    },
    complete: async (system, prompt) => {
      const [{ getLLMClient }, { resolveExtractionModel }] = await Promise.all([
        import('$lib/llm/client'),
        import('$lib/server/models/workload-settings'),
      ]);
      const { client, model } = await getLLMClient(await resolveExtractionModel());
      const res = await withActivity('extraction', () =>
        client.chat.completions.create({
          model,
          temperature: 0,
          max_tokens: 1800,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
        }),
      );
      return res.choices[0]?.message?.content ?? '';
    },
    now: () => new Date(),
  };
}

async function loadStore(): Promise<MailStore> {
  const { getSetting } = await import('$lib/server/models/settings');
  const v = await getSetting<MailStore>(MAIL_SETTING);
  return v && typeof v === 'object' && v.items ? { ...emptyMailStore(), ...v } : emptyMailStore();
}

async function saveStore(s: MailStore): Promise<void> {
  const { setSetting } = await import('$lib/server/models/settings');
  await setSetting(MAIL_SETTING, pruneMailStore(s));
}

export async function readMail(): Promise<{ items: MailItem[]; readFrom: string | null; readAt: string | null; running: MailRun | null; last: MailRun | null }> {
  const s = await loadStore();
  return {
    items: Object.values(s.items).sort((a, b) => b.day.localeCompare(a.day)),
    readFrom: s.readFrom,
    readAt: s.readAt,
    running: current,
    last,
  };
}

/** Start a read of the last `days` of mail, unless one is already going. */
export function startMailScan(days: number, deps?: MailDeps): { started: boolean; running: MailRun } {
  if (current && !current.finishedAt) return { started: false, running: current };
  const run: MailRun = { startedAt: new Date().toISOString(), finishedAt: null, days, toOpen: 0, opened: 0, found: 0, more: false, error: null };
  current = run;
  const done = (error: string | null) => {
    run.error = error;
    run.finishedAt = new Date().toISOString();
    last = run;
    if (current === run) current = null;
  };
  void (async () => {
    try {
      await scan(run, deps ?? (await liveDeps()));
      done(null);
    } catch (e) {
      console.warn('[spend mail] read failed:', e instanceof Error ? e.message : e);
      done(e instanceof Error ? e.message.slice(0, 200) : 'The read failed.');
    }
  })();
  return { started: true, running: run };
}

/** For tests: wait for the read in progress to finish. */
export async function settleMailScan(): Promise<MailRun | null> {
  while (current && !current.finishedAt) await new Promise((r) => setTimeout(r, 5));
  return last;
}

async function scan(run: MailRun, deps: MailDeps): Promise<void> {
  const now = deps.now();
  const from = windowFor(now, run.days).from;
  const store = await loadStore();
  const known = new Set([...Object.keys(store.items), ...store.skipped]);

  // The page shows these messages: say what went wrong in words, and log the detail.
  let accounts: Account[];
  try {
    accounts = await deps.accounts();
  } catch (e) {
    console.warn('[spend mail] owner Gmail accounts unreadable:', e instanceof Error ? e.message : e);
    throw new Error('The site could not read which Gmail accounts are connected.');
  }
  if (!accounts.length) throw new Error('No Gmail account is connected for the owner. Connect one at /admin/connections/gmail.');

  // Newest first across mailboxes; messages judged before are not opened again.
  // One mailbox refusing does not stop the others.
  const todo: Array<{ account: Account; id: string }> = [];
  const refused: string[] = [];
  for (const account of accounts) {
    try {
      const ids = await deps.list(account, mailQuery(from), LIST_MAX);
      for (const id of ids) if (!known.has(id)) todo.push({ account, id });
    } catch (e) {
      console.warn(`[spend mail] listing ${account.id} failed:`, e instanceof Error ? e.message : e);
      refused.push(account.email);
    }
  }
  if (refused.length === accounts.length) throw new Error(`Gmail refused the search (${refused.join(', ')}). It may need reconnecting at /admin/connections/gmail.`);
  run.more = todo.length > MAIL_MAX_MESSAGES;
  const queue = todo.slice(0, MAIL_MAX_MESSAGES);
  run.toOpen = queue.length;

  // Open, and drop anything with no amount in it before the model sees it.
  const money: Array<{ account: Account; m: Opened }> = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(OPEN_AT_ONCE, queue.length) }, async () => {
      while (next < queue.length) {
        const job = queue[next++];
        try {
          const m = await deps.open(job.account, job.id);
          if (mentionsMoney(`${m.subject}\n${m.text}`)) money.push({ account: job.account, m });
          else store.skipped.push(job.id);
        } catch {
          /* unreadable now; tried again next read */
        }
        run.opened++;
      }
    }),
  );

  // Six to a question. An email the answer leaves out is asked about next read.
  money.sort((a, b) => b.m.day.localeCompare(a.m.day));
  for (let i = 0; i < money.length; i += MAIL_BATCH) {
    const batch = money.slice(i, i + MAIL_BATCH);
    const reply = await deps.complete(MAIL_SYSTEM, mailPrompt(batch.map(({ m }) => emailText(m))));
    for (const r of readMailReply(reply, batch.length)) {
      const { account, m } = batch[r.i - 1];
      if (!r.money || r.confidence === 'low') {
        store.skipped.push(m.id);
        continue;
      }
      store.items[m.id] = {
        id: m.id,
        threadId: m.threadId,
        account: account.email,
        from: senderName(m.from),
        subject: m.subject.replace(/\s+/g, ' ').trim().slice(0, 140),
        day: m.day,
        kind: r.kind,
        vendor: r.vendor || senderName(m.from),
        what: r.what,
        amountMinor: r.amountMinor,
        currency: r.currency,
        dueDay: r.dueDay && r.dueDay !== m.day ? r.dueDay : null,
        confidence: r.confidence,
      };
      run.found++;
    }
    await saveStore(store);
  }

  if (!run.more) store.readFrom = !store.readFrom || from < store.readFrom ? from : store.readFrom;
  store.readAt = now.toISOString();
  await saveStore(store);
}

/**
 * Invented mail for the local stack's sample household, made from its own
 * payments so the pairing in SR-Spend has something true to find: receipts
 * that match, a bill whose payment came days later, an order whose payment
 * differs, and two emails with no payment at all.
 */
export async function sampleMail(now: Date, days = 365): Promise<MailItem[]> {
  const { sampleSpend, samplePayPal } = await import('./sample');
  const { from, to, txs } = sampleSpend(now, days);
  const out: MailItem[] = [];
  const add = (m: Omit<MailItem, 'threadId' | 'account' | 'confidence'> & { confidence?: MailItem['confidence'] }) =>
    out.push({ threadId: m.id, account: 'owner@example.com', confidence: 'high', ...m });
  const shift = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const pick = (name: RegExp, every: number, direction: 'out' | 'in' = 'out') => txs.filter((t) => name.test(t.description) && t.direction === direction).filter((_, i) => i % every === 0);

  for (const t of pick(/^FRESHWAY/, 3))
    add({ id: `s-fw-${t.id}`, from: 'Freshway Stores', subject: 'Your Freshway e-receipt', day: t.day, kind: 'receipt', vendor: 'Freshway Stores', what: 'Groceries', amountMinor: t.amountMinor, currency: 'GBP', dueDay: null });
  for (const t of pick(/^SKYLINE/, 1))
    add({ id: `s-sk-${t.id}`, from: 'Skyline Mobile', subject: 'Your Skyline bill is ready', day: shift(t.day, -6), kind: 'bill', vendor: 'Skyline Mobile', what: 'Mobile plan, monthly bill', amountMinor: t.amountMinor, currency: 'GBP', dueDay: t.day });
  for (const t of pick(/^GRIDWISE/, 1))
    add({ id: `s-gw-${t.id}`, from: 'Gridwise Energy', subject: 'Your energy statement', day: shift(t.day, -9), kind: 'bill', vendor: 'Gridwise Energy', what: 'Electricity and gas', amountMinor: t.amountMinor, currency: 'GBP', dueDay: t.day });
  for (const t of pick(/^RIVERMART/, 2)) {
    add({ id: `s-rm-${t.id}`, from: 'Rivermart', subject: 'Your Rivermart order has been placed', day: shift(t.day, -1), kind: 'order', vendor: 'Rivermart', what: 'Household order', amountMinor: t.amountMinor + (out.length % 5 === 0 ? 250 : 0), currency: 'GBP', dueDay: null });
    add({ id: `s-rd-${t.id}`, from: 'Rivermart', subject: 'Your Rivermart order is on its way', day: t.day, kind: 'receipt', vendor: 'Rivermart', what: 'Household order', amountMinor: t.amountMinor, currency: 'GBP', dueDay: null });
  }
  for (const t of pick(/^RIVERMART/, 1, 'in'))
    add({ id: `s-rr-${t.id}`, from: 'Rivermart', subject: 'Your refund is on its way', day: shift(t.day, -2), kind: 'refund', vendor: 'Rivermart', what: 'Refund for a returned item', amountMinor: t.amountMinor, currency: 'GBP', dueDay: null });
  // Bought through PayPal: the shop's own email, in the shop's own currency.
  for (const [i, p] of samplePayPal(now, { from, to }).filter((r) => r.name && r.status === 'S').entries()) {
    if (p.name === 'Retro Parts Co' || i % 3 === 2) continue;
    add({ id: `s-pp-${p.id}`, from: p.name, subject: p.currency === 'USD' ? `Invoice from ${p.name}` : `Your ${p.name} order`, day: p.day, kind: p.name === 'PixelCloud' ? 'subscription' : 'receipt', vendor: p.name, what: p.items[0] ?? null, amountMinor: -p.amountMinor, currency: p.currency, dueDay: null });
  }
  const today = london.format(now);
  add({ id: 's-water-due', from: 'Northwater', subject: 'Your water bill', day: shift(today, -4), kind: 'bill', vendor: 'Northwater', what: 'Water and sewerage, half year', amountMinor: 21840, currency: 'GBP', dueDay: shift(today, 12) });
  add({ id: 's-paypal-order', from: 'Parcelpost Books', subject: 'Order confirmed: 2 items', day: shift(today, -20), kind: 'order', vendor: 'Parcelpost Books', what: 'Two paperbacks, paid by another card', amountMinor: 2398, currency: 'GBP', dueDay: null });
  return out.sort((a, b) => b.day.localeCompare(a.day));
}
