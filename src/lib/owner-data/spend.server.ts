// src/lib/owner-data/spend.server.ts
//
// The owner's spend: verified `daydream_spend` rows, RECONCILED — bank and
// PayPal lines are payments, an email is paperwork about one, a bank top-up of
// PayPal funds PayPal payments (`./ledger`). The quarantine
// (`verified = false`) is the extractor's whole point. Shared by the think loop
// (`$lib/daydream/think/reads` re-exports it) and chat's `spend_ledger`
// (`./chat-tools`) — overhaul plan 2026-10-28, P2-2.

import { localDay } from './day';
import { formatLedger, sameMerchant, staleFeedNote } from './ledger';
import { latestLedgerDays, loadLedger } from './ledger.server';

function clampInt(raw: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
}

export async function spendTool(args: Record<string, unknown>, now = new Date()): Promise<string> {
  const days = clampInt(args.days, 7, 180, 60);
  const q = typeof args.merchant === 'string' ? args.merchant.trim().slice(0, 80) : '';
  const floor = localDay(new Date(now.getTime() - days * 86_400_000));
  // Reconciled BEFORE the merchant filter: a receipt for "Apple" must still
  // find the bank line, and a top-up its PayPal payments (`ledger.ts`).
  const [lines, latest] = await Promise.all([loadLedger(floor), latestLedgerDays()]);
  const stale = staleFeedNote(latest, localDay(now));
  const needle = q.toLowerCase();
  const text = formatLedger(lines, {
    days,
    since: floor,
    filter: q ? (l) => l.merchant.toLowerCase().includes(needle) || sameMerchant(l.merchant, q) : undefined,
  });
  // A kind of spending ("groceries") matches no shop's name. An empty answer to
  // that was read as "you spent nothing", so give every shop to pick from.
  const all = !text && q ? formatLedger(lines, { days, since: floor, maxLines: 100, maxMerchants: 80 }) : '';
  if (all) {
    const note = `No shop is called "${q}". This filter matches shop names, not kinds of spending. Everything in the window is below: if "${q}" is a kind of spending, add up the shops that fit and name them.`;
    return [stale, note, all].filter(Boolean).join('\n\n');
  }
  const answer = text || `No verified spend in the last ${days} days${q ? ` matching "${q}"` : ''}. Absence of evidence, not of spending.`;
  return stale ? `${stale}\n\n${answer}` : answer;
}
