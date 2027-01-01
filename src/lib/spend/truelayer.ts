// src/lib/spend/truelayer.ts
//
// Reading TrueLayer's Data API payloads into the shape /projects/spend works
// on. PURE — `load.server.ts` does the calling, this file does the reading, so
// the part that can misread a bank's shape is testable against captured
// payloads (the same split as $lib/daydream/spend/bank.ts).
//
// Nothing raw leaves the server: account and sort-code numbers, provider ids
// and `meta` stay here. The page gets a display name, a direction, an amount
// in minor units, a London day and TrueLayer's own classification.

/** Days are the household's, not the server's: the server runs UTC. */
const TZ = 'Europe/London';

export type SourceKind = 'account' | 'card';

export interface SpendSource {
  id: string;
  kind: SourceKind;
  /** e.g. "Current account", "Credit card ··1234". */
  name: string;
  provider: string;
  currency: string;
}

export interface SpendTx {
  id: string;
  sourceId: string;
  /** The bank's own timestamp, verbatim. */
  ts: string;
  /** YYYY-MM-DD in Europe/London. */
  day: string;
  description: string;
  /** Display name: TrueLayer's merchant_name, else a cleaned description. */
  merchant: string;
  /** Grouping key for the merchant: lowercase, store numbers stripped. */
  merchantKey: string;
  direction: 'out' | 'in';
  /** Always positive; `direction` says which way it went. */
  amountMinor: number;
  currency: string;
  /** TrueLayer's top-level classification, or a fallback from the kind. */
  category: string;
  subcategory: string | null;
  /** TrueLayer's transaction_category: PURCHASE, DIRECT_DEBIT, TRANSFER… */
  kind: string;
}

export interface Balance {
  sourceId: string;
  /** An account: what is in it, below nought when overdrawn. A card: what is owed on it. */
  currentMinor: number;
  availableMinor: number | null;
  /** An arranged overdraft, or a card's credit limit. */
  limitMinor: number | null;
  currency: string;
  /** When the bank was asked. */
  at: string;
}

export interface Commitment {
  sourceId: string;
  type: 'Direct debit' | 'Standing order';
  name: string;
  status: string | null;
  frequency: string | null;
  /** The last (direct debit) or next (standing order) amount, when the bank says. */
  amountMinor: number | null;
  lastDay: string | null;
  nextDay: string | null;
}

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function localDay(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return dayFmt.format(new Date(ms));
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const toMinor = (v: number): number => Math.round(Math.abs(v) * 100);

/** Where TrueLayer gives no classification, the kind is the best we have. */
const KIND_FALLBACK: Record<string, string> = {
  ATM: 'Cash',
  TRANSFER: 'Transfers',
  FEE: 'Fees and interest',
  INTEREST: 'Fees and interest',
};

function titleCase(s: string): string {
  // Only rewrite SHOUTED text; "eBay" or "McDonald's" as the bank wrote them stay.
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (_m, pre: string, c: string) => pre + c.toUpperCase());
}

/**
 * A readable merchant from a bank description. UK banks pack a card
 * reference, a date code and a location around the name —
 * `4628 18DEC26 C , TESCO STORES 3297 , LONDON GB` — and a store number on
 * the end splits one shop into twenty. Heuristic by nature; the description
 * is kept verbatim beside it on every row.
 */
