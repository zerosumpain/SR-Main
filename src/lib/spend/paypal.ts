// src/lib/spend/paypal.ts
//
// PayPal's activity for SR-Spend, in one plain shape. PURE.
//
// The bank says only "PAYPAL" for anything paid that way, so the shop's name is
// here or nowhere. PayPal writes several rows for one purchase (the payment, a
// currency conversion, the money taken from the bank); all of them are passed
// on, with the reference that ties them together, and SR-Spend folds them.
// Nothing is dropped for its status either: a declined payment says so.

export interface PayPalRow {
  id: string;
  ts: string;
  /** YYYY-MM-DD in Europe/London. */
  day: string;
  /** PayPal's event code: T0006 is a checkout, T0200 a currency conversion. */
  code: string;
  /** S done, P pending, D denied, V reversed. */
  status: string;
  /** The transaction this one belongs to. */
  refId: string | null;
  name: string;
  items: string[];
  /** Signed, minor units: money out is negative. */
  amountMinor: number;
  currency: string;
}

const london = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const rec = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** One `transaction_details` entry of /v1/reporting/transactions, or null when it carries no usable amount. */
export function fromPayPalDetail(detail: Record<string, unknown>): PayPalRow | null {
  const info = rec(detail.transaction_info ?? detail);
  const id = str(info.transaction_id, 40);
  const ts = str(info.transaction_initiation_date, 40);
  const amount = rec(info.transaction_amount);
  const value = typeof amount.value === 'string' ? Number(amount.value) : NaN;
  const at = Date.parse(ts);
  if (!id || !Number.isFinite(at) || !Number.isFinite(value) || value === 0) return null;

  // On the owner's own activity `payer_info` is the other side, the shop.
  const payer = rec(rec(detail.payer_info).payer_name);
  const person = `${str(payer.given_name, 40)} ${str(payer.surname, 40)}`.trim();
  const items = (Array.isArray(rec(detail.cart_info).item_details) ? (rec(detail.cart_info).item_details as unknown[]) : [])
    .map((i) => str(rec(i).item_name, 120) || str(rec(i).item_description, 120))
    .filter(Boolean);
  const subject = str(info.transaction_subject, 120);
  return {
    id,
    ts: new Date(at).toISOString(),
    day: london.format(at),
    code: str(info.transaction_event_code, 8),
    status: str(info.transaction_status, 2) || 'S',
    refId: str(info.paypal_reference_id, 40) || null,
    name: str(rec(detail.payee_info).payee_display_name, 80) || str(payer.alternate_full_name, 80) || person,
    items: [...new Set(subject && !items.includes(subject) ? [...items, subject] : items)].slice(0, 6),
    amountMinor: Math.round(value * 100),
    currency: str(amount.currency_code, 3) || 'GBP',
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 370;

/** Check what the app asked for. */
export function readPayPalRequest(body: unknown): { from: string; to: string } | string {
  const b = rec(body);
  const from = typeof b.from === 'string' ? b.from : '';
  const to = typeof b.to === 'string' ? b.to : '';
  if (!DAY.test(from) || !DAY.test(to) || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to))) return 'from and to must be days, YYYY-MM-DD';
  if (from > to) return 'from is after to';
  if (Date.parse(to) - Date.parse(from) > MAX_DAYS * 86_400_000) return `at most ${MAX_DAYS} days at a time`;
  return { from, to };
}