export function cleanMerchant(description: string): string {
  const parts = description
    .split(/\s+,\s+|\s{2,}/)
    .map((p) => p.trim())
    // A segment that is only a card ref and date code (`4628 18DEC26 C`).
    .filter((p) => p && !/^\d{4}\s+\d{2}[A-Z]{3}\d{2}(\s+[A-Z])?$/i.test(p));
  let name = parts[0] ?? description;
  name = name
    .replace(/^(card payment to|direct debit to|payment to|dd|so|bp|pos|vis|)\s+/i, '')
    .replace(/\bon \d{2} [a-z]{3}\b.*$/i, '')
    .replace(/[*#]?\d{3,}\b/g, '')
    .replace(/\s+(gb|gbr|uk)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return titleCase(name || description.trim() || 'Unknown');
}

export function merchantKeyOf(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/[^a-z\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'unknown';
}

/**
 * One `/transactions` result → a SpendTx. Null for anything that cannot be
 * read with confidence: no id, no time, no amount, or a zero.
 *
 * Direction follows `transaction_type`, as in daydream/spend/bank.ts: the sign
 * of `amount` differs between providers and between accounts and cards, the
 * type does not.
 */
export function fromTrueLayerTx(tx: Record<string, unknown>, sourceId: string): SpendTx | null {
  const id = str(tx.transaction_id);
  const ts = str(tx.timestamp);
  const amount = typeof tx.amount === 'number' ? tx.amount : null;
  const type = str(tx.transaction_type).toUpperCase();
  if (!id || !ts || amount == null || amount === 0) return null;
  if (type !== 'DEBIT' && type !== 'CREDIT') return null;
  const day = localDay(ts);
  if (!day) return null;

  const description = str(tx.description);
  const merchant = titleCase(str(tx.merchant_name)) || cleanMerchant(description);
  const classes = Array.isArray(tx.transaction_classification)
    ? tx.transaction_classification.filter((c): c is string => typeof c === 'string' && c.trim() !== '')
    : [];
  const kind = str(tx.transaction_category).toUpperCase() || 'UNKNOWN';

  return {
    id,
    sourceId,
    ts,
    day,
    description: description.slice(0, 300),
    merchant: merchant.slice(0, 120),
    merchantKey: merchantKeyOf(merchant),
    direction: type === 'DEBIT' ? 'out' : 'in',
    amountMinor: toMinor(amount),
    currency: str(tx.currency) || 'GBP',
    category: classes[0] ?? KIND_FALLBACK[kind] ?? 'Uncategorised',
    subcategory: classes[1] ?? null,
    kind,
  };
}

/** One `/accounts` result → a source. Account numbers are deliberately dropped. */
export function fromTrueLayerAccount(a: Record<string, unknown>): SpendSource | null {
  const id = str(a.account_id);
  if (!id) return null;
  const provider = str((a.provider as Record<string, unknown> | undefined)?.display_name);
  const type = str(a.account_type).toLowerCase();
  return {
    id,
    kind: 'account',
    name: str(a.display_name) || (type ? `${titleCase(type.toUpperCase())} account` : 'Account'),
    provider,
    currency: str(a.currency) || 'GBP',
  };
}

/** One `/cards` result → a source, named by its last four digits only. */
export function fromTrueLayerCard(c: Record<string, unknown>): SpendSource | null {
  const id = str(c.account_id);
  if (!id) return null;
  const provider = str((c.provider as Record<string, unknown> | undefined)?.display_name);
  const last4 = str(c.partial_card_number).replace(/\D/g, '').slice(-4);
  const base = str(c.display_name) || 'Card';
  return {
    id,
    kind: 'card',
    name: last4 && !base.includes(last4) ? `${base} ··${last4}` : base,
    provider,
    currency: str(c.currency) || 'GBP',
  };
}

export function fromDirectDebit(d: Record<string, unknown>, sourceId: string): Commitment | null {
  const name = str(d.name);
  if (!name) return null;
  const amt = typeof d.previous_payment_amount === 'number' ? d.previous_payment_amount : null;
  const last = str(d.previous_payment_timestamp);
  return {
    sourceId,
    type: 'Direct debit',
    name: titleCase(name),
    status: str(d.status) || null,
    frequency: null,
    amountMinor: amt == null ? null : toMinor(amt),
    lastDay: last ? localDay(last) : null,
    nextDay: null,
  };
}

export function fromStandingOrder(s: Record<string, unknown>, sourceId: string): Commitment | null {
  const name = str(s.payee) || str(s.reference);
  if (!name) return null;
  const amt = typeof s.next_payment_amount === 'number' ? s.next_payment_amount : null;
  const next = str(s.next_payment_date);
  return {
    sourceId,
    type: 'Standing order',
    name: titleCase(name),
    status: str(s.status) || null,
    frequency: str(s.frequency) || null,
    amountMinor: amt == null ? null : toMinor(amt),
    lastDay: null,
    nextDay: next ? localDay(next) : null,
  };
}

/**
 * Split [from, to] (inclusive YYYY-MM-DD) into back-to-back ranges of at most
 * `size` days. The catalogue call caps a response at 100 KB, so a long window
 * is asked for in slices, and a slice that still comes back cut is halved.
 */
export function sliceRange(from: string, to: string, size: number): Array<{ from: string; to: string }> {
  const out: Array<{ from: string; to: string }> = [];
  const day = 86_400_000;
  const end = Date.parse(`${to}T00:00:00Z`);
  let start = Date.parse(`${from}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return out;
  const step = Math.max(1, Math.floor(size));
  while (start <= end) {
    const stop = Math.min(end, start + (step - 1) * day);
    out.push({ from: iso(start), to: iso(stop) });
    start = stop + day;
  }
  return out;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Halve a range; null when it is already one day. */
export function halveRange(r: { from: string; to: string }): [{ from: string; to: string }, { from: string; to: string }] | null {
  const a = Date.parse(`${r.from}T00:00:00Z`);
  const b = Date.parse(`${r.to}T00:00:00Z`);
  if (!(b > a)) return null;
  const days = Math.round((b - a) / 86_400_000) + 1;
  const mid = a + (Math.floor(days / 2) - 1) * 86_400_000;
  return [
    { from: r.from, to: iso(mid) },
    { from: iso(mid + 86_400_000), to: r.to },
  ];
}

/** The window ending today (London), `days` long, inclusive. */
export function windowFor(now: Date, days: number): { from: string; to: string } {
  return {
    from: dayFmt.format(new Date(now.getTime() - (days - 1) * 86_400_000)),
    to: dayFmt.format(now),
  };
}

const signedMinor = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : null);

/** `/accounts/{id}/balance` and `/cards/{id}/balance`: one result, the same names but for the limit. */
export function fromTrueLayerBalance(raw: Record<string, unknown>, sourceId: string, at: string): Balance | null {
  const currentMinor = signedMinor(raw.current);
  if (currentMinor === null) return null;
  return {
    sourceId,
    currentMinor,
    availableMinor: signedMinor(raw.available),
    limitMinor: signedMinor(raw.credit_limit) ?? signedMinor(raw.overdraft),
    currency: str(raw.currency) || 'GBP',
    at,
  };
}
